// stdio MCP server mode: `agent-stack-deploy mcp`.
// Exposes the same recipe catalogue and the same real handshake as the CLI, so an AI
// client can list recipes, inspect one, smoke-test it, and get the exact config entry
// to add. It deliberately never writes client config files: plan_add_server returns the
// entry and the file path, and the human runs `add` when they agree.
import { createInterface } from "node:readline";
import { VERSION } from "./version.mjs";
import { loadRecipes, getRecipe, resolveRecipe } from "./recipes.mjs";
import { verifyServer } from "./mcp-client.mjs";
import { CLIENTS, clientTarget, serverEntry } from "./configs.mjs";

export const PROTOCOL_VERSION = "2025-06-18";

const CLIENT_VALUES = [...Object.keys(CLIENTS), "print"];

const SET_SCHEMA = {
  type: "object",
  description: "Values for required recipe inputs, e.g. {\"dirs\":\"./data\"}",
  additionalProperties: { type: "string" },
};

export const TOOLS = [
  {
    name: "list_servers",
    description: "List the MCP server recipes this toolkit can add and smoke-test (free starter + pro).",
    inputSchema: {
      type: "object",
      properties: { tier: { type: "string", enum: ["free", "pro", "all"], default: "all" } },
      additionalProperties: false,
    },
  },
  {
    name: "get_server",
    description: "Get one recipe in full: pinned package, inputs, tier and upstream credit.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string", description: "recipe id, e.g. filesystem" } },
      required: ["id"],
      additionalProperties: false,
    },
  },
  {
    name: "verify_server",
    description:
      "Smoke-test a recipe for real: runs the stdio handshake (initialize -> tools/list) and reports tool count, schema size, startup time and tool names.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        set: SET_SCHEMA,
        timeoutMs: { type: "number", description: "default 60000" },
      },
      required: ["id"],
      additionalProperties: false,
    },
  },
  {
    name: "plan_add_server",
    description:
      "Return the exact config entry and target file for adding a recipe to a client (claude, cursor, vscode, claude-desktop or print). Writes nothing.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        client: { type: "string", enum: CLIENT_VALUES, default: "print" },
        set: SET_SCHEMA,
        cwd: { type: "string", description: "project directory for project-scoped clients" },
      },
      required: ["id"],
      additionalProperties: false,
    },
  },
];

const str = (v) => (v === undefined || v === null ? "" : String(v));

function pickSet(args) {
  const set = args && args.set && typeof args.set === "object" ? args.set : {};
  const out = {};
  for (const [k, v] of Object.entries(set)) out[k] = str(v);
  return out;
}

function compactRecipe(r) {
  return {
    id: r.id,
    title: r.title,
    tier: r.tier,
    summary: r.summary,
    needs: (r.inputs || []).map((i) => `${i.name}${i.required ? " (required)" : ""}`),
  };
}

function missingError(resolved) {
  return `missing required input(s): ${resolved.missing.map((m) => m.name).join(", ")} — pass set: { ${resolved.missing
    .map((m) => `"${m.name}": "..."`)
    .join(", ")} }`;
}

function bad(text) {
  return { content: [{ type: "text", text }], isError: true };
}

function ok(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  return { content: [{ type: "text", text }] };
}

