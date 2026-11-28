from FovesLog import getLogger, LoggedTask
from plugin_base import Plugin, PageData, Methods
from mcp_hub import mcp

from utils import *
from .memory_manager import MemoryManager

class Index(Plugin):
    def __init__(self) -> None:
        super().__init__()
        
        self.log = getLogger('记忆管理器')
        
        self.memory_manager = MemoryManager(self.log)
        
        # 创建 HTTP 端点
        self.pages = [
            PageData(path='/memory/start', func=self.memory_manager.start, method=Methods.GET, content_type=MARKDOWN),
        ]
        
        # 创建 MCP 接口
        for func in [
            # 查询类
            self.memory_manager.start,
            self.memory_manager.search,
            self.memory_manager.get_root,
            self.memory_manager.get_node_after,
            self.memory_manager.get_modify_history,
            self.memory_manager.get_history,

            # 节点操作
            self.memory_manager.get_node,
            self.memory_manager.add_node,
            self.memory_manager.move_node,
            self.memory_manager.modify_node,

            # 树结构操作
            self.memory_manager.add_link,
            self.memory_manager.remove_link,
        ]:
            mcp.tool(func, name=f'memory_{func.__name__}')
