// 数据模型：与后端 plugins/ilina-todolist/datamodel.py 及 HTTP API 响应一一对应
// 层级：Project → Event → SubEvent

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
    // 项目内事件，以事件 uuid 为键
    events: Record<string, EventData>
}

// ───── 概览：GET /events/quick 响应（后端 get_quick_info） ─────

// 项目概览条目
export type QuickProject = {
    name: string
    uuid: string
    // 项目内前三个事件的预览
    events_preview: EventData[]
    // 事件总数（include_finished 为 false 时不含已完成）
    total: number
}

export type QuickData = {
    // 所有有截止日期的事件（仅含设置了截止时间的事件；是否过期由前端比对 deadline 与当前时间判断）
    deadlines: EventData[]
    // 独立事件区
    independent: {
        // 前三个事件的预览
        preview: EventData[]
        total: number
    }
    // 各项目
    projects: QuickProject[]
}

// ───── 事件修改：PATCH /events/event/{uuid} 请求体（对应 http_body.py 的 EventPatchBody） ─────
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

// ───── 事件列表：GET /events/list 响应（后端 page_list → list_events） ─────
// 可选查询参数：project_uuid（限定项目）、include_finished（是否包含已完成事件）
// 返回扁平的事件数组
export type EventListResponse = EventData[]

// ───── 项目列表：GET /events/projects 响应（后端 page_list_projects → list_projects） ─────
// 返回全部项目（含各项目内的全部事件）
export type ProjectListResponse = ProjectData[]

// ───── 移动事件：POST /events/move 请求体（对应 http_body.py 的 MoveBody） ─────
// ⚠️ 移入独立事件区时**不要传** target_project_uuid（后端是 UUID | None，传空串会 422）
export type MoveBody = {
    event_uuid: string
    target_project_uuid?: string
}

// ───── 项目下拉选项（EventDetial 的「所属项目」用；uuid = '' 代表独立事件区） ─────
export type ProjectOption = {
    uuid: string
    name: string
}
