import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { verifyServer } from "../src/mcp-client.mjs";

const dir = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.join(dir, "fixtures", "mcp-echo-server.mjs");
const slow = path.join(dir, "fixtures", "mcp-slow-server.mjs");

test("verifyServer completes initialize and tools/list against a stdio server", async () => {
  const r = await verifyServer({ command: process.execPath, args: [fixture], env: {} }, { timeoutMs: 15000 });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.toolCount, 2);
  assert.deepEqual(r.tools, ["echo", "ping"]);
  assert.ok(r.schemaChars > 20);
  assert.equal(r.tokensApprox, Math.round(r.schemaChars / 4));
  assert.equal(r.serverInfo.name, "fixture");
});

test("verifyServer reports a failed spawn honestly", async () => {
  const r = await verifyServer({ command: "definitely-not-a-real-binary-xyz", args: [], env: {} }, { timeoutMs: 5000 });
  assert.equal(r.ok, false);
  assert.ok(r.error);
});

test("verifyServer times out instead of hanging forever", async () => {
  const r = await verifyServer({ command: process.execPath, args: [slow], env: {} }, { timeoutMs: 400 });
  assert.equal(r.ok, false);
  assert.match(r.error, /timed out/);
});

test("CLI list and add/remove work end-to-end in a temp directory", () => {
  const cli = path.join(dir, "..", "deploy.mjs");
  const list = spawnSync(process.execPath, [cli, "list", "--tier=free", "--json"], { encoding: "utf8" });
  assert.equal(list.status, 0, list.stderr);
  const free = JSON.parse(list.stdout);
  assert.ok(free.length >= 4);
  assert.ok(free.every((r) => r.tier === "free"));

  const tmp = path.join(dir, "fixtures", ".tmp-cli-test");
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
  const add = run("add", "filesystem", "--client=claude", `--cwd=${tmp}`, "--set", "dirs=./data");
  assert.equal(add.status, 0, add.stderr);
  const written = JSON.parse(spawnSync(process.execPath, ["-e", `console.log(require('fs').readFileSync(${JSON.stringify(path.join(tmp, ".mcp.json"))},'utf8'))`], { encoding: "utf8" }).stdout);
  assert.deepEqual(written.mcpServers.filesystem.args.slice(-1), ["./data"]);
  const rm = run("remove", "filesystem", "--client=claude", `--cwd=${tmp}`);
  assert.equal(rm.status, 0, rm.stderr);
  const after = JSON.parse(spawnSync(process.execPath, ["-e", `console.log(require('fs').readFileSync(${JSON.stringify(path.join(tmp, ".mcp.json"))},'utf8'))`], { encoding: "utf8" }).stdout);
  assert.ok(!after.mcpServers.filesystem);
  spawnSync(process.execPath, ["-e", `require('fs').rmSync(${JSON.stringify(tmp)},{recursive:true,force:true})`]);
});
