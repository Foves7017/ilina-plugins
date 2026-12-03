# ilina-todolist 插件：待办列表（项目 / 事件 / 子任务 三层级），数据经 FovesConfig 落盘 list.json
import re
from pathlib import Path
from uuid import UUID
from typing import Final

from FovesConfig import ConfigLoader

from plugin_base import Plugin, PageData, Entry, Methods
from mcp_hub import mcp

from .datamodel import *
from .http_body import (
    ProjectBody, RenameProjectBody, AddEventBody, EventPatchBody,
    MoveBody, SubBody, SubPatchBody,
)

from utils import *

# 「未传参」哨兵：与 None（显式传空）区分
UNSET: Final = object()

# 用户名会被直接拼进文件路径，必须挡住 `../` 之类的穿越。
# 与 ilina-v-auth-serve 的 USER_NAME_PATTERN 对齐：字母数字开头，可含 _ . -，1~64 字符。
_USERNAME_RE = re.compile(r'^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$')


class Index(Plugin):
    """三层级待办列表接口：Project → Event → SubEvent

    - 读写均经由 ConfigLoader：读用 readonly()，写在 with 块内进行、退出自动落盘
    - 所有定位均使用 uuid；目标不存在时抛 KeyError（由 MCP 层转为工具错误）
    """

    # 首页入口卡片。不写就不出现在首页——这里写了，所以首页会多一张「待办事件」
    entries = [
        Entry(
            title='待办事件',
            description='项目 / 事件 / 子任务 三层级的待办列表',
            tag='list',
            order=10,
            path='/events',
        ),
    ]

    def __init__(self) -> None:
        super().__init__()
        # HTTP 页面路由（与 MCP 工具一一对应，同一方法双暴露）
        self.pages = [
            # 用户页面
            PageData(path='/events',                                   func=self.page_index,            method=Methods.GET,    content_type=HTML),
            # 概览与列表
            PageData(path='/events/quick',                             func=self.page_quick,            method=Methods.GET,    content_type=JSON),
            PageData(path='/events/list',                              func=self.page_list,             method=Methods.GET,    content_type=JSON),
            PageData(path='/events/all',                               func=self.page_list_all,         method=Methods.GET,    content_type=JSON),
            # 项目
            PageData(path='/events/projects',                          func=self.page_list_projects,    method=Methods.GET,    content_type=JSON),
            PageData(path='/events/projects',                          func=self.page_add_project,      method=Methods.POST,   content_type=JSON),
            PageData(path='/events/project/{uuid}',                    func=self.page_get_project,      method=Methods.GET,    content_type=JSON),
            PageData(path='/events/project/{uuid}',                    func=self.page_update_project,   method=Methods.PATCH,  content_type=JSON),
            PageData(path='/events/project/{uuid}',                    func=self.page_remove_project,   method=Methods.DELETE, content_type=JSON),
            # 事件
            PageData(path='/events/event',                             func=self.page_add_event,        method=Methods.POST,   content_type=JSON),
            PageData(path='/events/event/{uuid}',                      func=self.page_get_event,        method=Methods.GET,    content_type=JSON),
            PageData(path='/events/event/{uuid}',                      func=self.page_update_event,     method=Methods.PATCH,  content_type=JSON),
            PageData(path='/events/event/{uuid}',                      func=self.page_remove_event,     method=Methods.DELETE, content_type=JSON),
            PageData(path='/events/move',                              func=self.page_move_event,       method=Methods.POST,   content_type=JSON),
            # 子任务（嵌套在事件下）
            PageData(path='/events/event/{event_uuid}/sub',            func=self.page_add_sub_event,    method=Methods.POST,   content_type=JSON),
            PageData(path='/events/event/{event_uuid}/sub/{sub_uuid}', func=self.page_update_sub_event, method=Methods.PATCH,  content_type=JSON),
            PageData(path='/events/event/{event_uuid}/sub/{sub_uuid}', func=self.page_remove_sub_event, method=Methods.DELETE, content_type=JSON),
        ]
        # MCP 工具必须在实例化后注册绑定方法（fastmcp 不接受类体内装饰实例方法）
        # 工具名统一加插件前缀 todolist_：跨会话调用方只看工具名，无前缀会丢失插件归属信息
        for func in (
            # 项目层
            self.add_project, self.remove_project, self.update_project,
            self.get_project, self.list_projects,
            # 事件层
            self.add_event, self.remove_event, self.update_event,
            self.toggle_event, self.get_event, self.list_events, self.list_all_events,
            self.move_event,
            # 子任务层
            self.add_sub_event, self.remove_sub_event, self.update_sub_event, self.toggle_sub_event,
            # 特殊
            self.get_quick_info,
        ):
            mcp.tool(func, name=f'todolist_{func.__name__}')

    # ══════════ 定位辅助 ══════════
    def _get_savedata_loader(self) -> ConfigLoader[SaveData]:
        """按请求身份定位数据文件：`config/<用户名>/list.json`

        用户名来自 `X-Ilina-Username`，由 Nginx 的 `auth_request` 校验通过后注入，
        经 `server.py` 的 `RequestUserMiddleware` 落到 `utils.REQUEST_USER`。
        HTTP 路由和 MCP 工具读的是同一份上下文。

        拿不到身份就直接抛 `MissingIdentity`——什么都不做，由 `server.py` 转成 401。
        绝不兜底到某个固定身份：那会让并发用户合流进同一个文件。
        """
        username = REQUEST_USER.get()
        if username is None:
            raise MissingIdentity('请求未携带 X-Ilina-Username，无法确定数据归属')
        if not _USERNAME_RE.fullmatch(username):
            raise MissingIdentity(f'非法的用户名：{username!r}')
        return ConfigLoader(CONFIG_PATH / username / LIST_SAVEDATA_FILENAME, SaveData)

    def _locate_project(self, data: SaveData, project_uuid: UUID) -> Project:
        for project in data.projects:
            if project.uuid == project_uuid:
                return project
        raise KeyError(f'Project {project_uuid} not found')

    def _locate_event(self, data: SaveData, event_uuid: UUID) -> tuple[Project | None, Event]:
        """返回 (所属项目, 事件)。事件在独立区时项目为 None"""
        event = data.independent_events.get(event_uuid)
        if event is not None:
            return None, event
        for project in data.projects:
            event = project.events.get(event_uuid)
            if event is not None:
                return project, event
        raise KeyError(f'Event {event_uuid} not found')

    # ══════════ 项目层 ══════════

    def add_project(self, name: str | None = None) -> Project:
        """新建项目。name 缺省时自动生成"""
        with self._get_savedata_loader() as data:
            project = Project(name=name) if name is not None else Project()
            data.projects.append(project)
            return project

    def remove_project(self, project_uuid: UUID) -> Project:
        """删除项目。项目下所有事件移入独立事件区"""
        with self._get_savedata_loader() as data:
            project = self._locate_project(data, project_uuid)
            data.independent_events.update(project.events)
            data.projects.remove(project)
            return project

    def update_project(self, project_uuid: UUID, name: str) -> Project:
        """重命名项目"""
        with self._get_savedata_loader() as data:
            project = self._locate_project(data, project_uuid)
            project.name = name
            return project

    def get_project(self, project_uuid: UUID) -> Project:
        """获取单个项目（含全部事件）"""
        return self._locate_project(self._get_savedata_loader().readonly(), project_uuid)

    def list_projects(self, include_finished: bool = False) -> list[Project]:
        """列出全部项目。include_finished 为 False 时跳过各项目内已完成事件"""
        projects = self._get_savedata_loader().readonly().projects
        if include_finished:
            return projects
        # 不过滤时返回副本，避免触碰 readonly() 的原数据
        return [
            p.model_copy(update={'events': {
                uuid: e for uuid, e in p.events.items() if not e.is_finished
            }})
            for p in projects
        ]

    # ══════════ 事件层 ══════════

    def add_event(self, name: str | None = None, project_uuid: UUID | None = None,
                  description: str = '', pred_time: float | None = None,
                  deadline: float | None = None,
                  importance: float = 0, urgency: float = 0) -> Event:
        """新建事件。project_uuid 缺省时放入独立事件区，指定时挂入对应项目。
        importance / urgency 取值 -1.0 ~ 1.0，pred_time / deadline 为 UNIX 时间戳（秒）"""
        kwargs: dict = {'description': description, 'pred_time': pred_time,
                        'deadline': deadline,
                        'importance': importance, 'urgency': urgency}
        if name is not None:
            kwargs['name'] = name
        event = Event(**kwargs)
        with self._get_savedata_loader() as data:
            if project_uuid is None:
                data.independent_events[event.uuid] = event
            else:
                self._locate_project(data, project_uuid).events[event.uuid] = event
            return event

    def remove_event(self, event_uuid: UUID) -> Event:
        """删除事件（连同其子任务），项目内或独立区均可"""
        with self._get_savedata_loader() as data:
            parent, event = self._locate_event(data, event_uuid)
            if parent is None:
                data.independent_events.pop(event_uuid)
            else:
                parent.events.pop(event_uuid)
            return event

    def update_event(self, event_uuid: UUID, name: str | None = UNSET, # pyright: ignore[reportArgumentType]
                     description: str | None = UNSET, pred_time: float | None = UNSET, # pyright: ignore[reportArgumentType]
                     deadline: float | None = UNSET, importance: float | None = UNSET, # pyright: ignore[reportArgumentType]
                     urgency: float | None = UNSET) -> Event: # pyright: ignore[reportArgumentType]
        """更新事件字段。未传或传 None = 不修改该字段。
        pred_time / deadline 特殊：传 >0 设为该时间戳，传 <=0 清空"""
        with self._get_savedata_loader() as data:
            _, event = self._locate_event(data, event_uuid)
            if name is not UNSET and name is not None:
                event.name = name
            if description is not UNSET and description is not None:
                event.description = description
            if pred_time is not UNSET and pred_time is not None:
                event.pred_time = pred_time if pred_time > 0 else None
            if deadline is not UNSET and deadline is not None:
                event.deadline = deadline if deadline > 0 else None
            if importance is not UNSET and importance is not None:
                event.importance = importance
            if urgency is not UNSET and urgency is not None:
                event.urgency = urgency
            return event

    def toggle_event(self, event_uuid: UUID, is_finished: bool) -> Event:
        """设置事件完成状态"""
        with self._get_savedata_loader() as data:
            _, event = self._locate_event(data, event_uuid)
            event.is_finished = is_finished
            return event

    def get_event(self, event_uuid: UUID) -> Event:
        """获取单个事件（含子任务，不做已完成过滤）"""
        data = self._get_savedata_loader().readonly()
        _, event = self._locate_event(data, event_uuid)
        return event

    def list_events(self, project_uuid: UUID | None = None,
                    include_finished: bool = False) -> list[Event]:
        """列出事件。project_uuid 缺省时列出独立事件区的全部事件，
        指定时仅列出该项目内的事件。include_finished 为 False 时跳过已完成事件"""
        data = self._get_savedata_loader().readonly()
        if project_uuid is None:
            events = list(data.independent_events.values())
        else:
            events = list(self._locate_project(data, project_uuid).events.values())
        if not include_finished:
            events = [e for e in events if not e.is_finished]
        return events

    def list_all_events(self, include_finished: bool = False) -> list[Event]:
        """列出全部事件（各项目内 + 独立事件区）。include_finished 为 False 时跳过已完成事件"""
        data = self._get_savedata_loader().readonly()
        events = [e for p in data.projects for e in p.events.values()]
        events += list(data.independent_events.values())
        if not include_finished:
            events = [e for e in events if not e.is_finished]
        return events

    def move_event(self, event_uuid: UUID, target_project_uuid: UUID | None = None) -> Event:
        """移动事件。target_project_uuid 缺省时移入独立事件区，指定时移入对应项目。
        原地移动静默成功"""
        with self._get_savedata_loader() as data:
            parent, event = self._locate_event(data, event_uuid)
            target = (self._locate_project(data, target_project_uuid)
                      if target_project_uuid is not None else None)
            if parent is None:
                data.independent_events.pop(event_uuid)
            else:
                parent.events.pop(event_uuid)
            if target is None:
                data.independent_events[event_uuid] = event
            else:
                target.events[event_uuid] = event
            return event

    # ══════════ 子任务层 ══════════

    def add_sub_event(self, event_uuid: UUID, name: str | None = None) -> SubEvent:
        """为事件添加子任务。name 缺省时自动生成"""
        with self._get_savedata_loader() as data:
            _, event = self._locate_event(data, event_uuid)
            sub = SubEvent(name=name) if name is not None else SubEvent()
            event.subevents.append(sub)
            return sub

    def remove_sub_event(self, event_uuid: UUID, sub_uuid: UUID) -> SubEvent:
        """删除事件的指定子任务"""
        with self._get_savedata_loader() as data:
            _, event = self._locate_event(data, event_uuid)
            for i, sub in enumerate(event.subevents):
                if sub.uuid == sub_uuid:
                    return event.subevents.pop(i)
            raise KeyError(f'SubEvent {sub_uuid} not found in Event {event_uuid}')

    def update_sub_event(self, event_uuid: UUID, sub_uuid: UUID,
                         name: str | None = None, is_finished: bool | None = None) -> SubEvent:
        """更新子任务。name / is_finished 传非 None 时才修改对应字段"""
        with self._get_savedata_loader() as data:
            _, event = self._locate_event(data, event_uuid)
            for sub in event.subevents:
                if sub.uuid == sub_uuid:
                    if name is not None:
                        sub.name = name
                    if is_finished is not None:
                        sub.is_finished = is_finished
                    return sub
            raise KeyError(f'SubEvent {sub_uuid} not found in Event {event_uuid}')

    def toggle_sub_event(self, event_uuid: UUID, sub_uuid: UUID, is_finished: bool) -> SubEvent:
        """设置子任务完成状态"""
        return self.update_sub_event(event_uuid, sub_uuid, is_finished=is_finished)

    # ══════════ 特殊 ══════════

    def get_quick_info(self, include_finished: bool = False) -> dict:
        """概览信息：所有有截止日期的事件（完整事件字段，是否过期由调用方比对 deadline 与当前时间判断）、
        独立事件的前三个与总数、每个项目的前三个事件与总数。
        include_finished 为 False 时，以下所有统计与预览均跳过已完成事件"""
        data = self._get_savedata_loader().readonly()

        def visible(events: list[Event]) -> list[Event]:
            if include_finished:
                return events
            return [e for e in events if not e.is_finished]

        deadlines = [
            e.model_dump(mode='json')
            for e in visible([e for e in [x for p in data.projects for x in p.events.values()]
                              + list(data.independent_events.values())
                              if e.deadline is not None])
        ]
        independent_visible = visible(list(data.independent_events.values()))
        return {
            'deadlines': deadlines,
            'independent': {
                'preview': [e.model_dump(mode='json') for e in independent_visible[:3]],
                'total': len(independent_visible),
            },
            'projects': [
                {'name': p.name, 'uuid': str(p.uuid),
                 'events_preview': [e.model_dump(mode='json') for e in visible(list(p.events.values()))[:3]],
                 'total': len(visible(list(p.events.values())))}
                for p in data.projects
            ],
        }

    # ══════════ HTTP 页面层（薄 wrapper：body 模型 → 调用上方方法） ══════════

    def _project_payload(self, project: Project) -> dict:
        """把内部 `Project` 摊成 HTTP 出口形状：`events` 由 dict 变成数组

        ⚠️ 存储层 `Project.events` 是 `dict[UUID, Event]`（`_locate_event` / `pop` /
        `remove_project` 的 `update()` / `list_projects` 的 dict 推导 / `move_event`
        都依赖这个形状），**不要为迁就前端去改 datamodel**。
        前端契约（`react/src/ApiModel/entity.ts`）里 `ProjectData.events` 是
        `EventData[]`，所以只在出口这一层把它摊平；数组元素是事件自身的
        `model_dump(mode='json')`，uuid 就在元素里，前端按元素 uuid 定位。
        """
        # exclude 掉 events 再单独摊：避免 model_dump 把 UUID 键的 dict 原样带出来
        payload = project.model_dump(mode='json', exclude={'events'})
        # 顺序沿用 dict 的插入顺序（= 事件加入项目的先后），前端要排序自己排
        payload['events'] = [event.model_dump(mode='json') for event in project.events.values()]
        return payload

    def page_index(self) -> bytes:
        return (Path(__file__).parent/'static'/'index.html').read_bytes()

    def page_quick(self, include_finished: bool = False) -> dict:
        return self.get_quick_info(include_finished)

    def page_list(self, project_uuid: UUID | None = None,
                  include_finished: bool = False) -> list[Event]:
        return self.list_events(project_uuid, include_finished)

    def page_list_all(self, include_finished: bool = False) -> list[Event]:
        return self.list_all_events(include_finished)

    # --- 项目 ---
    # 这 5 个是唯一返回 Project 的出口，统一过 _project_payload 把 events 摊成数组

    def page_list_projects(self, include_finished: bool = False) -> list[dict]:
        return [self._project_payload(p) for p in self.list_projects(include_finished)]

    def page_add_project(self, body: ProjectBody) -> dict:
        return self._project_payload(self.add_project(body.name))

    def page_get_project(self, uuid: UUID) -> dict:
        return self._project_payload(self.get_project(uuid))

    def page_update_project(self, uuid: UUID, body: RenameProjectBody) -> dict:
        return self._project_payload(self.update_project(uuid, body.name))

    def page_remove_project(self, uuid: UUID) -> dict:
        return self._project_payload(self.remove_project(uuid))

    # --- 事件 ---

    def page_add_event(self, body: AddEventBody) -> Event:
        return self.add_event(**body.model_dump())

    def page_get_event(self, uuid: UUID) -> Event:
        return self.get_event(uuid)

    def page_update_event(self, uuid: UUID, body: EventPatchBody) -> Event:
        """未传字段 = 不改；body 带 is_finished 时切换完成状态"""
        data = body.model_dump(exclude_none=True)
        if 'is_finished' in data:
            self.toggle_event(uuid, data.pop('is_finished'))
        if data:
            return self.update_event(uuid, **data)
        return self.get_event(uuid)

    def page_remove_event(self, uuid: UUID) -> Event:
        return self.remove_event(uuid)

    def page_move_event(self, body: MoveBody) -> Event:
        return self.move_event(body.event_uuid, body.target_project_uuid)

    # --- 子任务 ---

    def page_add_sub_event(self, event_uuid: UUID, body: SubBody) -> SubEvent:
        return self.add_sub_event(event_uuid, body.name)

    def page_update_sub_event(self, event_uuid: UUID, sub_uuid: UUID,
                              body: SubPatchBody) -> SubEvent:
        return self.update_sub_event(event_uuid, sub_uuid, body.name, body.is_finished)

    def page_remove_sub_event(self, event_uuid: UUID, sub_uuid: UUID) -> SubEvent:
        return self.remove_sub_event(event_uuid, sub_uuid)
