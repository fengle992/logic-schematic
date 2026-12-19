const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const {
  StdioServerTransport,
} = require("@modelcontextprotocol/sdk/server/stdio.js");
const net = require("net"),
  fs = require("fs"),
  tools = require("./mcp-tools");
const { endpoint, address } = require("./mcp-address");
function request(name, args) {
  return new Promise((resolve, reject) => {
    const { token } = JSON.parse(fs.readFileSync(endpoint(__dirname), "utf8"));
    if (!/^[a-f0-9]{64}$/.test(token)) throw Error("Invalid Logic Schematic session");
    const client = net.createConnection(address(token));
    let data = "";
    client.setEncoding("utf8");
    client.setTimeout(30000, () => client.destroy(Error("Logic Schematic timeout")));
    client.on("error", reject);
    client.on("connect", () =>
      client.write(JSON.stringify({ token, name, args }) + "\n"),
    );
    client.on("data", (chunk) => {
      data += chunk;
      if (data.length > 16000000) client.destroy(Error("Result too large"));
    });
    client.on("end", () => {
      try {
        const response = JSON.parse(data);
        if (response.error) throw Error(response.error);
        resolve(response.result);
      } catch (err) {
        reject(err);
      }
    });
  });
}
const server = new McpServer({ name: "ob-logic", title: "Logic Schematic", version: "0.14.0" });
for (const [name, [description, inputSchema, write]] of Object.entries(tools)) {
  server.registerTool(
    name,
    {
      description,
      inputSchema,
      annotations: {
        readOnlyHint: !write,
        destructiveHint: name === "edit_graph",
        openWorldHint: false,
      },
    },
    async (args) => {
      try {
        const result = await request(name, args);
        return {
          content: [{ type: "text", text: JSON.stringify(result) }],
          structuredContent: result,
        };
      } catch (err) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: ["ENOENT", "ECONNREFUSED", "EPIPE"].includes(err.code)
                ? "Open the correct Obsidian vault and enable Logic Schematic MCP in settings."
                : err.message,
            },
          ],
        };
      }
    },
  );
}
server.connect(new StdioServerTransport()).catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
