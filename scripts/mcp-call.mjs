import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

// Opens a connection to the pinned local SmartBear MCP server (Swagger client only).
async function connect() {
  const version = process.env.SMARTBEAR_MCP_VERSION;
  if (!version) throw new Error("SMARTBEAR_MCP_VERSION is not set");
  if (!process.env.SWAGGER_API_KEY) throw new Error("SWAGGER_API_KEY is not set");

  const transport = new StdioClientTransport({
    command: "npx",
    args: ["-y", `@smartbear/mcp@${version}`],
    env: { ...process.env, MCP_CLIENTS: "Swagger" }, // load only the Swagger client
  });
  const client = new Client({ name: "github-ci", version: "1.0.0" });
  await client.connect(transport);
  return client;
}

// Lists every tool the server exposes, with its input schema.
export async function listSwaggerTools() {
  const client = await connect();
  try {
    const { tools } = await client.listTools();
    return tools.map((t) => ({ name: t.name, inputSchema: t.inputSchema }));
  } finally {
    await client.close();
  }
}

// Opens one server connection for several calls. call(toolSuffix, args) returns the
// tool's text output and throws when the server sets isError. Always close() it.
// toolSuffix matches the end of the tool name, e.g. "scan_api_standardization"
// (tools are named swagger_<name> in @smartbear/mcp 0.45.0).
export async function openSwaggerSession() {
  const client = await connect();
  const { tools } = await client.listTools();
  return {
    async call(toolSuffix, args) {
      const tool = tools.find((t) => t.name.endsWith(toolSuffix));
      if (!tool) throw new Error(`No MCP tool ending in "${toolSuffix}"`);
      const result = await client.callTool({ name: tool.name, arguments: args });
      const text = result.content
        .filter((c) => c.type === "text")
        .map((c) => c.text)
        .join("\n");
      if (result.isError) throw new Error(`${tool.name} failed: ${text}`);
      return text;
    },
    close: () => client.close(),
  };
}

// Calls one SmartBear MCP tool and returns its text output.
export async function callSwaggerTool(toolSuffix, args) {
  const session = await openSwaggerSession();
  try {
    return await session.call(toolSuffix, args);
  } finally {
    await session.close();
  }
}

// CLI:
//   node mcp-call.mjs --list
//   node mcp-call.mjs <toolSuffix> '<json args>'
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [first, json = "{}"] = process.argv.slice(2);
    if (first === "--list") {
      console.log(JSON.stringify(await listSwaggerTools(), null, 2));
    } else if (first) {
      console.log(await callSwaggerTool(first, JSON.parse(json)));
    } else {
      throw new Error("Usage: node mcp-call.mjs --list | <toolSuffix> '<json args>'");
    }
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
