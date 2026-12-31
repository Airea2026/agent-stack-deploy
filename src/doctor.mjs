import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { CLIENTS, clientTarget, rootKey } from "./configs.mjs";
import { isPinned, kitDir, loadRecipes, packageName, packageSpec } from "./recipes.mjs";
import { verifyServer } from "./mcp-client.mjs";
import { VERSION } from "./version.mjs";

// Free diagnosis: read the local client config files and report what is wrong with the MCP
// setup. Read-only and offline unless --live is passed; nothing is uploaded and no secret value
// is ever printed. Findings carry a `fixable` flag: the Deploy Kit's fix script repairs the
// mechanical ones (wrong root key, duplicates, unpinned package), the rest need a human.
export function which(bin) {
  const r = spawnSync(bin, ["--version"], { stdio: "ignore", shell: process.platform === "win32" });
  return r.status === 0;
}

const otherKey = (shape) => (rootKey(shape) === "servers" ? "mcpServers" : "servers");
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);

export async function diagnose(opts = {}) {
  const cwd = opts.cwd ? path.resolve(String(opts.cwd)) : process.cwd();
  const live = !!opts.live;
  const timeoutMs = Number.isFinite(opts.timeoutMs) ? opts.timeoutMs : 60000;
  const names = opts.client ? [String(opts.client)] : Object.keys(CLIENTS);
  for (const c of names) if (!CLIENTS[c]) throw new Error(`unknown client "${c}" (use one of: ${Object.keys(CLIENTS).join(", ")})`);
  const recipes = opts.recipes || loadRecipes();
  const byPkg = new Map();
  for (const r of recipes) {
    const spec = packageSpec(r);
    if (spec) byPkg.set(packageName(spec), r);
  }

  const issues = [];
  const add = (i) => issues.push({ fixable: false, ...i });
  const clients = [];
  const targets = [];

  if (Number(process.versions.node.split(".")[0]) < 18) add({ code: "E_NODE", severity: "error", message: `Node ${process.versions.node} is older than 18` });
  if (!which("npx")) add({ code: "W_NPX", severity: "warn", message: "npx not found on PATH — add/verify need it to fetch servers" });

  for (const c of names) {
    const target = clientTarget(c, cwd);
    const info = { client: c, file: target.file, exists: existsSync(target.file), shapeOk: null, servers: [] };
    clients.push(info);
    if (!info.exists) continue;
    let data;
    try {
      data = JSON.parse(readFileSync(target.file, "utf8"));
    } catch (e) {
      add({ code: "E_JSON", severity: "error", client: c, file: target.file, message: `not valid JSON (${e.message}); nothing was changed`, fixable: false });
      continue;
    }
    if (!isObj(data)) {
      add({ code: "E_ROOT", severity: "error", client: c, file: target.file, message: "config root must be a JSON object", fixable: false });
      continue;
    }
    const key = rootKey(target.shape);
    const other = otherKey(target.shape);
    let map = data[key];
    if (!isObj(map) && isObj(data[other]) && Object.keys(data[other]).length) {
      add({ code: "W_SHAPE", severity: "warn", client: c, file: target.file, message: `servers are under "${other}" but ${c} reads "${key}" — the client ignores them`, fixable: true });
      map = data[other];
    } else if (map !== undefined && !isObj(map)) {
      add({ code: "E_SHAPE", severity: "error", client: c, file: target.file, message: `"${key}" must be an object of servers`, fixable: false });
      map = null;
    }
    info.shapeOk = !issues.some((i) => i.client === c && i.code === "W_SHAPE");
    if (!isObj(map)) continue;
    const seen = new Map();
    for (const id of Object.keys(map)) {
      info.servers.push(id);
      const entry = map[id];
      if (!isObj(entry)) {
        add({ code: "E_ENTRY", severity: "error", client: c, server: id, message: "entry is not an object", fixable: false });
        continue;
      }
      if (typeof entry.command !== "string" || !entry.command || !Array.isArray(entry.args)) {
        add({ code: "E_ENTRY", severity: "error", client: c, server: id, message: "entry needs a command string and an args array", fixable: false });
        continue;
      }
      targets.push({ client: c, id, entry });
      const spec = entry.args.find((a) => typeof a === "string" && !a.startsWith("-") && a.includes("@")) || null;
      const recipe = spec ? byPkg.get(packageName(spec)) : null;
      if (spec && !isPinned(spec)) {
        add({
          code: "W_UNPINNED",
          severity: "warn",
          client: c,
          server: id,
          recipe: recipe ? recipe.id : null,
          message: `package "${spec}" is not pinned to a version`,
          fixable: !!(recipe && recipe.id === id),
        });
      }
      if (recipe) {
        const env = isObj(entry.env) ? entry.env : {};
        for (const inp of recipe.inputs || []) {
          if (inp.required && inp.target === "env" && !(inp.name in env)) {
            add({ code: "E_ENV", severity: "error", client: c, server: id, recipe: recipe.id, message: `missing required env ${inp.name} — the server exits before it can answer`, fixable: false });
          }
        }
      }
      const sig = JSON.stringify([entry.command, entry.args, isObj(entry.env) ? entry.env : {}]);
      if (seen.has(sig)) {
        add({ code: "W_DUPLICATE", severity: "warn", client: c, server: id, duplicateOf: seen.get(sig), message: `same command, args and env as "${seen.get(sig)}" — duplicate entry`, fixable: true });
      } else seen.set(sig, id);
    }
  }

  const liveResults = [];
  if (live && targets.length) {
    const queue = targets.slice();
    const worker = async () => {
      while (queue.length) {
        const t = queue.shift();
        const r = await verifyServer({ command: t.entry.command, args: t.entry.args, env: isObj(t.entry.env) ? t.entry.env : {} }, { cwd, timeoutMs });
        liveResults.push({
          client: t.client,
          server: t.id,
          ok: !!r.ok,
          ms: r.ms,
          toolCount: r.ok ? r.toolCount : null,
          schemaChars: r.ok ? r.schemaChars : null,
          tokensApprox: r.ok ? r.tokensApprox : null,
          error: r.ok ? null : r.error,
        });
        if (!r.ok) add({ code: "E_HANDSHAKE", severity: "error", client: t.client, server: t.id, message: `handshake failed: ${r.error}`, fixable: false });
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));
  }

  const errors = issues.filter((i) => i.severity === "error").length;
  return {
    tool: "agent-stack-deploy",
    version: VERSION,
    generatedAt: new Date().toISOString(),
    cwd,
    live,
    kit: kitDir(),
    clients,
    issues,
    liveResults,
    summary: {
      errors,
      warnings: issues.length - errors,
      fixable: issues.filter((i) => i.fixable).length,
      total: issues.length,
      scanned: clients.filter((c) => c.exists).length,
      servers: clients.reduce((n, c) => n + c.servers.length, 0),
    },
  };
}
