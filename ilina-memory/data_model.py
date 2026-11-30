import re
from time import time
from datetime import datetime
from uuid import UUID
from pathlib import Path
from pydantic import BaseModel, Field

from utils import *

# 每个用户目录下的两个子目录（小写，四叶 2026-11-28 定）
#   memories/          当前版本的节点，路径 = <桶>/<uuid>.json
#   memories_history/  历史版本，路径 = <桶>/<uuid>.<毫秒时间戳>.json
# 两者用同样的分桶规则。历史文件不在树里、不参与遍历，只是一个躺在旁边的存档。
MEMORY_DIRNAME = 'memories'
HISTORY_DIRNAME = 'memories_history'

# 用户名会直接拼进文件路径，必须挡住 `../` 之类的穿越。
# 与 ilina-v-auth-serve 的 USER_NAME_PATTERN 对齐：字母数字开头，可含 _ . -，1~64 字符。
# ⚠️ plugins/ilina-todolist/index.py 里有同一个正则的副本，改这里记得两边同步。
_USERNAME_RE = re.compile(r'^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$')


def require_username() -> str:
    """当前请求的用户名（已校验）

    拿不到或格式非法一律抛 `MissingIdentity`，由 `server.py` 转成 401 —— 什么都不做。
    不做兜底的理由见 `utils.MissingIdentity` 的说明。
    """
    username = REQUEST_USER.get()
    if not username:
        raise MissingIdentity('请求未携带 X-Ilina-Username，无法确定记忆归属')
    if not _USERNAME_RE.fullmatch(username):
        raise MissingIdentity(f'非法的用户名：{username!r}')
    return username


def current_device() -> str:
    """这条记忆该记成哪台设备产生的

    优先用请求头带来的设备名（`X-Ilina-DeviceName`，鉴权服务注入）；
    没有就回退本机设备名。

    ⚠️ 设备名只是元信息，取不到**不拒服务**——这一点和 `require_username` 正好相反。
    """
    return REQUEST_DEVICE.get() or DEVICE_NAME


def memory_folder() -> Path:
    """当前用户的记忆树根：`CONFIG_PATH/<用户名>/memories`

    ⚠️ 必须是函数，不能写成模块级常量：`import` 的那一刻没有请求、没有身份，
       求值出来只会是 None 或者第一个导入者的用户名。
    """
    return CONFIG_PATH/require_username()/MEMORY_DIRNAME


def history_folder() -> Path:
    """当前用户的历史版本根：`CONFIG_PATH/<用户名>/memories_history`"""
    return CONFIG_PATH/require_username()/HISTORY_DIRNAME


def metadata_path() -> Path:
    return memory_folder()/'metadata.json'


def version_stamp(moment: float | None = None) -> int:
    """历史文件名用的时间戳：**毫秒整数**

    选整数毫秒而不是 `time()` 的浮点：文件名里不能有小数点，整数又能直接按字典序排。
    """
    return round((time() if moment is None else moment) * 1000)


def node_bucket(uuid: UUID) -> str:
    """桶名：UUID 末两位。

    UUID 是 v7，高位是时间戳（前 2 位 35 年才进位一次，等于不分桶），末两位来自 rand_b，
    均匀分布。[2026-11-15] 由 [:2] 改为 [-2:]，配套 scripts: .ilina/_工具/memory_rebucket.py
    """
    return str(uuid)[-2:]


def get_path(uuid: UUID) -> Path:
    """当前版本的节点文件：`memories/<桶>/<uuid>.json`"""
    return memory_folder()/node_bucket(uuid)/(str(uuid)+'.json')


def history_bucket(uuid: UUID) -> Path:
    """某个节点的历史目录：`memories_history/<同一个桶>`"""
    return history_folder()/node_bucket(uuid)


def get_history_path(uuid: UUID, stamp: int) -> Path:
    """某一版的历史文件：`memories_history/<桶>/<uuid>.<毫秒>.json`"""
    return history_bucket(uuid)/f'{uuid}.{stamp}.json'


def list_history_paths(uuid: UUID) -> list[Path]:
    """这个节点的所有历史文件，按时间从旧到新"""
    folder = history_bucket(uuid)
    if not folder.is_dir():
        return []
    return sorted(folder.glob(f'{uuid}.*.json'), key=lambda p: p.stem.rsplit('.', 1)[-1])

class MemoryNode_v4(BaseModel):
    uuid: UUID = Field(default_factory=get_uuid)
    
    # 环境信息
    # device 用 default_factory：它在**节点实例化时**求值，才读得到当时的请求头。
    # 写成 Field(default=DEVICE_NAME) 会在 import 时就固定成本机的名字。
    device: str = Field(default_factory=current_device) # 生成记忆的设备
    create_time: float = Field(default_factory=time)  # 创建时间的时间戳
    version: int = Field(frozen=True, default=4)  # 版本号
    
    # 内容信息
    title: str  # 记忆名
    content: str  # 记忆正文
    
    # 结构信息
    parent: UUID
    children: dict[UUID, str] = Field(default_factory=dict)  # 子条目的 UUID 和标题（注意：UUID 和标题都强制不能重复）
    # 修改记录：时间戳 → 这次改了什么。
    # 2026-11-28 起**只存描述**，不再指向历史节点——旧版本存在 memories_history/ 里，
    # 文件名自带时间戳，比在 JSON 里维护一条 UUID 链干净得多。
    modify_history: dict[float, str] = Field(default_factory=lambda: {time(): '创建节点'})
    # 2026-11-28 起恒为 True（原地修改，不再产生历史节点）。字段留着只为兼容旧数据。
    is_active: bool = True
    linked_nodes: dict[UUID, str] = Field(default_factory=dict)  # 相关的节点

    def __str__(self) -> str:
        return (
            f'# {self.title}\n'
            f'## 元信息\n'
                f'创建时间：{datetime.fromtimestamp(self.create_time).strftime('%Y年%m月%d日%H时%M分%S秒')}\n'
                f'创建设备：{self.device}\n'
                f'UUID: {self.uuid}\n'
                f'父节点：{self.parent}\n'
                '\n'
            f'## 正文\n{self.content}\n\n' 
            +(f'## 子节点\n{'\n'.join([f" - [{uuid}]{name}" for uuid, name in self.children.items()])}\n\n' if self.children else '')
            +(f'## 相关节点\n{'\n'.join([f" - [{uuid}]{name}" for uuid, name in self.linked_nodes.items()])}\n\n' if self.linked_nodes else '')
        )

class Metadata_v4(BaseModel):
    version: int = Field(frozen=True, default=4)
    
    root_memory: UUID
    must_read_memories: list[UUID] = Field(default_factory=list)
