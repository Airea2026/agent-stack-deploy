#!/usr/bin/env node
// time-onboarding.mjs — reproducible onboarding timer (no dependencies, not shipped logic).
//
// Answers one question with wall-clock numbers instead of adjectives: how long does it take to
// wire the same MCP servers into a Claude Code project config (a) by hand, (b) with the free CLI
// (`add` + `verify`), (c) with the Deploy Kit's one-command `up.mjs`?
//
// What is timed (and what is not):
//   * manual path: `npm view <pkg> version` -> write the entry into .mcp.json by hand -> a real
//     initialize/tools/list handshake (the scripted stand-in for restarting the client).
//   * CLI path:    `agent-stack-deploy add <id> --client=claude` + `verify <id>` per server.
//   * kit path:    `node kit/scripts/up.mjs --client=claude --only=<ids>` once.
//   NOT timed: reading docs, choosing flags, finding a token, or debugging a typo. The operator
//   here already knows the exact package and flags, so the manual column is a lower bound.
//
// Cache protocol: every mode gets its own empty npm cache directory (npm_config_cache=<temp>), so
// run 1 is genuinely cold without touching your global cache; runs 2..N reuse it and are warm.
//
// Usage:
//   node scripts/time-onboarding.mjs [--repeats=3] [--kit=<unzipped kit root>] [--json]
//                                    [--save=<file>] [--modes=manual-starter,cli-starter,...]
//   (Windows: prefix with the path to node if needed; run from anywhere.)
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
const deployMjs = path.join(repoRoot, "deploy.mjs");
const { verifyServer } = await import(pathToFileURL(path.join(repoRoot, "src", "mcp-client.mjs")).href);

const isWin = process.platform === "win32";
const npmCmd = isWin ? "npm.cmd" : "npm";

function parseArgs(argv) {
  const out = { repeats: 3, kit: null, json: false, save: null, modes: null };
  for (const a of argv) {
    if (a === "--json") out.json = true;
    else if (a.startsWith("--repeats=")) out.repeats = Math.max(1, Number(a.slice(10)) || 3);
    else if (a.startsWith("--kit=")) out.kit = path.resolve(a.slice(6));
    else if (a.startsWith("--save=")) out.save = path.resolve(a.slice(7));
    else if (a.startsWith("--modes=")) out.modes = a.slice(8).split(",").map((s) => s.trim()).filter(Boolean);
  }
  return out;
}

const opts = parseArgs(process.argv.slice(2));
if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(`Usage: node scripts/time-onboarding.mjs [--repeats=3] [--kit=<unzipped kit root>] [--json] [--save=<file>] [--modes=<a,b>]
Modes: manual-starter, cli-starter, kit-starter, manual-pro, kit-pro (kit-* need --kit).
Times: npm view -> hand-written .mcp.json -> handshake | add + verify | kit up.mjs one command.
Each mode gets its own empty npm cache (run 1 cold, runs 2..N warm). Needs network; never touches your global npm cache.`);
  process.exit(0);
}
if (opts.kit && !existsSync(path.join(opts.kit, "kit", "scripts", "up.mjs"))) {
  console.error(`--kit=${opts.kit} does not look like an unzipped Deploy Kit (kit/scripts/up.mjs missing)`);
  process.exit(2);
}

// The servers that need no secret: three of the six free starter recipes.
const STARTER = [
  { id: "filesystem", pkg: "@modelcontextprotocol/server-filesystem", extra: () => ["."] },
  { id: "memory", pkg: "@modelcontextprotocol/server-memory", extra: () => [] },
  { id: "context7", pkg: "@upstash/context7-mcp", extra: () => [] },
];
// Two of the five paid integration recipes; both answer the handshake with placeholder keys
// (tools/list comes back before any API call), so the timing needs no real credentials.
const PRO = [
  {
    id: "brave-search",
    pkg: "@brave/brave-search-mcp-server",
    extra: () => ["--transport", "stdio"],
    env: { BRAVE_API_KEY: "timing-placeholder-not-a-real-key" },
  },
  {
    id: "firecrawl",
    pkg: "firecrawl-mcp",
    extra: () => [],
    env: { FIRECRAWL_API_KEY: "fc-timing-placeholder-not-a-real-key" },
  },
];
// Two integrations that cannot pass without real credentials: used only to time and check the
// failure path (rollback, exit code).
const FAIL = [
  {
    id: "postgres",
    env: { connectionString: "postgresql://nobody:nobody@127.0.0.1:59999/nodb" },
  },
  { id: "slack", env: { SLACK_MCP_XOXP_TOKEN: "xoxp-timing-placeholder" } },
];

const now = () => performance.now();
const sec = (ms) => Math.round(ms) / 1000;

function run(cmd, args, cwd, timeout = 120000) {
  return spawnSync(cmd, args, {
    cwd,
    encoding: "utf8",
    timeout,
    shell: isWin && /\.cmd$/i.test(cmd),
    windowsHide: true,
  });
}

