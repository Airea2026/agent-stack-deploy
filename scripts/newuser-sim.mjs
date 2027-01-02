// New-user simulation — the release check that runs only the documented commands from an empty
// folder, through the package a buyer actually gets (npm + the unzipped Deploy Kit pack).
//
//   node scripts/newuser-sim.mjs [--kit=<unzipped kit root>] [--version=<x>] [--keep] [--json]
//
// Free path, in a fresh directory:
//   npx --yes agent-stack-deploy@<v> --version
//   npx --yes agent-stack-deploy@<v> doctor
//   npx --yes agent-stack-deploy@<v> add filesystem --client=claude --set dirs=.
//   npx --yes agent-stack-deploy@<v> verify filesystem --set dirs=.
//   npx --yes agent-stack-deploy@<v> doctor --live --report=diag.json
// Kit path (once --kit points at an unzipped pack), in a second fresh directory:
//   node kit/scripts/preflight.mjs --json
//   node kit/scripts/up.mjs --client=claude --only=memory,context7 --cwd=<dir> --yes
//   node deploy.mjs doctor --cwd <dir> --live --json
//
// The run uses its own empty npm cache (npm_config_cache=<temp>) so it is a genuine first run
// and your global cache is untouched. Inherited API keys are removed so the run cannot silently
// depend on them. Network required; exit code 1 if any step fails.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { VERSION } from "../src/version.mjs";

const opts = { kit: "", version: VERSION, keep: false, json: false, save: "" };
for (const a of process.argv.slice(2)) {
  if (a === "--help" || a === "-h") {
    console.log("usage: node scripts/newuser-sim.mjs [--kit=<unzipped kit root>] [--version=<x>] [--keep] [--json] [--save=<file>]");
    process.exit(0);
  } else if (a === "--keep") opts.keep = true;
  else if (a === "--json") opts.json = true;
  else if (a.startsWith("--kit=")) opts.kit = path.resolve(a.slice(6));
  else if (a.startsWith("--version=")) opts.version = a.slice(10);
  else if (a.startsWith("--save=")) opts.save = path.resolve(a.slice(7));
  else { console.error(`error: unknown option ${a} (try --help)`); process.exit(2); }
}
if (opts.kit && !existsSync(path.join(opts.kit, "kit", "scripts", "up.mjs"))) {
  console.error(`error: --kit=${opts.kit} is not an unzipped Deploy Kit pack (no kit/scripts/up.mjs)`);
  process.exit(2);
}

const STRIP_ENV = [
  /^BRAVE_API_KEY$/i, /^FIRECRAWL_API_KEY$/i, /^SLACK_/i, /^GITHUB_/i, /^DATABASE_URL$/i,
  /^POSTGRES_/i, /^AGENT_STACK_KIT$/i, /^PGPASSWORD$/i,
];
const baseEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !STRIP_ENV.some((re) => re.test(k))));
const tmpRoot = mkdtempSync(path.join(os.tmpdir(), "asb-newuser-"));
const cacheDir = path.join(tmpRoot, "npm-cache");
const projA = path.join(tmpRoot, "fresh-project");
const projB = path.join(tmpRoot, "fresh-project-kit");
mkdirSync(cacheDir, { recursive: true });
mkdirSync(projA, { recursive: true });
mkdirSync(projB, { recursive: true });
const env = { ...baseEnv, npm_config_cache: cacheDir, npm_config_fund: "false", npm_config_audit: "false", NO_COLOR: "1" };
const win = process.platform === "win32";
const npxCmd = win ? "npx.cmd" : "npx";

const steps = [];
function run(name, cmd, args, cwd, { shell = false } = {}) {
  const t0 = Date.now();
  const r = spawnSync(cmd, args, { cwd, env, encoding: "utf8", shell, windowsHide: true, timeout: 300000 });
  return { name, status: r.status, stdout: r.stdout || "", stderr: r.stderr || "", ms: Date.now() - t0, error: r.error ? r.error.message : "" };
}
const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const tail = (s, n = 400) => String(s || "").trim().slice(-n);

function step(name, cmd, args, cwd, check, extra = {}) {
  const r = run(name, cmd, args, cwd, extra);
  let detail = "";
  let ok = false;
  try {
    const res = check(r);
    ok = Boolean(res && res.ok);
    detail = (res && res.detail) || "";
  } catch (e) {
    detail = `check threw: ${e.message}`;
  }
  if (!ok) detail += ` | exit=${r.status} stderr=${tail(r.stderr, 200)} stdout=${tail(r.stdout, 200)}`;
  steps.push({ name, ok, ms: r.ms, detail });
  if (!ok) throw new Error(`${name} failed: ${detail}`);
}

