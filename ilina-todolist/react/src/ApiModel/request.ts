// ───── 请求体模型（POST / PATCH 的 body） ─────
// 来源：后端 plugins/ilina-todolist/http_body.py
// 字段名与后端 pydantic 模型逐项对应；`X | None = ...` 译作 `x?: X | null`。

// POST /events/projects —— 名字留空时不带字段，后端自动生成默认名
export type ProjectBody = {
    name?: string | null
}

// PATCH /events/project/{uuid} —— name 必填
export type RenameProjectBody = {
    name: string
}

// POST /events/event —— project_uuid 缺省 = 挂进独立事件区
export type AddEventBody = {
    name?: string | null
    project_uuid?: string | null
    description?: string
    pred_time?: number | null
    deadline?: number | null
    importance?: number
    urgency?: number
}

// PATCH /events/event/{uuid} 请求体
// 全可选字段，未传 = 不改；pred_time / deadline：>0 设置，<=0 清空；is_finished 存在时触发完成状态切换
export type EventPatchBody = {
    name?: string
    description?: string
    pred_time?: number
    deadline?: number
    importance?: number
    urgency?: number
    is_finished?: boolean
}

// POST /events/move 请求体
// ⚠️ 移入独立事件区时**不要传** target_project_uuid（后端是 UUID | None，传空串会 422）
export type MoveBody = {
    event_uuid: string
    target_project_uuid?: string
}

// POST /events/event/{event_uuid}/sub —— name 缺省时后端自动生成默认名
export type SubBody = {
    name?: string | null
}

// PATCH /events/event/{event_uuid}/sub/{sub_uuid}
// name / is_finished 传非 None 时才修改对应字段
export type SubPatchBody = {
    name?: string | null
    is_finished?: boolean | null
}
