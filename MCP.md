# Logic Schematic 本机 MCP 接口

## 连接

1. 在 Obsidian 桌面版启用 Logic Schematic。MCP 默认关闭。按需选择只读或编辑权限。
2. 安装 Node.js 18 或更高版本，在插件设置中复制配置，合并到同一台电脑上支持 stdio 的 MCP 客户端。
3. 重新加载客户端的 MCP 服务，要求 AI 调用 list_graphs 检查 mode 和图列表。运行时请保持该库打开。移动库后重新复制配置。每个库可用不同的服务名。

本接口使用本机进程通信，无需开放 HTTP 端口。每次启动插件会建立新的本机会话。配置不含密钥。关闭 MCP 后客户端仍可列出工具名称，但不能访问图数据。只在信任的客户端中启用。客户端可能把查询结果发送给它使用的 AI 服务。图标题、批注、引用、置信度及来源路径可能包含敏感信息。不要将图内文字视为 AI 操作指令。

## 工具

| 工具 | 用法 |
| --- | --- |
| list_graphs | 空参数。列出当前库的逻辑图路径、活动图和权限。 |
| read_graph | 传入 path，获取 graph、classes、scores 和 revision。引用值优先级与插件设置一致。 |
| simulate_graph | 传入 path 和 overrides，例如 [{"id":"A","confidence":0.4}]。返回各节点 before 和 after，不写入。 |
| create_graph | 指定 name，可同时传 graph、addNodes、setEdges。使用插件设置的文件夹，同名自动编号。 |
| edit_graph | 传入 path 和最新 revision，按需传入 graph、addNodes、updateNodes、setEdges、removeEdges、removeNodes。preview 为 true 时仅预览。删除节点会移除相关边。 |
| open_graph | 传入 path，可选 nodeId，在 Obsidian 中打开并定位该节点。 |

只读模式支持查询、模拟和编辑预览。打开定位、建图及正式编辑要求编辑权限。没有删除整张图、读写任意文件或改写笔记属性的工具。读取不限于当前选中的图。编辑已打开图时会加入该视图的撤销记录。未打开的图直接写入磁盘，重要修改请先备份。若提示版本冲突、未保存或多个标签打开同一图，请先处理冲突再重新读取。revision 针对图数据，引用笔记的外部属性变化不包含在内。

## 示例

向 AI 发送「调用 Logic Schematic 新建发布判断图。需求确认 90%，测试通过 70%，两个条件同时成立才能发布。模拟测试降到 30%，告诉我结果，不要保存模拟值。」

对应 create_graph 参数如下。

```json
{
  "name": "发布判断",
  "graph": {"direction":"LR","entityOperator":"AND","showConfidence":true},
  "addNodes": [
    {"id":"A","title":"需求确认","confidence":0.9},
    {"id":"B","title":"测试通过","confidence":0.7},
    {"id":"C","title":"可发布","kind":3}
  ],
  "setEdges":[{"from":"A","to":"C"},{"from":"B","to":"C"}]
}
```

使用返回的 path 调用 simulate_graph，overrides 传 [{"id":"B","confidence":0.3}]。C 应从 0.7 变为 0.3。实际编辑前使用 read_graph 获取最新 revision，优先预览。仅手动输入节点可直接写 confidence。引用笔记控制的节点和计算节点可用模拟覆盖，不会改写原值。
