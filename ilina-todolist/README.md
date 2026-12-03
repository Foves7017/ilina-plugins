# ilina-todolist 插件

待办列表：`Project → Event → SubEvent` 三层级，独立事件区收纳不属于任何项目的事件。
数据经 FovesConfig 持久化到 `savedata.json`（读 `readonly()`，写在 `with` 块内自动落盘）。

- 文件：`datamodel.py`（数据模型）、`http_body.py`（HTTP 请求体）、`index.py`（接口实现 + MCP/HTTP 注册）
- 所有定位均使用 **uuid**；目标不存在时抛 `KeyError`
- 数据文件：`CONFIG_PATH/<用户名>/list.json`（`LIST_SAVEDATA_FILENAME = 'list.json'` 定义在 `datamodel.py`）
  - 用户名取自 Nginx 注入的 `X-Ilina-Username`，经 `server.py` 的 `RequestUserMiddleware` 落到 `utils.REQUEST_USER`
  - **取不到身份 = 请求无效**，抛 `MissingIdentity` → 401，不碰任何数据（不做兜底，否则并发用户会合流进同一个文件）
  - 用户名校验 `^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$`，防 `../` 路径穿越
  - 目录不存在时由 FovesConfig 首次写入自动创建
- 未认证的路由：只有 `GET /events`（读 `static/index.html`）不需要身份，静态资源同理

## 数据模型

```text
Project   name · uuid · events: dict[UUID, Event]        # 存储形状；HTTP 出口是数组，见「HTTP API」
Event     name · uuid · is_finished · description
          subevents: list[SubEvent]
          create_time · pred_time: float|None · deadline: float|None    # UNIX 秒
          importance · urgency: -1.0 ~ 1.0
SubEvent  name · uuid · is_finished
SaveData  projects: list[Project] · independent_events: dict[UUID, Event]
```

## 通用语义

| 约定 | 说明 |
|---|---|
| 定位 | 一律 uuid；子任务需 `(event_uuid, sub_uuid)` 双键 |
| `include_finished` | 默认 `False` 跳过已完成事件；适用于一切列出/统计类操作（`get_event` 除外） |
| `update_event.pred_time` / `update_event.deadline` | 未传/`None` = 不改；`> 0` = 设置；`<= 0` = 清空 |
| `add_*` 的 `name=None` | 自动生成默认名（`类型-时间戳`） |
| `remove_project` | 项目下所有事件**移入独立事件区**，不级联删除 |
| `move_event` | 原地移动静默成功 |
| 错误 | `KeyError`，由 MCP 层转为工具错误 / HTTP 层返回 500 |

## MCP 工具（18 个）

### 项目

| 工具 | 签名 | 说明 |
|---|---|---|
| `add_project` | `(name?)` | 新建项目 |
| `remove_project` | `(project_uuid)` | 删除项目，事件移入独立区 |
| `update_project` | `(project_uuid, name)` | 重命名 |
| `get_project` | `(project_uuid)` | 单个项目（含全部事件） |
| `list_projects` | `(include_finished=False)` | 全部项目（include_finished 为 False 时跳过各项目内已完成事件） |

### 事件

| 工具 | 签名 | 说明 |
|---|---|---|
| `add_event` | `(name?, project_uuid?, description='', pred_time=None, deadline=None, importance=0, urgency=0)` | `project_uuid` 缺省 → 独立区 |
| `remove_event` | `(event_uuid)` | 删除事件（连子任务） |
| `update_event` | `(event_uuid, name?, description?, pred_time?, deadline?, importance?, urgency?)` | 未传/None = 不改 |
| `toggle_event` | `(event_uuid, is_finished)` | 完成状态 |
| `get_event` | `(event_uuid)` | 单个事件（不过滤） |
| `list_events` | `(project_uuid?, include_finished=False)` | **缺省 = 仅独立区**；指定 = 项目内 |
| `list_all_events` | `(include_finished=False)` | 全部事件（项目内 + 独立区） |
| `move_event` | `(event_uuid, target_project_uuid?)` | 缺省移入独立区 |

### 子任务

| 工具 | 签名 | 说明 |
|---|---|---|
| `add_sub_event` | `(event_uuid, name?)` | |
| `remove_sub_event` | `(event_uuid, sub_uuid)` | |
| `update_sub_event` | `(event_uuid, sub_uuid, name?, is_finished?)` | name / is_finished 传非 None 时才修改对应字段 |
| `toggle_sub_event` | `(event_uuid, sub_uuid, is_finished)` | 仅切换完成状态（update_sub_event 的特例） |

### 特殊