async function callTool(name, args = {}) {
  if (name === "list_servers") {
    const tier = args.tier && args.tier !== "all" ? str(args.tier) : null;
    if (tier && tier !== "free" && tier !== "pro") return bad("tier must be free, pro or all");
    const recipes = loadRecipes().filter((r) => !tier || r.tier === tier);
    return ok(recipes.map(compactRecipe));
  }
  if (name === "get_server") {
    try {
      return ok(getRecipe(str(args.id)));
    } catch (err) {
      return bad(err.message);
    }
  }
  if (name === "verify_server") {
    let recipe;
    try {
      recipe = getRecipe(str(args.id));
    } catch (err) {
      return bad(err.message);
    }
    const resolved = resolveRecipe(recipe, pickSet(args));
    if (resolved.missing.length) return bad(missingError(resolved));
    const timeoutMs = Number.isFinite(Number(args.timeoutMs)) && Number(args.timeoutMs) > 0 ? Number(args.timeoutMs) : 60000;
    const r = await verifyServer(resolved, { timeoutMs });
    const out = { id: resolved.id, ...r };
    delete out.stderr;
    if (!r.ok) out.hint = "The upstream server did not answer the handshake. Check the required inputs, then retry or try agent-stack-deploy doctor locally.";
    return r.ok ? ok(out) : { ...bad(JSON.stringify(out, null, 2)) };
  }
  if (name === "plan_add_server") {
    let recipe;
    try {
      recipe = getRecipe(str(args.id));
    } catch (err) {
      return bad(err.message);
    }
    const resolved = resolveRecipe(recipe, pickSet(args));
    if (resolved.missing.length) return bad(missingError(resolved));
    const client = str(args.client || "print");
    if (!CLIENT_VALUES.includes(client)) return bad(`client must be one of: ${CLIENT_VALUES.join(", ")}`);
    const shape = client === "print" ? "mcpServers" : clientTarget(client, args.cwd ? str(args.cwd) : process.cwd()).shape;
    const file = client === "print" ? null : clientTarget(client, args.cwd ? str(args.cwd) : process.cwd()).file;
    const entry = serverEntry(resolved, shape);
    const sets = Object.entries(resolved.values)
      .filter(([k]) => k !== "MEMORY_FILE_PATH")
      .map(([k, v]) => `--set ${k}="${v}"`)
      .join(" ");
    const rootKey = shape === "vscode" ? "servers" : "mcpServers";
    return ok({
      id: resolved.id,
      client,
      file,
      merge: { [rootKey]: { [resolved.id]: entry } },
      command: `npx agent-stack-deploy add ${resolved.id} --client=${client}${sets ? " " + sets : ""}`,
      written: false,
    });
  }
  return bad(`unknown tool "${name}"`);
}

export function handleMessage(msg) {
  if (!msg || typeof msg !== "object") return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "invalid request" } };
  const { id, method, params } = msg;
  // Notifications (no id) never get a response.
  if (id === undefined || id === null) {
    if (typeof method !== "string") return null;
    return null;
  }
  if (typeof method !== "string") return { jsonrpc: "2.0", id, error: { code: -32600, message: "invalid request" } };
  if (method === "initialize") {
    const asked = params && typeof params.protocolVersion === "string" ? params.protocolVersion : PROTOCOL_VERSION;
    const version = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : PROTOCOL_VERSION;
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: version,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "agent-stack-deploy", version: VERSION },
        instructions:
          "Tools for the agent-stack-deploy kit: list MCP server recipes, inspect one, smoke-test it with a real handshake, and get the config entry to add. Config files are never written by this server.",
      },
    };
  }
  if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
  if (method === "tools/list") return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  if (method === "tools/call") {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    return callTool(str(name), args).then(
      (result) => ({ jsonrpc: "2.0", id, result }),
      (err) => ({ jsonrpc: "2.0", id, result: bad(`internal error: ${err.message}`) }),
    );
  }
  return { jsonrpc: "2.0", id, error: { code: -32601, message: `method not found: ${method}` } };
}

export function runMcpServer({ input = process.stdin, output = process.stdout } = {}) {
  return new Promise((resolve) => {
    const rl = createInterface({ input, crlfDelay: Infinity });
    let pending = 0;
    let closed = false;
    const maybeDone = () => {
      if (closed && pending === 0) resolve(0);
    };
    const write = (obj) => {
      if (!obj) return;
      Promise.resolve(obj).then((res) => {
        pending--;
        if (res) output.write(JSON.stringify(res) + "\n");
        maybeDone();
      });
    };
    rl.on("line", (line) => {
      const text = line.trim();
      if (!text) return;
      let msg;
      try {
        msg = JSON.parse(text);
      } catch {
        output.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } }) + "\n");
        return;
      }
      const res = handleMessage(msg);
      if (res && typeof res.then === "function") {
        pending++;
        write(res);
      } else if (res) {
        output.write(JSON.stringify(res) + "\n");
      }
    });
    rl.on("close", () => {
      closed = true;
      maybeDone();
    });
  });
}
