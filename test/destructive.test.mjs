// Destructive tests: feed the CLI broken, hostile or ambiguous inputs and check that it
// (a) fails with a clear one-line message and a non-zero exit code (never a stack trace, never hangs),
// (b) never corrupts or deletes the user's existing config, and (c) can be reversed by `remove`.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bin = path.join(root, "deploy.mjs");
const tmp = () => mkdtempSync(path.join(os.tmpdir(), "asd-destr-"));
const envFor = (cwd, extra = {}) => ({ ...process.env, HOME: cwd, USERPROFILE: cwd, XDG_CONFIG_HOME: path.join(cwd, ".config"), APPDATA: path.join(cwd, ".appdata"), AGENT_STACK_KIT: "", ...extra });
const run = (cwd, args, extraEnv = {}) => spawnSync(process.execPath, [bin, ...args], { cwd, encoding: "utf8", timeout: 60000, env: envFor(cwd, extraEnv) });
const hasStack = (err) => /^\s+at\s/m.test(err);

test("corrupt .mcp.json: add refuses, exits 1 with a one-line error, and leaves the file byte-identical", () => {
  const dir = tmp();
  const file = path.join(dir, ".mcp.json");
  const broken = '{ "mcpServers": { "keep-me": { "command": "node", "args": ["x"] } ,,,';
  writeFileSync(file, broken);
  const r = run(dir, ["add", "filesystem", "--client=claude", "--set", "dirs=."]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /not valid JSON; refusing to overwrite it/);
  assert.equal(hasStack(r.stderr), false, "no stack trace leaks to the user");
  assert.equal(readFileSync(file, "utf8"), broken, "the broken file must not be overwritten");
});

test("corrupt .mcp.json: remove refuses and leaves the file untouched", () => {
  const dir = tmp();
  const file = path.join(dir, ".mcp.json");
  writeFileSync(file, "{ not json at all");
  const r = run(dir, ["remove", "filesystem", "--client=claude"]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /not valid JSON; refusing to edit it/);
  assert.equal(readFileSync(file, "utf8"), "{ not json at all");
});

test("a file where a config directory should be: add fails cleanly instead of crashing", () => {
  const dir = tmp();
  writeFileSync(path.join(dir, ".cursor"), "i am a file, not a folder");
  const r = run(dir, ["add", "filesystem", "--client=cursor", "--set", "dirs=."]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /^error: /m);
  assert.equal(hasStack(r.stderr), false);
  assert.equal(readFileSync(path.join(dir, ".cursor"), "utf8"), "i am a file, not a folder");
  assert.equal(existsSync(path.join(dir, ".cursor", "mcp.json")), false);
});

test("remove with no config present exits 0, says so, and does not create a file", () => {
  const dir = tmp();
  const r = run(dir, ["remove", "filesystem", "--client=claude"]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /no config at .*nothing to remove/);
  assert.equal(existsSync(path.join(dir, ".mcp.json")), false);
});

test("remove a server that is not there keeps the other servers and exits 0", () => {
  const dir = tmp();
  const file = path.join(dir, ".mcp.json");
  writeFileSync(file, JSON.stringify({ mcpServers: { memory: { command: "npx", args: ["-y", "@modelcontextprotocol/server-memory@2.2.5"] } }, other: 1 }, null, 2));
  const r = run(dir, ["remove", "filesystem", "--client=claude"]);
  assert.equal(r.status, 0);
  assert.match(r.stdout, /"filesystem" is not in/);
  const after = JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual(after.other, 1);
  assert.ok(after.mcpServers.memory);
});

test("paths with spaces and CJK characters round-trip: add then remove returns a valid config", () => {
  const base = tmp();
  const dir = path.join(base, "工作 目录 with spaces", "子 目录");
  mkdirSync(dir, { recursive: true });
  const add = run(base, ["add", "filesystem", "--client=claude", "--cwd=" + dir, "--set", "dirs=."]);
  assert.equal(add.status, 0, add.stderr);
  const file = path.join(dir, ".mcp.json");
  const cfg = JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual(Object.keys(cfg.mcpServers), ["filesystem"]);
  // dirs is passed through as given (a relative "." stays relative to the client's project root)
  assert.ok(cfg.mcpServers.filesystem.args.includes("."));
  const rm = run(base, ["remove", "filesystem", "--client=claude", "--cwd=" + dir]);
  assert.equal(rm.status, 0, rm.stderr);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), { mcpServers: {} });
});

