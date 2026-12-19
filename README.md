# Logic Schematic Legacy

旧版 `ob-logic` 已归档。请使用 [Logic Schematic 新版及迁移说明](https://github.com/fengle992/obsidian-logic-schematic)。请勿同时启用两个版本。

This is the archived ob-logic edition. See the [current project](https://github.com/fengle992/obsidian-logic-schematic) for installation and migration.

在 Obsidian 中连接笔记、绘制因果图，改变前提并观察结论的置信度。

[官网与交互演示](https://logicschematic.com/) · [下载旧版](https://github.com/fengle992/logic-schematic/releases/latest) · [反馈问题](https://github.com/fengle992/logic-schematic/issues)

Map causal relationships, use note properties and task completion as inputs, and simulate confidence across connected diagrams. Desktop only. No account or payment required.

## 安装与升级

1. 在 Releases 的 Assets 中下载 Logic Schematic Legacy.zip。请勿选择 GitHub 自动生成的 Source code 压缩包。
2. 解压后将整个 ob-logic 文件夹放进目标笔记库的 .obsidian/plugins/ 目录。确认文件路径为 .obsidian/plugins/ob-logic/manifest.json。
3. 重新加载 Obsidian，在设置的第三方插件列表中启用 Logic Schematic Legacy。
4. 打开命令面板，执行「Logic Schematic Legacy: 新建逻辑图」。在领域面板双击节点类型，创建第一张图。

升级前请备份笔记库，停用插件后覆盖同名运行文件，保留原有 data.json 和逻辑图。需要 Obsidian 1.5.0 或以上版本。

## 功能

- 使用五种领域模板、自动布局和增量布局组织节点。
- 在节点标题中使用 [[笔记名]]，从笔记属性 CL 或置信度读取数值。
- 使用 AND、OR 等运算符推演条件变化。支持中英文界面。
- 可选的桌面端 MCP 接口支持查询、模拟和编辑。默认关闭，详见 [MCP 使用说明](MCP.md)。

- 在笔记中嵌入逻辑图，例如 ![[逻辑图.shclogic]]。桌面端可导出 PDF、PNG 和 JPG。
- [信号端口](SIGNALS.md)支持 Dataview 输入、图输入、触发器、定时器和输出端。使用 Dataview 查询需要另行安装并启用 Dataview。
- WebSocket 发送默认关闭。启用后，插件向你指定的设备发送通道、置信度、状态、阈值和时间。导出文件会写入你选择的位置。

## English

Logic Schematic Legacy is a visual reasoning plugin for Obsidian. Connect notes, map dependencies, and explore how changes affect a conclusion.

Download Logic Schematic Legacy.zip under [Release assets](https://github.com/fengle992/logic-schematic/releases/latest). Extract the ob-logic folder into your vault’s .obsidian/plugins/ directory, reload Obsidian and enable Logic Schematic Legacy in Community plugins. Keep data.json when upgrading. The optional desktop MCP integration is off by default.

Optional WebSocket output sends signal values and timestamps to an endpoint you configure. Desktop export writes PDF, PNG or JPG to a location you choose.

## 发布说明

本仓库提供完整源码、安装包、文档和问题反馈。第三方组件的许可说明见安装包中的 THIRD-PARTY-NOTICES.txt。

免费安装和使用，未经许可禁止再分发。Free to install and use. Redistribution requires permission. [License](LICENSE)

## Build and review

Use Node.js 22 or later and run `npm ci`, `npm test`, then `npm run build`. The desktop plugin and optional local MCP server share one entry point. Copy main.js, manifest.json and styles.css from dist/ob-logic into the plugin folder. After upgrading from 0.12, copy the new MCP configuration from settings.

## Data access

The plugin reads vault notes and indexes locally. Dataview is optional for advanced queries. WebSocket output is off by default. Enabling it sends channel, confidence, state, threshold and timestamp to your configured device. Export writes only to the selected destination. Optional local MCP uses a named pipe or Unix socket and a per-session credential under ~/.ob-logic-mcp outside the vault. Trusted clients can read graph data and optionally edit graphs. Clients may send that data to their AI provider. See [MCP](MCP.md) and [Signals](SIGNALS.md).

MCP 默认关闭。开启后会在用户主目录的 .ob-logic-mcp 文件夹保存本机会话凭据。升级后请从设置重新复制 MCP 配置。