function npmView(pkg, cwd) {
  const r = run(npmCmd, ["view", pkg, "version"], cwd, 120000);
  if (r.status !== 0) throw new Error(`npm view ${pkg} failed: ${(r.stderr || r.stdout || "").trim().split("\n").slice(-2).join(" | ")}`);
  const lines = String(r.stdout).trim().split(/\r?\n/).filter(Boolean);
  return lines[lines.length - 1].trim();
}

function manualEntry(server, version, dir) {
  const entry = { command: "npx", args: ["-y", `${server.pkg}@${version}`, ...server.extra(dir)] };
  if (server.env) entry.env = { ...server.env };
  return entry;
}

// --- modes: each returns { ok, detail } and is timed from the outside ------------------------

async function manualMode(servers) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "asb-time-"));
  const detail = {};
  try {
    const file = path.join(dir, ".mcp.json");
    let ok = true;
    for (const s of servers) {
      const t0 = now();
      const version = npmView(s.pkg, dir);
      const t1 = now();
      const data = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
      data.mcpServers = data.mcpServers || {};
      const entry = manualEntry(s, version, dir);
      data.mcpServers[s.id] = entry;
      writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
      const t2 = now();
      const v = await verifyServer({ command: entry.command, args: entry.args, env: entry.env }, { cwd: dir, timeoutMs: 120000 });
      const t3 = now();
      detail[s.id] = { version, lookupMs: Math.round(t1 - t0), writeMs: Math.round(t2 - t1), verifyMs: Math.round(t3 - t2), ok: v.ok, error: v.error || null };
      if (!v.ok) ok = false;
    }
    return { ok, detail };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function cliMode(servers) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "asb-time-"));
  const detail = {};
  try {
    let ok = true;
    for (const s of servers) {
      const t0 = now();
      const a = run(process.execPath, [deployMjs, "add", s.id, "--client=claude"], dir);
      const t1 = now();
      const v = run(process.execPath, [deployMjs, "verify", s.id], dir, 120000);
      const t2 = now();
      const passed = a.status === 0 && v.status === 0;
      detail[s.id] = { addMs: Math.round(t1 - t0), verifyMs: Math.round(t2 - t1), ok: passed, error: passed ? null : ((v.stderr || a.stderr || "").trim().split("\n").slice(-2).join(" | ") || `exit ${a.status}/${v.status}`) };
      if (!passed) ok = false;
    }
    const written = existsSync(path.join(dir, ".mcp.json")) ? Object.keys(JSON.parse(readFileSync(path.join(dir, ".mcp.json"), "utf8")).mcpServers || {}).sort() : [];
    return { ok, written, detail };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function kitMode(servers) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "asb-time-"));
  try {
    const up = path.join(opts.kit, "kit", "scripts", "up.mjs");
    const args = [up, "--client=claude", `--only=${servers.map((s) => s.id).join(",")}`];
    for (const s of servers) {
      for (const [k, v] of Object.entries(s.env || {})) args.push("--set", `${k}=${v}`);
    }
    const r = run(process.execPath, args, dir, 240000);
    const out = `${r.stdout || ""}\n${r.stderr || ""}`;
    const okLines = (out.match(/^OK\s+/gm) || []).length;
    const failLines = (out.match(/^FAIL\s+/gm) || []).length;
    const file = path.join(dir, ".mcp.json");
    const written = existsSync(file) ? Object.keys(JSON.parse(readFileSync(file, "utf8")).mcpServers || {}).sort() : [];
    return {
      ok: r.status === 0 && okLines === servers.length && failLines === 0,
      exit: r.status,
      okLines,
      failLines,
      written,
      detail: { tail: out.trim().split(/\r?\n/).slice(-6) },
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Failure path for the paid pack: two integrations that cannot answer without real credentials.
// Expected: exit 1, both rolled back, no config file left behind. Timed so the cost of finding
// out is on record too.
async function kitFailCheck() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "asb-time-"));
  try {
    const up = path.join(opts.kit, "kit", "scripts", "up.mjs");
    const args = [up, "--client=claude", `--only=${FAIL.map((s) => s.id).join(",")}`];
    for (const s of FAIL) for (const [k, v] of Object.entries(s.env)) args.push("--set", `${k}=${v}`);
    const t0 = now();
    const r = run(process.execPath, args, dir, 240000);
    const ms = Math.round(now() - t0);
    const file = path.join(dir, ".mcp.json");
    const out = `${r.stdout || ""}\n${r.stderr || ""}`;
    return {
      ok: r.status === 1 && !existsSync(file) && /rolled back 2 server\(s\)/.test(out),
      exit: r.status,
      configLeftBehind: existsSync(file),
      ms,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// --- runner ----------------------------------------------------------------------------------

const allModes = [
  { name: "manual-starter", label: "By hand — 3 starter servers (npm view, write .mcp.json, handshake)", servers: STARTER, fn: () => manualMode(STARTER) },
  { name: "cli-starter", label: "Free CLI — add + verify × 3 starter servers", servers: STARTER, fn: () => cliMode(STARTER) },
  { name: "kit-starter", label: "Deploy Kit — up.mjs --only=3 starter servers (one command)", servers: STARTER, kit: true, fn: () => kitMode(STARTER) },
  { name: "manual-pro", label: "By hand — brave-search + firecrawl with placeholder keys", servers: PRO, fn: () => manualMode(PRO) },
  { name: "kit-pro", label: "Deploy Kit — up.mjs --only=brave-search,firecrawl (one command)", servers: PRO, kit: true, fn: () => kitMode(PRO) },
];
const wanted = opts.modes ? allModes.filter((m) => opts.modes.includes(m.name)) : allModes;
if (opts.modes) {
  const unknown = opts.modes.filter((n) => !allModes.some((m) => m.name === n));
  if (unknown.length) {
    console.error(`unknown mode(s): ${unknown.join(", ")} — known: ${allModes.map((m) => m.name).join(", ")}`);
    process.exit(2);
  }
}
const kitAsked = wanted.filter((m) => m.kit && !opts.kit);
if (kitAsked.length) {
  console.error(`${kitAsked.map((m) => m.name).join(", ")} need --kit=<unzipped kit root>`);
  process.exit(2);
}
const modes = wanted.filter((m) => !m.kit || opts.kit);

const results = {};
const cacheDirs = {};
for (const m of modes) {
  results[m.name] = { label: m.label, samples: [], cold: null, warm: [], detail: null, ok: true, errors: [] };
  cacheDirs[m.name] = mkdtempSync(path.join(os.tmpdir(), "asb-npmcache-"));
}

try {
for (let r = 1; r <= opts.repeats; r++) {
  for (const m of modes) {
    const res = results[m.name];
    const prevCache = process.env.npm_config_cache;
    process.env.npm_config_cache = cacheDirs[m.name];
    const t0 = now();
    let outcome;
    try {
      outcome = await m.fn();
    } catch (err) {
      outcome = { ok: false, error: err.message };
    }
    const total = sec(now() - t0);
    if (prevCache === undefined) delete process.env.npm_config_cache;
    else process.env.npm_config_cache = prevCache;
    res.samples.push(total);
    if (r === 1) res.cold = total;
    else res.warm.push(total);
    if (!outcome.ok) {
      res.ok = false;
      res.errors.push({ run: r, error: outcome.error || null, exit: outcome.exit ?? null, detail: outcome.detail || null });
    }
    res.detail = outcome.detail || res.detail;
    if (!opts.json) process.stderr.write(`run ${r}/${opts.repeats} ${m.name}: ${total}s${outcome.ok ? "" : " (FAILED)"}\n`);
  }
}
} finally {
  for (const d of Object.values(cacheDirs)) rmSync(d, { recursive: true, force: true });
}

let failCheck = null;
if (opts.kit && (!opts.modes || opts.modes.includes("kit-pro"))) failCheck = await kitFailCheck();

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round(((s[mid - 1] + s[mid]) / 2) * 1000) / 1000;
};

const summary = {
  measuredAt: new Date().toISOString().slice(0, 10),
  runtime: { node: process.version, platform: `${process.platform} ${os.release()}`, cpu: os.cpus()[0]?.model || "unknown", cpus: os.cpus().length },
  repeats: opts.repeats,
  cacheProtocol: "one empty npm_config_cache temp dir per mode: run 1 cold, runs 2..N warm (global npm cache untouched)",
  kit: opts.kit ? path.basename(opts.kit) : null,
  modes: {},
  checks: failCheck,
};
for (const [name, r] of Object.entries(results)) {
  const warmMedian = median(r.warm);
  summary.modes[name] = {
    label: r.label,
    samples: r.samples,
    cold: r.cold,
    warmMedian,
    median: median(r.samples),
    ok: r.ok,
    ...(r.errors.length ? { errors: r.errors } : {}),
  };
}

if (opts.save) {
  mkdirSync(path.dirname(opts.save), { recursive: true });
  writeFileSync(opts.save, JSON.stringify(summary, null, 2) + "\n");
}
if (opts.json) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  console.log(`Onboarding time — ${summary.runtime.platform}, Node ${summary.runtime.node}, ${opts.repeats} runs, cold run 1 / warm runs 2..N\n`);
  for (const [name, m] of Object.entries(summary.modes)) {
    console.log(`${name.padEnd(15)} cold ${String(m.cold).padStart(6)}s  warm median ${String(m.warmMedian ?? "-").padStart(6)}s  all ${m.samples.join(", ")}  ${m.ok ? "ok" : "FAILED"}`);
  }
  if (failCheck) console.log(`\nfailure path (postgres + slack, unreachable/bad credentials): ${failCheck.ms} ms, exit ${failCheck.exit}, config left behind: ${failCheck.configLeftBehind} -> ${failCheck.ok ? "rolled back" : "UNEXPECTED"}`);
  console.log("\nNot timed: reading docs, choosing flags, finding a token, debugging a failed entry. The manual column assumes the operator already knows the exact package and flags — a lower bound.");
}
const bad = Object.values(summary.modes).some((m) => !m.ok) || (failCheck && !failCheck.ok);
process.exit(bad ? 1 : 0);
