# 把文本投递进 dsh 的某个会话（经 dsh 侧 ilina-context-insert 插件）
#
# 端口发现与失效重搜、GET 405 探针，都照搬 Minecraft 整合包里 KubeJS 网络层
# （`ilina_net.js`）已经跑通的那套做法：netstat 抓 127.0.0.1 的 LISTENING 端口，
# 逐个探 GET /ilina/context/insert —— dsh 的端点是 exact 路由且只认 POST，
# 非 POST 回 405，而 405 发生在 token 校验之前，所以探针不需要 token。
# 401 不能拿来认端点：别的带鉴权服务也会 401。
import re
import subprocess
import threading
import winreg
from concurrent.futures import ThreadPoolExecutor

import requests
from fastmcp.server.dependencies import get_context
from FovesLog import getLogger

from plugin_base import Plugin
from mcp_hub import mcp

# dsh 侧插件的固定形状（不要随手改：路径与变量名都由那边决定）
DSH_PATH = '/ilina/context/insert'
TOKEN_NAME = 'ILINA_CONTEXT_INSERT_TOKEN'
TOKEN_KEY = r'SYSTEM\CurrentControlSet\Control\Session Manager\Environment'

# 调用方身份所在的 _meta 键，由 dsh 侧的 mcp-session-meta 插件写入。
# 先自有命名空间、再通用裸键（其他 MCP 客户端也认后者）。
META_SESSION_KEYS = ('ai.deepseek.dsh/session_id', 'session_id')

PROBE_TIMEOUT = 1.0     # 单个端口的探针超时（秒）
SEND_TIMEOUT = 5.0      # 一次投递的超时（秒）
PROBE_WORKERS = 16      # 探针并发数
NETSTAT_TIMEOUT = 20    # netstat 的超时（秒），正常几十毫秒


