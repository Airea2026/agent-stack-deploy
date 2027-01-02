// Minimal stdio MCP server used by the tests: answers initialize and tools/list with one tool,
// then stays quiet. No dependencies, no network — it only proves the handshake path works when
// the config uses command "node" (the case that broke on Windows when node was rewritten to node.cmd).
let buf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      continue;
    }
    if (msg.id === 1) {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "fixture", version: "1.0.0" } },
        }) + "\n",
      );
    } else if (msg.id === 2) {
      process.stdout.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          result: { tools: [{ name: "echo", description: "Echo text", inputSchema: { type: "object", properties: {} } }] },
        }) + "\n",
      );
    }
  }
});