test("adding the same recipe twice keeps one entry and uses the latest value", () => {
  const dir = tmp();
  const a = run(dir, ["add", "filesystem", "--client=claude", "--set", "dirs=."]);
  const b = run(dir, ["add", "filesystem", "--client=claude", "--set", "dirs=./sub"]);
  assert.equal(a.status, 0, a.stderr);
  assert.equal(b.status, 0, b.stderr);
  const cfg = JSON.parse(readFileSync(path.join(dir, ".mcp.json"), "utf8"));
  assert.deepEqual(Object.keys(cfg.mcpServers), ["filesystem"]);
  assert.ok(cfg.mcpServers.filesystem.args.includes("./sub"));
});

test("unknown recipe, unknown client and bad --tier fail with guidance, not a stack trace", () => {
  const dir = tmp();
  const unknown = run(dir, ["add", "no-such-recipe", "--client=print"]);
  assert.notEqual(unknown.status, 0);
  assert.match(unknown.stderr, /unknown recipe "no-such-recipe"/);
  assert.equal(hasStack(unknown.stderr), false);

  const client = run(dir, ["add", "filesystem", "--client=bogus"]);
  assert.notEqual(client.status, 0);
  assert.match(client.stderr, /unknown client "bogus" \(use one of: /);
  assert.equal(hasStack(client.stderr), false);

  const tier = run(dir, ["list", "--tier=bogus"]);
  assert.notEqual(tier.status, 0);
  assert.match(tier.stderr, /--tier must be free, pro or all/);
  assert.equal(hasStack(tier.stderr), false);
});

test("doctor survives a corrupt config, reports it as an issue, and exits 1 without crashing", () => {
  const dir = tmp();
  writeFileSync(path.join(dir, ".mcp.json"), "{ this is not json");
  writeFileSync(path.join(dir, ".cursor-mcp-marker"), "");
  mkdirSync(path.join(dir, ".cursor"), { recursive: true });
  writeFileSync(path.join(dir, ".cursor", "mcp.json"), "{ also broken");
  const r = run(dir, ["doctor", "--cwd=" + dir, "--json"]);
  assert.equal(r.status, 1);
  const j = JSON.parse(r.stdout);
  assert.ok(j.summary.errors >= 2, `expected errors, got ${JSON.stringify(j.summary)}`);
  assert.ok(j.issues.some((i) => /json/i.test(i.code + " " + i.message)), "the JSON parse failure is reported as an issue");
});

test("two adds racing on the same config never leave invalid JSON behind", async () => {
  const dir = tmp();
  const spawnCli = (args) =>
    new Promise((resolve) => {
      const c = spawn(process.execPath, [bin, ...args], { cwd: dir, env: envFor(dir) });
      let out = "";
      let err = "";
      c.stdout.on("data", (d) => (out += d));
      c.stderr.on("data", (d) => (err += d));
      c.on("close", (code) => resolve({ code, out, err }));
    });
  const [a, b] = await Promise.all([
    spawnCli(["add", "filesystem", "--client=claude", "--set", "dirs=."]),
    spawnCli(["add", "memory", "--client=claude"]),
  ]);
  const file = path.join(dir, ".mcp.json");
  const cfg = JSON.parse(readFileSync(file, "utf8")); // throws if the race corrupted the file
  const keys = Object.keys(cfg.mcpServers);
  assert.ok(keys.length >= 1, "at least one writer's entry survived");
  assert.ok(keys.every((k) => ["filesystem", "memory"].includes(k)));
  assert.ok([a.code, b.code].every((c) => typeof c === "number"));
});

test("a missing kit directory (AGENT_STACK_KIT set to nowhere) degrades to the free starter", () => {
  const dir = tmp();
  const env = { AGENT_STACK_KIT: path.join(dir, "does-not-exist") };
  const list = run(dir, ["list", "--json"], env);
  assert.equal(list.status, 0, list.stderr);
  const ids = JSON.parse(list.stdout).map((r) => r.id).sort();
  assert.deepEqual(ids, ["context7", "everything", "filesystem", "memory", "playwright", "sequential-thinking"]);
  const pro = run(dir, ["list", "--tier=pro", "--json"], env);
  assert.equal(pro.status, 0, pro.stderr);
  assert.deepEqual(JSON.parse(pro.stdout), []);
  const add = run(dir, ["add", "postgres", "--client=print"], env);
  assert.notEqual(add.status, 0);
  assert.match(add.stderr, /Deploy Kit/);
  assert.equal(hasStack(add.stderr), false);
});
