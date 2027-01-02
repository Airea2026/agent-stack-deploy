import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { verifyServer } from "../src/mcp-client.mjs";
import { afterValueLine, kitLine, KIT_OFFER, trackedUrl, STORE_OPEN, UPDATES_URL, SUPPORT_URL, KIT_URL, SITE, UTM, unknownRecipeMessage } from "../src/links.mjs";
import { PRO_RECIPE_IDS, FREE_RECIPE_IDS } from "../src/recipes.mjs";

const dir = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(dir, "..", "deploy.mjs");

test("links: every CLI-printed URL carries the neutral UTM triple and a surface-specific utm_content", () => {
  assert.equal(UTM.source, "npm");
  assert.equal(UTM.medium, "referral");
  assert.equal(UTM.campaign, "agent-stack-brief");
  const line = afterValueLine("verify");
  // While the store is closed the line carries the status page, never a store URL.
  const targets = STORE_OPEN ? [SUPPORT_URL, KIT_URL, SITE] : [UPDATES_URL, SITE];
  if (!STORE_OPEN) assert.ok(!/(pocketsflow\.com|age\.aieras\.cc|aieras\.cc)/.test(line), "closed store: no store link in the value line");
  for (const base of targets) {
    const url = trackedUrl(base, "cli-verify");
    assert.ok(line.includes(url), `missing ${url}`);
    const u = new URL(url);
    assert.equal(u.searchParams.get("utm_source"), "npm");
    assert.equal(u.searchParams.get("utm_medium"), "referral");
    assert.equal(u.searchParams.get("utm_campaign"), "agent-stack-brief");
    assert.equal(u.searchParams.get("utm_content"), "cli-verify");
  }
  assert.ok(afterValueLine("add").includes("utm_content=cli-add"));
  assert.ok(!afterValueLine("verify").includes("cli-add"));
});

test("links: the value line is printed after a successful add, and never after a failure", () => {
  const tmp = path.join(dir, "fixtures", ".tmp-links-test");
  const ok = spawnSync(process.execPath, [cli, "add", "filesystem", "--client=claude", `--cwd=${tmp}`, "--set", "dirs=./data"], { encoding: "utf8" });
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /If this saved you time:/);
  assert.match(ok.stdout, /utm_content=cli-add/);
  assert.match(ok.stdout, /utm_source=npm/);
  spawnSync(process.execPath, ["-e", `require('fs').rmSync(${JSON.stringify(tmp)},{recursive:true,force:true})`]);

  const bad = spawnSync(process.execPath, [cli, "add", "definitely-not-a-recipe"], { encoding: "utf8" });
  assert.notEqual(bad.status, 0);
  assert.ok(!bad.stdout.includes("If this saved you time:"));
});

test("mcp: `deploy.mjs mcp` passes the same real handshake as a stdio MCP server", async () => {
  const r = await verifyServer({ command: process.execPath, args: [cli, "mcp"], env: {} }, { timeoutMs: 15000 });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.toolCount, 4);
  assert.deepEqual(r.tools, ["list_servers", "get_server", "verify_server", "plan_add_server"]);
  assert.equal(r.serverInfo.name, "agent-stack-deploy");
});

function rpcClient(env = {}) {
  const child = spawn(process.execPath, [cli, "mcp"], { stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, ...env } });
  let buf = "";
  const waiters = new Map();
  child.stdout.on("data", (d) => {
    buf += d.toString("utf8");
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      const w = waiters.get(msg.id);
      if (w) {
        waiters.delete(msg.id);
        w(msg);
      }
    }
  });
  const send = (obj) =>
    new Promise((resolve) => {
      waiters.set(obj.id, resolve);
      child.stdin.write(JSON.stringify(obj) + "\n");
    });
  return { child, send };
}

