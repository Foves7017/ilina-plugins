# process_bar 插件

内存态的进度条集合：外部脚本 POST 上报进度，页面轮询显示。

典型用法是给长时间跑的任务（模型训练、批量转码、爬虫）挂一条进度条，
在浏览器里盯着看，不用去翻日志。

## 三条性质

1. **内存态**：数据只存在 `Index.bars` 里，**进程重启即清空**，不落盘、不进 `config/`。
2. **不按用户分数据**：没有 `REQUEST_USER`，也不碰 `X-Ilina-Username`。
   所有人看到的是同一份进度条——它描述的是「这台机器上正在跑的那个任务」，
   不是「某个人自己的清单」。
3. **登记首页卡片**：`entries` 里有一条 `Entry(title='进度条', order=20)`，
   首页上排在做「待办事件」（order=10）后面。`path` **故意不写**——留空时加载器会
   自动取本插件第一条 `text/html` 的 GET 路由（也就是 `/process_bar`），
   以后改路径卡片自己会跟着走，不会留下指错的卡。

## 文件

| 文件 / 目录 | 内容 |
|---|---|
| `__init__.py` | `from .index import Index`（不能省，加载器只认包上的 `Index`） |
| `index.py` | 全部后端实现：数据模型、路由、增删改查 |
| `static/` | 前端构建产物，由 loader 自动挂到 `/process_bar/static/*` |
| `react/` | 前端源码（Vite + React 19 + MUI + TanStack Query） |
| `测试_进度上报.py` | 冒烟测试脚本，只用标准库，不需要装 requests |

## 接口

全部参数走 **query string**（标量参数，FastAPI 的默认行为），返回 JSON。

| 方法 | 路径 | 参数 | 行为 |
|---|---|---|---|
| GET | `/process_bar` | —— | 直出 `static/index.html` |
| GET | `/process_bar/data` | —— | 返回全部进度条 `{label: {value, description}}`，键序＝创建顺序 |
| POST | `/process_bar/create` | `label` | 新建，进度 0、描述空。标签已存在 → **409** |
| POST | `/process_bar/update` | `label`、`new_value`、`description` | 更新进度与描述。进度自动夹到 `0~1`；标签不存在 → **404** |
| POST | `/process_bar/remove` | `label` | 删除；标签不存在 → **404** |

```bash
# 端口取自工程根 global_config.json 的 `port`（本工程是 7326，不是 GUI-IV 的 23535）
# 建一条
curl -X POST 'http://127.0.0.1:7326/process_bar/create?label=demo'
# 报到 50%
curl -X POST 'http://127.0.0.1:7326/process_bar/update?label=demo&new_value=0.5&description=一半了'
# 完成
curl -X POST 'http://127.0.0.1:7326/process_bar/update?label=demo&new_value=1&description=完成'
# 删掉
curl -X POST 'http://127.0.0.1:7326/process_bar/remove?label=demo'
```

⚠️ **`/process_bar` 不判身份**：本工程框架内建的三条路由（`/`、`/index`、`/plugins`）
受 `require_identity` 管，本机直连会 401；但插件自己的路由不受这个开关影响，
无 `X-Ilina-Username` 照样 200。

`label` 是**唯一主键**：同名即同一条，所以上报端要自己保证标签唯一
（例如带上任务名或时间戳）。重复 create 不会覆盖，直接 409。

## 前端

源码在 `react/`，与 `static/` 同属插件目录，所以 `vite.config.ts` 里的
`build.outDir: '../static'` 正好落在 `plugins/process_bar/static/`，不用改。

```bash
cd plugins/process_bar/react
npm install
npm run build     # → plugins/process_bar/static/
```

- `base: '/process_bar/static/'`，必须与插件目录名一致，否则整站资源 404
- dev（`npm run dev`，5173）时页面与接口不同源，靠 `server.proxy` 把 4 条 API 转到 **7326**
  （= 工程根 `global_config.json` 的 `port`；改了配置这里四条 target 要跟着改）；
  只列 API 路径，**不能**写 `'/process_bar'`——那会把页面自己的 JS/CSS 一起代理走
- 页面靠 TanStack Query 轮询 `GET /process_bar/data`，默认 1 秒一档，可在页面上改
- **产物要一起提交**：部署侧不跑 `npm run build`

**favicon 与 `public/`**

`react/index.html` 里写的是 `href="/favicon.ico"`，源文件放在 `react/public/favicon.ico`——
与 `plugins/ilina-todolist` 同一套做法。build 时 Vite 会按 `base` 把它重写成
`/process_bar/static/favicon.ico` 并复制到 `static/`，所以**重新 build 不会丢 favicon**。

（2026-11-28 补的：原 `react/index.html` 里漏了那行 `<link>`，`static/index.html` 里的那行
是更早一次 build 留下的，直接重建就会消失；同时 `react/public/` 目录也是这次补的。）

这颗 favicon 是 2026-11-28 压过的 **10,192 字节**（原 270,622），
由 256×256 原图缩成 16/32/48 三档，`static/` 与 `react/public/` 两份内容相同。

## 冒烟测试

```bash
# 服务已在跑的前提下（地址默认从工程根 global_config.json 的 port 读，现在是 7326）
python plugins/process_bar/测试_进度上报.py
# 或指定标签与地址
python plugins/process_bar/测试_进度上报.py 我的标签 http://127.0.0.1:7326
```

约 6 秒，流程是：清理同名残留 → 创建 → 分段上报（每步隔 1 秒，可以盯着页面看进度爬）
→ 故意传 1.5 验越界夹取 → 删除 → 验 404。全部符合期望才算过。

## 坑

| 症状 | 原因 |
|---|---|
| 页面空白、`/process_bar/static/assets/*.js` 404 | `vite.config.ts` 的 `base` 与插件目录名不一致，或者根本没 build |
| build 之后 `static/` 里什么都没变 | `outDir` 写错了。从 `plugins/process_bar/react/` 出发必须是 `'../static'` |
| `POST /create` 回 422 | 参数没走 query：标量参数（`label: str`）FastAPI 只从 query 取，塞进 JSON body 不认 |
| 重启后进度条全没了 | 设计如此，内存态 |
| 路由 404 但插件加载没报错 | `PageData` 的 `path` 漏了前导 `/`，或同一个 `path`+`method` 写了两次（后者静默覆盖前者） |
