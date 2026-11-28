# 本仓库说明

本仓库提供了由四叶开发的，可以直接应用在 Ilina plugin frame 中的插件

# ciallo

Ciallo～(∠・ω< )⌒☆
示例插件，Ilina plugin frame 自带这个插件，它展示了插件框架的所有基础功能。

# list

待办列表：`Project → Event → SubEvent` 三层级，18 个 MCP 工具 + 16 条 HTTP 路由，
数据按用户名分目录存在 `CONFIG_PATH/<用户名>/list.json`。详见 `list/README.md`。

# ilina-context-insert

把文本投进 dsh 的任意会话并唤醒它（MCP 工具，无 HTTP 路由）。端口自动发现、
token 走机器级注册表、正文自动带「来自 <会话 id> 的消息」前缀（依赖 `dsh-plugin-mcp-session-meta`，
缺它则前缀消失）。详见 `ilina-context-insert/README.md`。