test("mcp: tools/call returns the recipe catalogue, a non-writing add plan, and an honest error for unknown tools", async () => {
  const { child, send } = rpcClient({ AGENT_STACK_KIT: path.join(dir, "fixtures", "kit") });
  try {
    const init = await send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } } });
    assert.equal(init.result.serverInfo.name, "agent-stack-deploy");
    assert.ok(init.result.capabilities.tools);

    const list = await send({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "list_servers", arguments: { tier: "free" } } });
    const free = JSON.parse(list.result.content[0].text);
    assert.ok(free.length >= 6);
    assert.ok(free.every((r) => r.tier === "free"));
    assert.ok(free.some((r) => r.id === "filesystem"));

    const tmp = path.join(dir, "fixtures", ".tmp-mcp-plan");
    const plan = await send({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "plan_add_server", arguments: { id: "filesystem", client: "claude", cwd: tmp, set: { dirs: "./data" } } },
    });
    const p = JSON.parse(plan.result.content[0].text);
    assert.equal(p.written, false);
    assert.equal(p.file, path.join(tmp, ".mcp.json"));
    assert.equal(p.merge.mcpServers.filesystem.args.at(-1), "./data");
    assert.equal(existsSync(path.join(tmp, ".mcp.json")), false, "plan_add_server must never write config files");

    const missing = await send({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "verify_server", arguments: { id: "demo-pro" } } });
    assert.equal(missing.result.isError, true);
    assert.match(missing.result.content[0].text, /missing required input/);

    const kitList = await send({ jsonrpc: "2.0", id: 40, method: "tools/call", params: { name: "list_servers", arguments: {} } });
    const all = JSON.parse(kitList.result.content[0].text);
    assert.ok(all.some((r) => r.id === "demo-pro" && r.tier === "pro"), "kit recipe must appear when AGENT_STACK_KIT is set");

    const nope = await send({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "nope", arguments: {} } });
    assert.equal(nope.result.isError, true);

    const unknown = await send({ jsonrpc: "2.0", id: 6, method: "does/not/exist" });
    assert.equal(unknown.error.code, -32601);
  } finally {
    child.stdin.end();
    child.kill();
  }
});

test("links: the kit offer names SOLUTIONS.md and the three one-click scripts, in the CLI output and help", () => {
  for (const part of [`${PRO_RECIPE_IDS.length} integration recipes`, "SOLUTIONS.md", "preflight", "fix", "up"]) {
    assert.ok(KIT_OFFER.includes(part), `KIT_OFFER must mention ${part}`);
  }
  const offerLine = kitLine("cli-list");
  assert.ok(offerLine.includes(KIT_OFFER));
  if (STORE_OPEN) {
    assert.ok(offerLine.includes(KIT_URL));
    assert.ok(afterValueLine("add").includes(KIT_OFFER), "the value line carries the same offer");
  } else {
    assert.ok(offerLine.includes(UPDATES_URL) && !offerLine.includes("pocketsflow") && !offerLine.includes("age.aieras.cc"), "closed store: the offer points at the status page");
    assert.match(afterValueLine("add"), /paused/, "closed store: the value line says so");
    assert.ok(!/\$9|from \$1/.test(afterValueLine("add")), "closed store: no price is quoted");
  }
  const help = spawnSync(process.execPath, [cli, "--help"], { encoding: "utf8" });
  assert.match(help.stdout, /SOLUTIONS.md/);
  assert.match(help.stdout, /preflight.mjs/);
  assert.match(help.stdout, /three one-click/);
});

test("free/pro boundary lists match the recipe files and the unknown-recipe message names where a recipe lives", () => {
  const bundled = spawnSync(process.execPath, [cli, "list", "--json"], { encoding: "utf8" });
  const ids = JSON.parse(bundled.stdout).map((r) => r.id);
  assert.deepEqual([...ids].sort(), [...FREE_RECIPE_IDS].sort(), "FREE_RECIPE_IDS must mirror the recipes shipped in the package");
  assert.equal(new Set([...FREE_RECIPE_IDS, ...PRO_RECIPE_IDS]).size, FREE_RECIPE_IDS.length + PRO_RECIPE_IDS.length, "free and pro ids must not overlap");
  for (const id of PRO_RECIPE_IDS) {
    const msg = unknownRecipeMessage(id);
    assert.match(msg, /Deploy Kit/, `${id} must point at the Deploy Kit`);
    assert.ok(msg.includes(STORE_OPEN ? KIT_URL : UPDATES_URL), `${id} message must carry the tracked status URL`);
    const r = spawnSync(process.execPath, [cli, "add", id, "--client=print"], { encoding: "utf8" });
    assert.notEqual(r.status, 0, `add ${id} must fail in the free package`);
    assert.match(r.stderr + r.stdout, /Deploy Kit/);
  }
  assert.match(unknownRecipeMessage("github"), /api\.githubcopilot\.com\/mcp/);
  assert.match(unknownRecipeMessage("nope-xyz"), /unknown recipe "nope-xyz"/);
  const list = spawnSync(process.execPath, [cli, "list"], { encoding: "utf8" });
  assert.match(list.stdout, /In the Deploy Kit \(not in the free starter\):/);
  for (const id of PRO_RECIPE_IDS) assert.ok(list.stdout.includes(id), `list should name pro recipe ${id}`);
});
