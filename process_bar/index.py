# process_bar 插件：进度条
# 内存态：进度条集合存在 Index.bars 里，服务器重启即清空；未注册 MCP 工具。
# 前端源码在 plugins/process_bar/react/，构建产物落在 plugins/process_bar/static/
# （react/ 与 static/ 同在插件目录内，build.outDir 的相对路径 '../static' 正好指向这里）
from pathlib import Path

from pydantic import BaseModel, Field
from fastapi import HTTPException
from FovesLog import getLogger

from utils import JSON, HTML
from plugin_base import Plugin, PageData, Methods, Entry

class ProcessBarData(BaseModel):
    label: str = ''
    description: str = ''
    progress: float = Field(default=0.0, ge=0.0, le=1.0)

class Bars(BaseModel):
    bars: list[ProcessBarData] = Field(default_factory=list)
    
    def __contains__(self, item: ProcessBarData|str):
        if isinstance(item, ProcessBarData):
            for data in self.bars:
                if data.label == item.label:
                    return True
            return False
        elif isinstance(item, str):
            for data in self.bars:
                if data.label == item:
                    return True
            return False
        else:
            return NotImplemented
    
    def __getitem__(self, key: str):
        for data in self.bars:
            if data.label == key:
                return data
        raise KeyError(f'不存在的标签：{key}')
    
    def append(self, item: ProcessBarData):
        self.bars.append(item)
    
    def remove(self, item: ProcessBarData|str):
        if isinstance(item, str):
            item = self.__getitem__(item)
        try:
            index = self.bars.index(item)
            del self.bars[index]
        except ValueError:
            raise KeyError(f'不存在的标签：{item.label}')
    
    def to_dict(self) -> dict[str, dict[str, str|float]]:
        return {bar.label: {'value': bar.progress, 'description': bar.description} for bar in self.bars}

class Index(Plugin):
    """进度条插件：内存态的进度条集合，页面直出 React 前端构建出的 index.html

    首页会出一张「进度条」卡（order=20，排在 list 的待办事件后面）。
    `Entry` 的 `path` **故意不写**：留空时加载器自动取本插件第一条
    `content_type` 以 `text/html` 开头的 GET 路由，即 `/process_bar`——
    哪天这个路径改了，卡片自己会跟着走，不会留下一张指错的卡。
    """

    entries = [
        Entry(
            title='进度条',
            description='外部脚本上报进度的进度条看板',
            tag='process_bar',
            order=20,
        ),
    ]

    def __init__(self) -> None:
        super().__init__()
        self.log = getLogger('进度条')
        self.pages = [
            PageData(path='/process_bar', func=self.page_index, method=Methods.GET, content_type=HTML),
            PageData(path='/process_bar/data', func=self.get_data, method=Methods.GET, content_type=JSON),
            
            PageData(path='/process_bar/create', func=self.create_bar, method=Methods.POST, content_type=JSON),
            PageData(path='/process_bar/remove', func=self.remove_bar, method=Methods.POST, content_type=JSON),
            PageData(path='/process_bar/update', func=self.update_bar, method=Methods.POST, content_type=JSON),
            
        ]
        self.bars: Bars = Bars()
        self.log.info('进度条插件已初始化')

    def page_index(self) -> bytes:
        self.log.debug('请求进度条页面')
        return (Path(__file__).parent/'static'/'index.html').read_bytes()
    
    def create_bar(self, label: str) -> dict:
        """新建进度条；标签已存在时返回 409"""
        if label in self.bars:
            self.log.warning(f'新建进度条失败，标签已存在：{label}')
            raise HTTPException(status_code=409, detail=f'已经存在的标签：{label}')
        self.bars.append(ProcessBarData(label=label))
        self.log.info(f'新建进度条：{label}')
        return {'success': True}
    
    def update_bar(self, label: str, new_value: float, description: str) -> dict:
        """更新进度与描述（进度自动夹到 0~1）；标签不存在时返回 404"""
        if not 0 <= new_value <= 1:
            self.log.warning(f'进度值越界，已夹到 0~1：{label} {new_value}')
        new_value = min(1.0, max(0.0, new_value))
        try:
            bar = self.bars[label]
        except KeyError:
            self.log.warning(f'更新进度条失败，标签不存在：{label}')
            raise HTTPException(status_code=404, detail=f'不存在的标签：{label}')
        bar.progress = new_value
        bar.description = description
        self.log.info(f'更新进度条：{label} → {new_value}（{description}）')
        return {'success': True}
    
    def remove_bar(self, label: str) -> dict:
        """删除进度条；标签不存在时返回 404"""
        try:
            self.bars.remove(label)
        except KeyError:
            self.log.warning(f'删除进度条失败，标签不存在：{label}')
            raise HTTPException(status_code=404, detail=f'不存在的标签：{label}')
        self.log.info(f'删除进度条：{label}')
        return {'success': True}
    
    def get_data(self) -> dict:
        """返回全部进度条 {label: {value, description}}"""
        data = self.bars.to_dict()
        self.log.debug(f'读取进度条数据：{len(data)} 条')
        return data