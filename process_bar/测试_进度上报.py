# process_bar 插件的冒烟测试脚本（只用 Python 内置库，不需要 requests）
#
# 用法：
#     python plugins/process_bar/测试_进度上报.py [标签] [基础地址]
#   标签  默认「脚本测试-<时分秒>」（每次跑都是新标签，不会碰别人的进度条）
#   地址  默认从工程根的 global_config.json 读端口（跟服务走，不硬编码）；
#         读不到就回退 7326。也可以直接给第二个参数覆盖。
#         ⚠️ IlinaGUI-IV 那份是 23535，本工程是 7326，别混。
#
# 流程：清理同名残留 → 创建 → 分段延时上报（每步间隔 1 秒）→ 完成 → 删除
import json
import pathlib
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

# 本脚本在 plugins/process_bar/ 下，parents[2] 就是工程根
_ROOT = pathlib.Path(__file__).resolve().parents[2]
try:
    _PORT = json.loads((_ROOT / 'global_config.json').read_text('utf-8')).get('port', 7326)
except (OSError, ValueError, AttributeError):
    _PORT = 7326

BASE = sys.argv[2] if len(sys.argv) > 2 else f'http://127.0.0.1:{_PORT}'
LABEL = sys.argv[1] if len(sys.argv) > 1 else f'脚本测试-{time.strftime("%H%M%S")}'

failures: list[str] = []


def 请求(path: str, method: str = 'GET', **params):
    """发一条请求，返回 (状态码, 响应体)。4xx 不当异常抛——测试要检查状态码本身。"""
    url = BASE + path
    if params:
        url += '?' + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, method=method)
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            return resp.status, json.loads(resp.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode('utf-8'))


def 步骤(title: str, result, expect: int | None):
    """打印一步结果；expect 不为 None 时核对状态码"""
    code, body = result
    mark = '·' if expect is None else ('✓' if code == expect else '✗')
    if expect is not None and code != expect:
        failures.append(f'{title}：期望 {expect}，实际 {code}')
    print(f'  {mark} [{code}] {title} -> {json.dumps(body, ensure_ascii=False)}')


print(f'目标 {BASE}    标签 {LABEL}')
print('总耗时约 6 秒（中间每步至少隔 1 秒，可以盯着页面看）')

print('0) 清理同名残留（默认标签是新的，通常 404＝本来就干净）')
步骤('remove', 请求('/process_bar/remove', 'POST', label=LABEL), None)

print('1) 创建')
步骤('create', 请求('/process_bar/create', 'POST', label=LABEL), 200)
步骤('重复 create（应 409）', 请求('/process_bar/create', 'POST', label=LABEL), 409)
步骤('查数据', 请求('/process_bar/data'), 200)

print('2) 分段上报（每步间隔 1 秒，页面上应该能看到进度往上爬）')
for 值, 说明 in ((0.1, '准备中'), (0.35, '读取数据'), (0.6, '计算中'), (0.85, '写结果')):
    time.sleep(1)
    步骤(f'update {值:.0%} {说明}', 请求('/process_bar/update', 'POST', label=LABEL, new_value=值, description=说明), 200)

print('3) 完成（故意传 1.5，越界应被夹到 1）')
time.sleep(1)
步骤('update 150%', 请求('/process_bar/update', 'POST', label=LABEL, new_value=1.5, description='完成'), 200)
data = 请求('/process_bar/data')
步骤('查数据', data, 200)
if LABEL in data[1] and data[1][LABEL]['value'] != 1.0:
    failures.append(f'越界值没有被夹到 1.0：{data[1][LABEL]["value"]}')

print('4) 删除')
time.sleep(1)
步骤('remove', 请求('/process_bar/remove', 'POST', label=LABEL), 200)
步骤('重复 remove（应 404）', 请求('/process_bar/remove', 'POST', label=LABEL), 404)
last = 请求('/process_bar/data')
步骤('查数据（应回到原样）', last, 200)
if LABEL in last[1]:
    failures.append(f'删除后数据里仍有 {LABEL}')

print()
if failures:
    print(f'✗ 有 {len(failures)} 处不符合期望：')
    for item in failures:
        print(f'  - {item}')
    sys.exit(1)
print('✓ 全部步骤符合期望')
