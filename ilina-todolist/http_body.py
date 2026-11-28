# list 插件的 HTTP 请求体模型（供 index.py 的页面路由使用）
from uuid import UUID

from pydantic import BaseModel, Field


class ProjectBody(BaseModel):
    """POST /events/projects"""
    name: str | None = None

class RenameProjectBody(BaseModel):
    """PATCH /events/project/{uuid}"""
    name: str


class AddEventBody(BaseModel):
    """POST /events/event"""
    name: str | None = None
    project_uuid: UUID | None = None
    description: str = ''
    pred_time: float | None = None
    deadline: float | None = None
    importance: float = Field(default=0, ge=-1, le=1)
    urgency: float = Field(default=0, ge=-1, le=1)


class EventPatchBody(BaseModel):
    """PATCH /events/event/{uuid}——全可选字段，未传 = 不改。
    pred_time / deadline：>0 设置，<=0 清空；is_finished 存在时触发完成状态切换"""
    name: str | None = None
    description: str | None = None
    pred_time: float | None = None
    deadline: float | None = None
    importance: float | None = Field(default=None, ge=-1, le=1)
    urgency: float | None = Field(default=None, ge=-1, le=1)
    is_finished: bool | None = None


class MoveBody(BaseModel):
    """POST /events/move"""
    event_uuid: UUID
    target_project_uuid: UUID | None = None


class SubBody(BaseModel):
    """POST /events/event/{event_uuid}/sub"""
    name: str | None = None


class SubPatchBody(BaseModel):
    """PATCH /events/event/{event_uuid}/sub/{sub_uuid}
    name / is_finished 传非 None 时才修改对应字段"""
    name: str | None = None
    is_finished: bool | None = None
