# 放置数据模型
# 层级：
# 1. 项目（事件列表）
# 2. 事件（完善，包括完成/未完成、创建日期、子任务、等等）
# 3. 子任务（只有完成/未完成）

from time import time
from uuid import UUID

from pydantic import BaseModel, Field

from utils import get_time, get_uuid

LIST_SAVEDATA_FILENAME = 'list.json'

class SubEvent(BaseModel):
    name: str = Field(default_factory=lambda: f'SubEvent-{get_time()}')
    uuid: UUID = Field(default_factory=get_uuid)
    is_finished: bool = Field(default=False)

class Event(BaseModel):
    name: str = Field(default_factory=lambda: f'Event-{get_time()}')
    uuid: UUID = Field(default_factory=get_uuid)
    is_finished: bool = Field(default=False)
    # 事件说明
    description: str = Field(default='')
    # 子任务列表
    subevents: list[SubEvent] = Field(default_factory=list)

    # 创建时间
    create_time: float = Field(default_factory=time)
    # 预计完成时间
    pred_time: float|None = Field(default=None)
    # 截止时间
    deadline: float|None = Field(default=None)

    # 重要程度和紧急程度
    importance: float = Field(default=0, ge=-1, le=1)
    urgency: float = Field(default=0, ge=-1, le=1)

class Project(BaseModel):
    name: str = Field(default_factory=lambda: f'Project-{get_time()}')
    uuid: UUID = Field(default_factory=get_uuid)
    events: dict[UUID, Event] = Field(default_factory=dict)

class SaveData(BaseModel):
    projects: list[Project] = Field(default_factory=list)
    independent_events: dict[UUID, Event] = Field(default_factory=dict)