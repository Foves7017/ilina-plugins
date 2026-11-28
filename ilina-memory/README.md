# ilina-memory 插件

记忆树：每个节点是一份自带 `uuid` / `parent` / `children` 的 JSON，整棵树靠 `children` 串起来。

**数据按用户分目录**；**修改是原地进行的（UUID 不变）**，每次改动前把当前版本归档到独立的 history 目录。

- 文件：`data_model.py`（节点模型 + 路径函数）、`memory_manager.py`（全部业务逻辑）、`index.py`（MCP / HTTP 注册）、`root_memory_temp.md`（首次建树的根节点正文模板）
- 数据位置：`CONFIG_PATH/<用户名>/memories/` 与 `CONFIG_PATH/<用户名>/memories_history/`
- 身份：用户名取自 Nginx 注入的 `X-Ilina-Username`，经 `server.py` 的 `RequestUserMiddleware` 落到 `utils.REQUEST_USER`
  - **取不到或格式非法 = 请求无效**，抛 `MissingIdentity` → 401，不碰任何数据（不做兜底，否则并发用户会合流进同一个文件）
  - 用户名校验 `^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$`，防 `../` 路径穿越
- **第一次访问某个用户时自动建树**：读 `root_memory_temp.md` 作正文建根节点。插件加载阶段不碰磁盘

## 数据布局

```text
CONFIG_PATH/
  <用户名>/
    memories/
      metadata.json                       # root_memory / must_read_memories
      <UUID 末两位>/<uuid>.json            # 当前版本，每个节点一个文件
    memories_history/
      <UUID 末两位>/<uuid>.<毫秒>.json      # 每次修改前的快照
```

- 分桶规则：UUID **末两位**（v7 的高位是时间戳，前两位 35 年才进位一次等于不分桶；末两位来自 `rand_b`，分布均匀）
- 历史目录**不在树里、不参与遍历**，只是躺在旁边的存档；文件名自带毫秒时间戳，按字典序就是时间序，不需要在 JSON 里维护 UUID 链
- `metadata.json` 丢了不可怕——可怕的是**存在但读不出来**：那种情况会直接抛错，绝不会用空元信息覆盖（会永久丢失 `root_memory` 指针）

## 节点模型（`MemoryNode_v4`）

| 字段 | 说明 |
|---|---|
| `uuid` | 节点身份，**创建后永不改变** |
| `device` | 创建它的设备名，取自 `X-Ilina-DeviceName`；没有这个头就回退本机 `DEVICE_NAME` |
| `create_time` | 创建时间（UNIX 秒） |
| `version` | 固定 4 |
| `title` | 记忆名，**同一父节点下不允许重名** |
| `content` | 正文（markdown，禁一级/二级标题） |
| `parent` | 父节点 uuid；根节点的父是 `NULL_UUID` |
| `children` | `{uuid: title}`，树结构就靠它 |
| `modify_history` | `{时间戳: 这次改了什么}`，**只存描述文字，不指向历史节点** |
| `is_active` | 恒为 `True`（保留字段只为兼容旧数据） |
| `linked_nodes` | 相关节点 `{uuid: title}`，与 `children` 无关，双向对称 |

## 修改语义（2026-11-28 起）

`memory_modify_node` 是**原地修改**：

1. 先把当前版本原样写进 `memories_history/<桶>/<uuid>.<毫秒>.json`
2. 改字段、覆盖回 `memories/<桶>/<uuid>.json` —— **UUID 不变**
3. 只有标题变了才动父节点（`children` 里存的是 `uuid → title`）

所以改一次只写 1~2 个文件，不用同步父 children / 子 parent / 反向链接 / 必读指针。

⚠️ 这是与 **IlinaGUI-IV 那份 memory 插件最大的分叉**：旧版是「复制成新 UUID 的节点 + 旧节点标 `is_active=False`」，改一次要同步五处指针，漏一处就是静默 bug，而且并发改同一节点会留下两份同名节点、无法删除。

## MCP 工具（12 个）

### 读

| 工具 | 签名 | 说明 |
|---|---|---|
| `memory_start` | `()` | 根记忆 + 全部必读节点，返回 markdown |
| `memory_get_root` | `()` | 只有根 |
| `memory_get_node` | `(uuid_str)` | 按 UUID 读单个节点 |
| `memory_get_node_after` | `(after_timestamp)` | 某时刻之后**创建**的节点清单 |
| `memory_search` | `(pattern, max_time=60)` | 正则搜正文，遍历活跃树；`max_time=0` 不限时 |
| `memory_get_modify_history` | `(uuid_str)` | 「时间 + 这次改了什么」 |
| `memory_get_history` | `(uuid_str, version='')` | 空 = 列版本清单；毫秒时间戳 / `latest` = 读那一版 |

### 写

| 工具 | 签名 | 说明 |
|---|---|---|
| `memory_add_node` | `(parent_uuid_str, title, content)` | 建子节点；返回新节点 |
| `memory_move_node` | `(uuid_str, new_parent_uuid_str)` | 移动节点，子树跟着走 |
| `memory_modify_node` | `(uuid_str, new_str, old_str, new_title='')` | 原地修改，见上节 |
| `memory_add_link` | `(node1_uuid_str, node2_uuid_str)` | 建立相关节点关系，幂等 |
| `memory_remove_link` | `(node1_uuid_str, node2_uuid_str)` | 解除，关系不存在也算成功 |

## HTTP

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/memory/start` | 同 `memory_start`，`content_type = text/markdown` |

静态资源：无。首页入口：无（`entries` 默认空，不会出现在框架首页）。

## 已知取舍

- **没有删除节点的工具**：只增不删。要「删」就改标题加废弃标记
- **允许环**：`move_node` 无环检测。成环后那部分会从根断开，只能靠 UUID 直接访问
- **`old_str` 未命中不报错**：正文不变，但**仍算一次修改**（照样归档一版、照样写一条 `modify_history`）。锚点尽量短且唯一——含反斜杠的路径尤其容易匹配失败
- **遍历是朴素递归、不防环**：树里有环时 `memory_get_node_after` 会重复计数（`memory_search` 另有 `searched_uuids` 去重，不受影响）
- `is_active` 恒 `True`；同目录的 `_modify/_reset_is_active.py` 只对**旧格式**数据有意义，新数据用不上

## 与 IlinaGUI-IV 版本的关系

同源但已分叉（见「修改语义」）。把旧树迁成本格式用：

```text
D:\Find-A-Way-VII\IlinaGUI-IV\.ilina\_工具\memory_migrate_to_users.py
  --user <用户名> --dry-run     # 空跑看统计
  --user <用户名>               # 真跑
  --user <用户名> --force       # 目标非空时整份覆盖，可重复执行
```

源目录只读，工具不会改动 IlinaGUI-IV 的任何文件。

⚠️ 两边的 `memory_*` 工具名**完全一致**，同时接进同一个 MCP 客户端会撞车。启用本服务前先决定旧的那套怎么办。
