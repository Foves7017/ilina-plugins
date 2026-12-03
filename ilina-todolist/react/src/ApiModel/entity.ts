// ───── API 实体：Project → Event → SubEvent ─────
// 来源：后端 plugins/ilina-todolist/datamodel.py
// 与 HTTP API 响应一一对应（GET /events/projects、GET /events/project/{uuid}、
// GET /events/list、GET /events/all、GET /events/event/{uuid} …）
// 本文件只做契约镜像，不含任何前端加工。

export type SubEventData = {
    name: string
    uuid: string
    is_finished: boolean
}

export type EventData = {
    name: string
    uuid: string
    is_finished: boolean
    // 事件说明
    description: string
    // 子任务列表
    subevents: SubEventData[]
    // 创建时间（UNIX 时间戳，秒）
    create_time: number
    // 预计完成时间（UNIX 时间戳，秒；未设置时为 null）
    pred_time: number | null
    // 截止时间（UNIX 时间戳，秒；未设置时为 null）
    deadline: number | null
    // 重要程度和紧急程度（-1.0 ~ 1.0）
    importance: number
    urgency: number
}

export type ProjectData = {
    name: string
    uuid: string
    // 项目内事件：HTTP 接口一律返回数组
    // （2026-12-03 起后端 page_* 出口已把 dict 摊成数组；后端内部存储仍是 {uuid: Event}，那是实现细节）
    events: EventData[]
}