| 工具 | 签名 | 说明 |
|---|---|---|
| `get_quick_info` | `(include_finished=False)` | 概览：`deadlines[]`（完整事件字段，仅含已设截止时间的；是否过期由调用方比对 deadline 判断）、`independent.preview[≤3] + total`、`projects[].events_preview[≤3] + total` |

## HTTP API（16 条，前缀 `/events`）

资源式路由：查 GET / 增 POST / 部分改 PATCH / 删 DELETE。
GET 参数走 query；写操作 body 为 JSON（模型见 `http_body.py`）；定位参数走路径。
返回值为操作后的对象（JSON）。

> **2026-12-03 变更：`Project.events` 的响应形状由对象改为数组**
>
> 返回 `Project` 的 5 个接口——`GET /events/projects`、`POST /events/projects`、
> `GET /events/project/{uuid}`、`PATCH /events/project/{uuid}`、`DELETE /events/project/{uuid}`——
> 响应里的 `events` 现在是**数组**（原先是「uuid → 事件」的对象）。
>
> - 原因：与前端新建的类型契约 `react/src/ApiModel/entity.ts` 对齐（`ProjectData.events: EventData[]`）。
> - 形状：`{"name": str, "uuid": str, "events": [ {事件完整对象，自带 uuid}, … ]}`；
>   数组顺序 = 事件加入该项目的先后（dict 插入顺序），需要其它排序由前端自行处理。
> - **存储层不变**：`datamodel.py` 的 `Project.events` 仍是 `dict[UUID, Event]`
>   （`_locate_event`、`remove_project` 的事件搬迁、`move_event` 等都依赖它）；
>   摊平只发生在 `index.py` 的 HTTP 出口（`_project_payload`）。
> - **MCP 工具不变**：18 个 `todolist_*` 工具及其调用的业务方法返回值仍是 pydantic 对象 / 对象列表。
> - 不受影响：`GET /events/list`、`GET /events/all`、`GET /events/event/{uuid}` 本来就返回事件（数组/对象）；
>   `GET /events/quick` 的 `projects[]` 里是 `events_preview`/`total`，本来也不是 `Project`。

| 方法 | 路径 | 对应工具 | 参数 |
|---|---|---|---|
| GET | `/events/quick` | `get_quick_info` | query: `include_finished?` |
| GET | `/events/list` | `list_events` | query: `project_uuid?`、`include_finished?` |
| GET | `/events/all` | `list_all_events` | query: `include_finished?` |
| GET | `/events/projects` | `list_projects` | query: `include_finished?` |
| POST | `/events/projects` | `add_project` | body: `name?` |
| GET | `/events/project/{uuid}` | `get_project` | |
| PATCH | `/events/project/{uuid}` | `update_project` | body: `name`（必填） |
| DELETE | `/events/project/{uuid}` | `remove_project` | |
| POST | `/events/event` | `add_event` | body: `name?`、`project_uuid?`、`description?`、`pred_time?`、`deadline?`、`importance?`、`urgency?` |
| GET | `/events/event/{uuid}` | `get_event` | |
| PATCH | `/events/event/{uuid}` | `update_event`（+`is_finished?` 并入 toggle） | body: 全可选字段 |
| DELETE | `/events/event/{uuid}` | `remove_event` | |
| POST | `/events/move` | `move_event` | body: `event_uuid`、`target_project_uuid?` |
| POST | `/events/event/{event_uuid}/sub` | `add_sub_event` | body: `name?` |
| PATCH | `/events/event/{event_uuid}/sub/{sub_uuid}` | `update_sub_event`（toggle 并入 PATCH） | body: `name?`、`is_finished?`（非 None 才改） |
| DELETE | `/events/event/{event_uuid}/sub/{sub_uuid}` | `remove_sub_event` | |

示例：

```bash
# 新建独立事件
curl -X POST http://127.0.0.1:7326/events/event \
  -H "Content-Type: application/json" \
  -d '{"name": "缴房租", "deadline": 1789000000, "urgency": 0.7}'

# 列出独立区未完成事件
curl "http://127.0.0.1:7326/events/list"

# 完成事件（toggle 并入 PATCH）
curl -X PATCH http://127.0.0.1:7326/events/event/<uuid> \
  -H "Content-Type: application/json" -d '{"is_finished": true}'
```

## 页面开发

静态资源约定（宿主已实装）：

- `plugins/ilina-todolist/static/*` → `/ilina-todolist/static/*`
- 工作区根 `assets/*` → `/assets/*`（公共资源，sashimi-ui 已部署于 `assets/sashimi/css/`）

页面引入 sashimi 顺序：`default.theme.css` → `baseline.css` → `bundle.css`（或按需引组件分文件）。颜色一律使用 `--sui-*` token。
