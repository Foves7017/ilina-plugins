import re
from pathlib import Path

from plugin_base import Plugin, PageData, Methods
from mcp_hub import mcp

from utils import *

from datetime import datetime

# 汉字：基本区 U+4E00–U+9FFF、扩展 A U+3400–U+4DBF、兼容区 U+F900–U+FAFF，外加「〇」U+3007
_HANZI = re.compile(r'[\u3007\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]')

# 中文标点（全角）。只参与前一项统计：「中文字符」算它，「不含标点符号」那一项不算它
_CN_MARK = frozenset('，。、；：？！“”‘’（）【】《》〈〉「」『』〔〕…—～·￥')

class Index(Plugin):
    def __init__(self) -> None:
        super().__init__()

        # 四个都是纯函数工具，没有页面，直接挂成 MCP 工具
        for func in [self.datetime_to_timestamp, self.timestamp_to_datetime, self.timestamp_delta, self.str_len]:
            mcp.tool(func, name=f'toolbox_{func.__name__}')

    def datetime_to_timestamp(self, year: int, month: int, day: int, hour: int, minute: int, second: int, microsecond: int) -> float:
        """ 本地时间（年月日时分秒，microsecond 没有就给 0）换成 Unix 时间戳，单位秒、带小数。

        例：datetime_to_timestamp(2026, 12, 12, 9, 0, 0, 0) → 1797037200.0

        ⚠️ 时区取本机：`datetime(...)` 建的是 naive 时间，`.timestamp()` 按系统时区去解释它。
           本机（ILINA-ROG，Windows）是 UTC+8，和四叶说的北京时间一致；但容器/服务器里
           TZ 常常是 UTC，同一组数字换算出来会差 8 小时 —— 换环境先确认这一条。
        """
        return datetime(year, month, day, hour, minute, second, microsecond).timestamp()
    
    def timestamp_to_datetime(self, timestamp: float) -> str:
        """ Unix 时间戳（秒，可带小数）换成 `YYYY/MM/DD HH:MM:SS.MS`，MS 是毫秒、三位。

        例：timestamp_to_datetime(1797037200.216) → '2026/12/12 09:00:00.216'

        ⚠️ 先换算成整数毫秒再 divmod，不拿 strftime('%f') 去截断：
           %f 是微秒六位，浮点误差会把 216 印成 215，`.9999x` 这种要进位的也进不去。
        """
        total_ms = round(timestamp * 1000)
        seconds, ms = divmod(total_ms, 1000)
        return datetime.fromtimestamp(seconds).strftime('%Y/%m/%d %H:%M:%S.') + f'{ms:03d}'

    def timestamp_delta(self, start_timestamp: float, end_timestamp: float) -> str:
        """ 确认 start 和 end 之间的天数差距。当 start 小于 end 时，不会报错。

        间距不取整，按 `天-时-分-秒-毫秒` 全量写出来；两端的时刻用 timestamp_to_datetime 的格式。
        end 在未来 → 「从 start 开始，距离 end 还有 …」；end 已经过去 → 「start 距离 end 已经过去 …」。
        """
        total_ms = round(abs(end_timestamp - start_timestamp) * 1000)
        seconds, ms = divmod(total_ms, 1000)
        days, seconds = divmod(seconds, 86400)
        hours, seconds = divmod(seconds, 3600)
        minutes, seconds = divmod(seconds, 60)

        start = self.timestamp_to_datetime(start_timestamp)
        end = self.timestamp_to_datetime(end_timestamp)
        span = f'{days}天-{hours}时-{minutes}分-{seconds}秒-{ms}毫秒'

        if end_timestamp > start_timestamp:
            return f'从 {start} 开始，距离 {end} 还有 {span}。'
        return f'{start} 距离 {end} 已经过去 {span}。'

    def str_len(self, content: str) -> str:
        """ 统计 content 的字符数、中文数等。

        三行：总字符数（含空白与标点）／中文字符数（汉字 + 中文标点）／中文字符数（不含标点符号）。
        """
        len_chinese_without_mark = len(_HANZI.findall(content))
        len_chinese = len_chinese_without_mark + sum(1 for char in content if char in _CN_MARK)
        return (
            f'共 {len(content)} 字符\n'
            f'共 {len_chinese} 中文字符\n'
            f'共 {len_chinese_without_mark} 中文字符（不含标点符号）\n'
        )
