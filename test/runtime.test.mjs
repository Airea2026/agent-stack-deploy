// Runtime declarations: the `node` field on every recipe mirrors the upstream package's
// `engines.node`, and the CLI warns (on stderr only) when the running Node is below it.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadRecipes, nodeSatisfies } from "../src/recipes.mjs";
import { restoreServer } from "../src/configs.mjs";
import { verifyServer } from "../src/mcp-client.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bin = path.join(root, "deploy.mjs");

test("nodeSatisfies understands the >=X[.Y[.Z]] form npm uses and treats anything else as no requirement", () => {
  assert.equal(nodeSatisfies(">=24", "22.23.4"), false);
  assert.equal(nodeSatisfies(">=24", "24.0.0"), true);
  assert.equal(nodeSatisfies(">=22.5.0", "22.5.0"), true);
  assert.equal(nodeSatisfies(">=22.5.0", "22.4.9"), false);
  assert.equal(nodeSatisfies(">=22.18.0", "22.23.4"), true);
  assert.equal(nodeSatisfies(">=20", "22.1.0"), true);
  assert.equal(nodeSatisfies(undefined, "18.0.0"), true);
  assert.equal(nodeSatisfies("^24", "18.0.0"), true, "unknown range form never blocks");
});

test("every free recipe mirrors the upstream engines.node it was measured against", () => {
  const byId = Object.fromEntries(loadRecipes().map((r) => [r.id, r]));
  const expected = {
    filesystem: ">=24",
    memory: ">=24",
    "sequential-thinking": ">=24",
    everything: ">=24",
    playwright: ">=20",
    context7: ">=20.18.1",
  };
  for (const [id, range] of Object.entries(expected)) {
    assert.equal(byId[id].node, range, `${id}: node requirement drifted from the npm engines field`);
  }
});

test("add warns on stderr when Node is below the recipe's declared engines, stdout stays clean JSON", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "asd-runtime-"));
  const r = spawnSync(process.execPath, [bin, "add", "filesystem", "--client=print", "--set", "dirs=."], { cwd: dir, encoding: "utf8", timeout: 30000 });
  assert.equal(r.status, 0);
  const parsed = JSON.parse(r.stdout);
  assert.ok(parsed.mcpServers.filesystem, "--print still emits pure JSON");
  if (nodeSatisfies(">=24")) assert.doesNotMatch(r.stderr, /declares Node >=24/);
  else assert.match(r.stderr, /filesystem declares Node >=24 \(upstream engines\); this is Node /);
});

test("restoreServer puts a failed server back to its pre-run state (remove or restore old entry)", () => {
  const before = JSON.stringify({ mcpServers: { postgres: { command: "old", args: [] } }, other: 1 }, null, 2) + "\n";
  const after = restoreServer(before, "postgres", undefined, "mcpServers");
  assert.equal(after, JSON.stringify({ mcpServers: {}, other: 1 }, null, 2) + "\n", "a server that did not exist is removed");
  const restored = restoreServer(after, "postgres", { command: "old", args: [] }, "mcpServers");
  assert.equal(restored, before, "a server that existed before gets its previous entry back");
  assert.throws(() => restoreServer("{broken", "x", null, "mcpServers"), /not valid JSON/);
  const vscode = restoreServer(JSON.stringify({ servers: { a: { command: "c", args: [] } } }), "a", null, "vscode");
  assert.equal(JSON.parse(vscode).servers.a, undefined, "uses the servers root key for VS Code");
});

test("verifyServer completes a handshake for a command of \"node\" on every platform (Windows node.exe, not node.cmd)", async () => {
  const fixture = path.join(root, "test", "fixtures", "echo-mcp-server.mjs");
  const r = await verifyServer({ command: "node", args: [fixture] }, { timeoutMs: 20000 });
  assert.equal(r.ok, true, `handshake failed: ${r.error || ""}`);
  assert.equal(r.toolCount, 1);
  assert.deepEqual(r.tools, ["echo"]);
  const bad = await verifyServer({ command: "node", args: ["-e", "process.exit(3)"] }, { timeoutMs: 20000 });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /exited before answering \(code=3/);
});

test("restoreServer keeps unrelated servers and top-level keys untouched", () => {
  const text = JSON.stringify({ mcpServers: { keep: { command: "k", args: ["1"] }, bad: { command: "b", args: [] } }, inputs: [{ x: 1 }] }, null, 2) + "\n";
  const out = JSON.parse(restoreServer(text, "bad", null, "mcpServers"));
  assert.deepEqual(out.mcpServers.keep, { command: "k", args: ["1"] });
  assert.equal(out.mcpServers.bad, undefined);
  assert.deepEqual(out.inputs, [{ x: 1 }]);
  assert.ok(readFileSync(new URL("../package.json", import.meta.url), "utf8").includes('"node": ">=22"'), "engines.node matches what was tested");
});