try {
  const v = opts.version;
  const npxArgs = (rest) => ["--yes", `agent-stack-deploy@${v}`, ...rest];

  step("cli --version", npxCmd, npxArgs(["--version"]), projA, (r) => ({
    ok: r.status === 0 && (r.stdout + r.stderr).includes(v),
    detail: `reported ${v}`,
  }), { shell: win });

  step("cli doctor (empty folder)", npxCmd, npxArgs(["doctor"]), projA, (r) => ({
    ok: r.status === 0 && r.stdout.includes("No problems found."),
    detail: "0 configs, no problems found",
  }), { shell: win });

  step("cli add filesystem --client=claude --set dirs=.", npxCmd, npxArgs(["add", "filesystem", "--client=claude", "--set", "dirs=."]), projA, (r) => {
    const cfg = readJson(path.join(projA, ".mcp.json"));
    const s = cfg.mcpServers && cfg.mcpServers.filesystem;
    return {
      ok: r.status === 0 && Boolean(s) && s.command === "npx" && Array.isArray(s.args) && s.args.some((a) => a.startsWith("@modelcontextprotocol/server-filesystem@")),
      detail: s ? `wrote .mcp.json: ${s.command} ${s.args.join(" ").slice(0, 70)}` : "no .mcp.json entry",
    };
  }, { shell: win });

  step("cli verify filesystem --set dirs=.", npxCmd, npxArgs(["verify", "filesystem", "--set", "dirs=."]), projA, (r) => {
    const m = r.stdout.match(/OK\s+filesystem:\s+(\d+) tools.*?\(~([\d,]+) tokens\),\s*([\d.]+)s/);
    return { ok: r.status === 0 && Boolean(m), detail: m ? `${m[1]} tools, ~${m[2]} tokens/turn, ${m[3]}s` : "no OK line" };
  }, { shell: win });

  step("cli doctor --live --report=diag.json", npxCmd, npxArgs(["doctor", "--live", "--report=diag.json"]), projA, (r) => {
    const p = path.join(projA, "diag.json");
    if (!existsSync(p)) return { ok: false, detail: "diag.json not written" };
    const d = readJson(p);
    const s = d.summary || {};
    const fs = (d.liveResults || []).find((x) => x.server === "filesystem");
    const fsOk = Boolean(fs && fs.ok === true);
    return {
      ok: r.status === 0 && s.errors === 0 && Number(s.servers) >= 1 && fsOk,
      detail: `report: ${s.scanned || 0} config, ${s.servers || 0} server, ${s.errors || 0} errors${fsOk ? `, live filesystem ok (${fs.toolCount} tools, ${fs.ms}ms)` : ", live filesystem missing"}`,
    };
  }, { shell: win });

  if (opts.kit) {
    const kitRoot = opts.kit;
    step("kit preflight --json", process.execPath, ["kit/scripts/preflight.mjs", "--json"], kitRoot, (r) => {
      const j = JSON.parse(r.stdout);
      const recipes = Array.isArray(j.recipes) ? j.recipes : [];
      return { ok: r.status === 0 && recipes.length >= 5, detail: `${recipes.length} recipes listed, missing values explained` };
    });

    step("kit up.mjs --only=memory,context7 --yes", process.execPath, ["kit/scripts/up.mjs", "--client=claude", "--only=memory,context7", `--cwd=${projB}`, "--yes"], kitRoot, (r) => {
      if (r.status !== 0) return { ok: false, detail: `exit ${r.status}` };
      const cfg = readJson(path.join(projB, ".mcp.json"));
      const names = Object.keys(cfg.mcpServers || {}).sort();
      const okNames = names.length === 2 && names.includes("memory") && names.includes("context7");
      return { ok: okNames, detail: `wrote .mcp.json servers: ${names.join(", ")}` };
    });

    step("kit doctor --live --json (after up.mjs)", process.execPath, ["deploy.mjs", "doctor", "--cwd", projB, "--live", "--json"], kitRoot, (r) => {
      const j = JSON.parse(r.stdout);
      const s = j.summary || {};
      return { ok: r.status === 0 && s.errors === 0 && Number(s.servers) === 2, detail: `doctor: ${s.servers || 0} servers, ${s.errors || 0} errors` };
    });
  }
} catch (e) {
  // step() already recorded the failure that stopped the run
}

const passed = steps.filter((s) => s.ok).length;
const total = steps.length;
const failed = steps.find((s) => !s.ok);
const seconds = Number((steps.reduce((a, s) => a + s.ms, 0) / 1000).toFixed(1));
const report = {
  tool: "newuser-sim",
  cliVersion: opts.version,
  kitTested: Boolean(opts.kit),
  runtime: `Node ${process.version} · ${os.platform()} ${os.release()}`,
  generatedAt: new Date().toISOString(),
  seconds,
  passed,
  total,
  ok: !failed && total > 0,
  steps,
};

if (!opts.keep) { try { rmSync(tmpRoot, { recursive: true, force: true }); } catch { /* ignore */ } }
else report.tempDir = tmpRoot;

if (opts.json) console.log(JSON.stringify(report, null, 2));
else {
  for (const s of steps) console.log(`${s.ok ? "PASS" : "FAIL"}  ${s.name} (${(s.ms / 1000).toFixed(1)}s)${s.detail ? ` — ${s.detail}` : ""}`);
  console.log(`\nnew-user simulation: ${passed}/${total} steps passed in ${seconds}s${report.kitTested ? "" : " (free CLI only — pass --kit=<unzipped kit root> to include the kit path)"}`);
  if (failed) console.error(`first failure: ${failed.name}: ${failed.detail}`);
  if (opts.keep) console.log(`kept: ${tmpRoot}`);
}
if (opts.save) {
  writeFileSync(opts.save, JSON.stringify(report, null, 2) + "\n");
  if (opts.json) console.error(`report written: ${opts.save}`);
}
process.exit(report.ok ? 0 : 1);
