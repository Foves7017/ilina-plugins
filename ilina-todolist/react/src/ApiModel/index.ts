// ───── ApiModel 汇总出口 ─────
// 后端插件的 HTTP 契约在 TypeScript 侧的镜像，按来源分文件：
//   entity.ts    实体三层 Project → Event → SubEvent（后端 datamodel.py）
//   request.ts   POST / PATCH 请求体（后端 http_body.py）
//   response.ts  列表包装（GET /events/list、GET /events/projects）
//
// 只做类型镜像：不加工、不改名、不在这里转数组。

export type { SubEventData, EventData, ProjectData } from './entity'

export type {
    ProjectBody,
    RenameProjectBody,
    AddEventBody,
    EventPatchBody,
    MoveBody,
    SubBody,
    SubPatchBody,
} from './request'

export type { EventListResponse, ProjectListResponse } from './response'
