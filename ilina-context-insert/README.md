# ilina-context-insert 插件

把一段文本投进 **dsh 的任意一个会话**，并（默认）叫醒它开始新一轮回复。

它本身不含任何 HTTP 路由，只向 MCP 注册一个工具。真正干活的是 dsh 侧那个配套插件
`dsh-plugin-ilina-context-insert`（`D:\Find-A-Way-VII\deepseek-harness-plugins\ilina-context-insert`）：
本插件负责找到它、带上 token、把请求发过去。

> 只做「送文本」，读不到对方的回复。要"互相"，还缺读取端。

## 前提

前三样缺一样，工具就是坏的；第四样缺了工具仍能送信，但收件人看不出是谁递的：

1. **dsh 侧插件已加载**：profile 的 `dsh.profile.bundles` 里要有 `dsh-plugin-ilina-context-insert`
   （只装进 `node_modules` 不算）。
2. **`ILINA_CONTEXT_INSERT_TOKEN` 已在机器级设置**：dsh 侧插件启动时就要读它，缺了它插件
   连激活都失败，端点上也不存在。本插件从这个位置读同一份值：
   `HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment`
   —— 不走 `os.environ`，因为 dsh 启动子进程时会过滤环境，实测那边读不到。
3. **dsh 正在运行**。
4. **`dsh-plugin-mcp-session-meta` 已加载，且它的 `urls` 覆盖本工程的 MCP 端点**
   （默认配置是 `http://127.0.0.1:23535/mcp`）。它把调用方会话 id 补进 JSON-RPC 的
   `params._meta`，本插件据此加「来自 … 的消息」前缀。缺了它，前缀消失，其余照常。

## 文件

| 文件 | 内容 |
|---|---|
| `__init__.py` | `from .index import Index`（不能省，加载器只认包上的 `Index`） |
| `index.py` | 全部实现：端口发现、缓存、投递、MCP 注册 |

## MCP 工具：`send_message_to_dsh_session`

```python
send_message_to_dsh_session(
    session_id: str,
    content: str,
    title: str = '',
    wake: bool = True,
) -> dict
```

| 参数 | 说明 |
|---|---|
| `session_id` | 目标会话 id，形如 `session-e567970a-d033-4c08-8667-d74cfb7e7a6d`。**必须带 `session-` 前缀**，裸 UUID 返回 404。子 agent 会话不接受外部注入，已归档的会话会被拒。会话 id 可以从 dsh 的会话列表或 `~/.dsh/sessions/` 下的目录名里取 |
| `content` | 正文。本插件不改写它，只在它前面另起一行加上来源前缀；空内容会被拒 |
| `title` | 可选的一行标题（≤200 字符），是正文上方的横幅，也是聊天里折叠行的摘要。留空则用 dsh 的默认前缀「来自外部的上下文」 |
| `wake` | `True`（默认）：消息进 inbox，目标会话**立刻开始新一轮回复**，界面标「这条触发了本轮」。`False`：只写进历史、不叫醒，等它下次说话时自然读到 |

成功：

```json
{"ok": true, "port": 60615, "sessionId": "session-...", "messageId": "<id>", "status": 202}
```

被 dsh 拒绝（参数或会话问题，**端口是好的**）：

```json
{"ok": false, "port": 60615, "status": 404, "code": "session_not_found",
 "error": "session \"session-...\" was not found"}
```

| `code` | 含义 |
|---|---|
| `invalid_request` | 字段类型错、`title` 多行、缺 `text` |
| `unauthorized` | token 不对（本机同时有别的服务占了端口时也可能见到） |
| `session_not_found` | id 写错，或少了 `session-` 前缀 |
| `session_busy` | 会话被子 agent 占用，或被别的 writer 持有 |
| `session_archived` | 会话已归档 |
| `payload_too_large` | 正文超过 65536 字符 |

基础设施问题（找不到端口、token 没设、连不上）**抛 `RuntimeError`**，不返回 `ok: false`——
这几种情况重试参数没有意义，得人去处理。

