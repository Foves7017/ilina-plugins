// ───── 响应结构：列表包装与概览 ─────
// 实体本身的形状见 ./entity；这里放「一次请求返回的容器」。

import type { EventData, ProjectData } from './entity'

// ───── 事件列表：GET /events/list 响应（后端 page_list → list_events） ─────
// 可选查询参数：project_uuid（限定项目）、include_finished（是否包含已完成事件）
// 返回扁平的事件数组
export type EventListResponse = EventData[]

// ───── 项目列表：GET /events/projects 响应（后端 page_list_projects → list_projects） ─────
// 返回全部项目（含各项目内的全部事件）
export type ProjectListResponse = ProjectData[]