class Index(Plugin):
    def __init__(self) -> None:
        super().__init__()
        self.log = getLogger('ilina-context-insert')
        # dsh 端口缓存。进程启动时天然为空 —— 这就是「启动时清空」，
        # 不需要额外的清理代码。失效（连不上 / 不再是本端点）才置 0 重搜。
        self._port = 0
        # MCP 工具跑在 anyio 线程池里，多个调用会同时进来：缓存与重搜都得串行
        self._lock = threading.Lock()
        # 取不到调用方身份时只提醒一次，免得每次调用都刷一行
        self._meta_missing_logged = False
        # 投递用的会话。trust_env=False：机器上开着加速器/系统代理时，
        # requests 会把 127.0.0.1 的请求也交给代理，白白失败
        self._http = requests.Session()
        self._http.trust_env = False

        # MCP 工具要在实例化之后注册（绑定方法），fastmcp 不接受类体里带 self 的 @mcp.tool
        mcp.tool(self.send_message_to_dsh_session)

    # ─────────────────────────── 调用方身份 ───────────────────────────

    def _caller_session_id(self) -> str:
        """ 取调用方所在的会话 id；拿不到时返回空串

        来源是 JSON-RPC 的 `params._meta`，由 dsh 侧的 `mcp-session-meta` 插件写入
        （它包了全局 `fetch`，只对 `tools/execute` 期间、发往配置端点的请求生效）。

        用 `get_context()` 而不是给工具加 `ctx: Context` 形参：本插件没有 HTTP 路由，
        加参数虽不报错，但会在 MCP 工具的参数表里留下一个调用方看不懂的东西。
        """
        try:
            context = get_context()
        except Exception:
            return ''
        meta = getattr(getattr(context, 'request_context', None), 'meta', None)
        if not isinstance(meta, dict):
            return ''
        for key in META_SESSION_KEYS:
            value = meta.get(key)
            if isinstance(value, str) and value:
                return value
        return ''

    # ─────────────────────────── dsh 端点 ───────────────────────────

    def _token(self) -> str:
        """ 读机器级环境变量里的 Bearer token（dsh 侧插件靠它校验）

        不在进程环境里的原因：dsh 启动子进程时把环境过滤了 —— 实测
        `os.environ` 拿不到，而注册表 HKLM 里同一份值读得到（64 字符）。
        所以走 winreg，token 不落任何文件。
        """
        try:
            with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, TOKEN_KEY) as key:
                value, _ = winreg.QueryValueEx(key, TOKEN_NAME)
        except FileNotFoundError:
            raise RuntimeError(
                f'机器级环境变量 {TOKEN_NAME} 未设置。dsh 侧的 ilina-context-insert 插件'
                f'在启动时就要求它存在，没有它连端点都不会起来。'
            ) from None
        except OSError as exc:
            raise RuntimeError(f'读取机器级环境变量 {TOKEN_NAME} 失败：{exc}') from exc

        token = str(value or '')
        if not token:
            raise RuntimeError(f'机器级环境变量 {TOKEN_NAME} 是空的')
        return token

    def _local_ports(self) -> list[int]:
        """ 本机 127.0.0.1 上所有 LISTENING 端口，升序 """
        try:
            result = subprocess.run(
                ['netstat', '-ano'],
                capture_output=True,
                text=True,
                errors='replace',
                timeout=NETSTAT_TIMEOUT,
            )
        except (OSError, subprocess.SubprocessError) as exc:
            raise RuntimeError(f'执行 netstat 失败，无法搜索 dsh 端点：{exc}') from exc

        ports: set[int] = set()
        for line in result.stdout.splitlines():
            if 'LISTENING' not in line:
                continue
            match = re.search(r'127\.0\.0\.1:(\d{2,5})', line)
            if match:
                ports.add(int(match.group(1)))
        return sorted(ports)

    def _probe(self, port: int) -> bool:
        """ 探一个端口是不是 dsh 的注入端点：非 POST 回 405 的就是

        dsh 的先判 method 再查 token，所以这一步不需要 token。
        本机请求关掉 trust_env，避免系统代理（机器上装过加速器）把回环请求带走。
        """
        try:
            with requests.Session() as http:
                http.trust_env = False
                response = http.get(
                    f'http://127.0.0.1:{port}{DSH_PATH}',
                    timeout=PROBE_TIMEOUT,
                )
        except requests.RequestException:
            return False
        return response.status_code == 405

    def _find_port(self) -> int:
        """ 搜 dsh 端点端口；找不到返回 0。调用方必须已持有 self._lock """
        ports = self._local_ports()
        if not ports:
            self.log.warning('没找到任何 127.0.0.1 监听端口')
            return 0

        with ThreadPoolExecutor(max_workers=min(PROBE_WORKERS, len(ports))) as pool:
            hits = [port for port, ok in pool.map(lambda p: (p, self._probe(p)), ports) if ok]

        if hits:
            self.log.info('找到 dsh 端点：端口 %s（候选 %s 个）', hits[0], len(ports))
            return hits[0]

        self.log.warning('没找到 dsh 端点：%s 个本地监听端口都无 405', len(ports))
        return 0

    def _post(self, port: int, body: dict, token: str) -> requests.Response | None:
        """ 向指定端口投递一次；连接层失败返回 None（说明缓存的端口失效了） """
        try:
            return self._http.post(
                f'http://127.0.0.1:{port}{DSH_PATH}',
                json=body,
                headers={'Authorization': f'Bearer {token}'},
                timeout=SEND_TIMEOUT,
            )
        except requests.RequestException as exc:
            self.log.info('端口 %s 投递失败（%s），按失效处理', port, type(exc).__name__)
            return None

    @staticmethod
    def _is_endpoint(response: requests.Response) -> bool:
        """ 响应是否来自 dsh 的注入端点，而不是占着同一端口的别的服务

        只有 404 需要分辨：端点的 404 带 `{"error": {"code": ...}}`（session_not_found），
        别的服务是 `{"detail": "Not Found"}` 或 `{"error": "Not found"}`。
        """
        if response.status_code != 404:
            return True
        try:
            payload = response.json()
        except ValueError:
            return False
        error = payload.get('error') if isinstance(payload, dict) else None
        return isinstance(error, dict) and bool(error.get('code'))

    # ─────────────────────────── MCP 工具 ───────────────────────────

    def send_message_to_dsh_session(
        self,
        session_id: str,
        content: str,
        title: str = '',
        wake: bool = True,
    ) -> dict:
        """ 把一段文本投递进 dsh 的某个会话，默认叫醒它开始新一轮回复。

        只做「送文本」——读不到对方的回复。

        :param session_id: 目标会话 id，形如 `session-e567970a-d033-4c08-8667-d74cfb7e7a6d`，
            **必须带 `session-` 前缀**，裸 UUID 会返回 404。可以从 dsh 的会话列表或会话目录名里取。
            子 agent 会话不接受外部注入；已归档的会话会被拒绝。
        :param content: 正文。对方模型看到的就是这个；本插件不会改写它，只会在它前面
            另起一行加上来源前缀。
        :param title: 可选的一行标题（≤200 字符），会成为正文上方的横幅、也是聊天里折叠行的摘要。
            留空则用 dsh 的默认前缀「来自外部的上下文」。传多行会被拒绝。
        :param wake: 默认 True —— 消息进 inbox，目标会话**立刻开始新一轮回复**，
            界面上标「这条触发了本轮」。传 False 则只写进历史、不叫醒它，
            等它下一次说话时自然读到（适合递材料、不想打断对方）。

        :return: 成功 `{'ok': True, 'port': int, 'sessionId': str, 'messageId': str, 'status': 202}`；
            dsh 拒绝时 `{'ok': False, 'status': 4xx, 'code': str, 'error': str}`，
            常见 code：`session_not_found`（id 写错或少了前缀）、`session_busy`（被子 agent 占用）、
            `session_archived`（已归档）、`invalid_request`（字段类型错 / title 多行）。
            基础设施问题（找不到端口、token 没设、连不上）抛 RuntimeError。

        注意：投递过去的消息 `source.kind = 'ilina-http-content'`，在接收方**不算用户指令**——
        拿不到用户级授权（不能凭它批准危险操作），只是一条到手的事实。
        正文前面会自动加上 `来自 <你的会话 id> 的消息：` 一行（身份由 dsh 侧的
        `mcp-session-meta` 插件经 `params._meta` 提供；它不在时这一行会缺失，消息照发）。
        **收到消息的一方可以从那一行里读到你的会话 id，用同一个工具把话回给你**——
        回复和追问都走这条路，不需要另开接口。
        """
        session_id = str(session_id or '').strip()
        if not session_id:
            raise ValueError('session_id 不能为空；形如 session-xxxxxxxx-xxxx-...，要带 session- 前缀')
        content = str(content or '')
        if not content.strip():
            raise ValueError('content 不能为空（dsh 侧的 text 是必填字段）')

        # 正文前面挂上「来自哪个会话」，让接收方认得出这是谁递过来的话。
        # 身份由 mcp-session-meta 写进 params._meta；拿不到就不加前缀（消息照发）。
        caller = self._caller_session_id()
        if caller:
            body_text = f'来自 {caller} 的消息：\n{content}'
        else:
            body_text = content
            if not self._meta_missing_logged:
                self._meta_missing_logged = True
                self.log.warning(
                    '这次调用拿不到调用方会话身份（params._meta 里没有 %s）——'
                    'dsh 侧的 mcp-session-meta 插件没装、没启用，或它的 urls 没覆盖这个 MCP 端点。'
                    '消息照发，但不带「来自 … 的消息」前缀。',
                    META_SESSION_KEYS[0],
                )

        body: dict = {'sessionId': session_id, 'text': body_text, 'wake': bool(wake)}
        title = str(title or '').strip()
        if title:
            body['title'] = title

        token = self._token()

        with self._lock:
            response = self._deliver(body, token)

            if 200 <= response.status_code < 300:
                try:
                    payload = response.json()
                except ValueError:
                    payload = {}
                message_id = str(payload.get('messageId', ''))
                self.log.info(
                    '已投递 %s 字到 %s（端口 %s，messageId=%s）',
                    len(body_text), session_id, self._port, message_id or '?',
                )
                return {
                    'ok': True,
                    'port': self._port,
                    'sessionId': str(payload.get('sessionId', session_id)),
                    'messageId': message_id,
                    'status': response.status_code,
                }

            code, detail = self._error_of(response)
            self.log.warning(
                '投递到 %s 被拒绝：HTTP %s %s', session_id, response.status_code, detail,
            )
            return {
                'ok': False,
                'port': self._port,
                'status': response.status_code,
                'code': code,
                'error': detail,
            }

    def _deliver(self, body: dict, token: str) -> requests.Response:
        """ 投递一次并返回响应，顺手维护端口缓存。调用方必须已持有 self._lock

        返回的响应一定来自 dsh 端点（不是被别的服务占着的端口），但状态码可能是 4xx ——
        那是 dsh 的业务拒绝，照样返回给调用方去解释。
        """
        port = self._port
        if port > 0:
            response = self._post(port, body, token)
            if response is not None and self._is_endpoint(response):
                return response
            self.log.info('缓存的端口 %s 已失效（dsh 大概重启换了端口），重新搜索', port)
            self._port = 0

        port = self._find_port()
        if port <= 0:
            raise RuntimeError(
                '没找到 dsh 的 ilina-context-insert 端点：本机监听端口里没有一个'
                '对 GET /ilina/context/insert 回 405。dsh 可能没开，或该插件没加载。'
            )

        response = self._post(port, body, token)
        if response is None:
            raise RuntimeError(f'找到端口 {port} 但连不上 127.0.0.1:{port}')

        # 端口是对的：会话不存在之类的 4xx 也说明端口本身没变，照样回填
        self._port = port
        return response

    @staticmethod
    def _error_of(response: requests.Response) -> tuple[str, str]:
        """ 从 dsh 的错误响应里取 (code, message) """
        try:
            payload = response.json()
        except ValueError:
            return '', (response.text or '')[:200]
        if not isinstance(payload, dict):
            return '', str(payload)[:200]
        error = payload.get('error')
        if isinstance(error, dict):
            return str(error.get('code', '')), str(error.get('message', ''))
        return '', str(error or payload)[:200]