## 消息前缀

投出去的正文长这样：

```text
来自 session-833a5fef-9a8a-4353-9dff-3cc7d8d0a289 的消息：
<你写的 content>
```

会话 id 取自本次 MCP 请求的 `params._meta`：优先 `ai.deepseek.dsh/session_id`，回退
`session_id`。两个键都由 `dsh-plugin-mcp-session-meta` 写入——它包的是全局 `fetch`，
只在 `tools/execute` 期间、发往 `urls` 里配的端点的 POST 上补键。

拿不到身份时（插件没装 / `urls` 没匹配上 / 从 Python 里直接调这个类），**前缀缺失但消息照发**，
日志里留一次 warning。这样「送不到」和「不知道是谁送的」是两件不同的事，不会互相掩盖。

`title` 与前缀不冲突：DSH 侧拼出来是 `title\n来自 … 的消息：\n正文`，第一行仍是 title。

反过来，**收到消息的一方也能从这一行里读到对方的会话 id，用同一个工具回过去**——回信和追问
都走这条路，不需要另找通道。

## 端口为什么要自己找

dsh 的 webServer 端口**每次启动都会变**（实测过 62562、60615 两次），而且不写进任何文件，
`.dsh` 目录里翻不到。所以：

- 端口只缓存在实例属性 `self._port` 里，**不落盘**；进程启动时天然为空。
- 每次调用先用缓存；**连接异常**、或**404 但响应体不是端点格式**才认为失效，清空重搜。
- 应用层响应（400 / 401 / 409 / 413）**不触发重搜**——那说明端口是对的，只是这次请求有问题。

搜索步骤（照搬 Minecraft 整合包里 KubeJS 网络层那套，它先跑通过）：

```text
netstat -ano  →  正则 127\.0\.0\.1:(\d{2,5}) 抓 LISTENING  →  升序
  →  16 线程并发探 GET /ilina/context/insert（1s 超时）
  →  回 405 的就是 dsh
```

**为什么认 405 不认 401**：dsh 侧插件先判 method 再查 token，非 POST 直接回 405，
所以探针**不需要 token**；而 401 会和任何别的带鉴权服务撞车，分不出来。

404 要再分一层：端点的 404 是 `{"error": {"code": ...}}`，别的服务是
`{"detail": "Not Found"}` 或 `{"error": "Not found"}`。前者不重搜，后者重搜。

## 已知边界

- **读不到回复**。dsh 侧插件只做注入，没有"读取某会话回复"的接口。
- 投递过去的消息 `source.kind = 'ilina-http-content'`，在接收方**不算用户指令**，拿不到
  用户级授权——不能凭它批准危险操作，只是一条到手的事实。这是 dsh 侧定的，不是本插件。
- 本机同时开多个 dsh 实例且都加载了插件时，探针会命中**端口号最小**的那个，指认不了具体实例。
- 第一次搜索约 0.5 秒（27 个候选端口并发探测），之后走缓存。

## 直接验证

不起服务也能测（`sys.path` 要有工程根和 `plugins/`）：

```python
import importlib, sys, os
sys.path.insert(0, os.getcwd())
sys.path.insert(0, os.path.join(os.getcwd(), 'plugins'))
inst = importlib.import_module('ilina-context-insert').Index()

print(inst._port)            # 0 —— 启动时为空
print(inst._find_port())     # 60615（或你当前的 dsh 端口）
print(inst.send_message_to_dsh_session(
    'session-00000000-0000-0000-0000-000000000000', '探测', wake=False,
))                          # 404 session_not_found —— 说明 token 和端口都对
```

用不存在的会话 id 试是最稳的自检：能拿到 `session_not_found` 就证明链路全通
（token 错会停在 `unauthorized`）。

静态检查：

```sh
npx pyright --pythonpath .\.venv\Scripts\python.exe plugins/ilina-context-insert/index.py
```
