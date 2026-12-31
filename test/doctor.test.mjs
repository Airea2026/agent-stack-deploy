import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { diagnose } from "../src/doctor.mjs";

const dir = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(dir, "..", "deploy.mjs");
const kitFixture = path.join(dir, "fixtures", "kit");
const tmpRoot = path.join(dir, "fixtures", ".tmp-doctor-test");

function fresh(name) {
  const p = path.join(tmpRoot, name);
  rmSync(p, { recursive: true, force: true });
  mkdirSync(p, { recursive: true });
  return p;
}

const write = (file, data) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data, null, 2));
};

test("diagnose: finds wrong client key, duplicates, unpinned package and invalid JSON without touching files", async () => {
  const cwd = fresh("a");
  write(path.join(cwd, ".mcp.json"), {
    mcpServers: {
      fs1: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem@2.6.0", "."] },
      fs2: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem@2.6.0", "."] },
      filesystem: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem"] },
    },
  });
  write(path.join(cwd, ".vscode", "mcp.json"), {
    mcpServers: { memory: { command: "npx", args: ["-y", "@modelcontextprotocol/server-memory@2.2.4"] } },
  });
  write(path.join(cwd, ".cursor", "mcp.json"), "{ not json");

  const res = await diagnose({ cwd });
  const codes = res.issues.map((i) => `${i.client}:${i.code}`);
  assert.ok(codes.includes("vscode:W_SHAPE"), "vscode config under mcpServers must be flagged");
  assert.ok(codes.includes("claude:W_DUPLICATE"), "identical entries must be flagged as duplicate");
  assert.ok(codes.includes("claude:W_UNPINNED"), "unpinned package must be flagged");
  assert.ok(codes.includes("cursor:E_JSON"), "invalid JSON must be flagged");
  const shape = res.issues.find((i) => i.code === "W_SHAPE");
  assert.equal(shape.fixable, true);
  const dup = res.issues.find((i) => i.code === "W_DUPLICATE");
  assert.equal(dup.fixable, true);
  const unpinnedPinned = res.issues.find((i) => i.code === "W_UNPINNED" && i.server === "filesystem");
  assert.equal(unpinnedPinned.fixable, true, "only a server named like a known recipe is auto-fixable");
  const unpinnedOther = res.issues.find((i) => i.code === "W_UNPINNED" && i.server === "fs1");
  assert.equal(unpinnedOther, undefined, "pinned entries are not flagged");
  assert.equal(res.summary.scanned, 3);
});

test("diagnose: missing required env for a kit recipe is an error and not auto-fixable", async () => {
  const cwd = fresh("b");
  write(path.join(cwd, ".mcp.json"), {
    mcpServers: { "demo-pro": { command: "npx", args: ["-y", "demo-mcp-server@1.0.0"] } },
  });
  const prev = process.env.AGENT_STACK_KIT;
  process.env.AGENT_STACK_KIT = kitFixture;
  try {
    const res = await diagnose({ cwd });
    const env = res.issues.find((i) => i.code === "E_ENV");
    assert.ok(env, "missing DEMO_TOKEN must be reported");
    assert.equal(env.server, "demo-pro");
    assert.equal(env.severity, "error");
    assert.equal(env.fixable, false);
    assert.match(env.message, /DEMO_TOKEN/);
  } finally {
    if (prev === undefined) delete process.env.AGENT_STACK_KIT;
    else process.env.AGENT_STACK_KIT = prev;
  }
});

test("cli doctor: a clean config prints no problems and no store link", () => {
  const cwd = fresh("clean");
  write(path.join(cwd, ".mcp.json"), {
    mcpServers: { filesystem: { command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem@2.6.0", "."] } },
  });
  const r = spawnSync(process.execPath, [cli, "doctor", "--cwd", cwd], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /No problems found\./);
  assert.ok(!r.stdout.includes("pocketsflow"), "no store link when there is nothing to fix");
});

test("cli doctor: auto-fixable findings print the kit line with cli-doctor UTM, or the fix script when the kit is present", () => {
  const cwd = fresh("fixable");
  write(path.join(cwd, ".vscode", "mcp.json"), {
    mcpServers: { memory: { command: "npx", args: ["-y", "@modelcontextprotocol/server-memory@2.2.4"] } },
  });
  const r = spawnSync(process.execPath, [cli, "doctor", "--cwd", cwd], { encoding: "utf8" });
  assert.equal(r.status, 0, "only warnings: exit 0");
  assert.match(r.stdout, /W_SHAPE/);
  assert.match(r.stdout, /utm_content=cli-doctor/);
  assert.match(r.stdout, /agent-stack-deploy-kit/);

  const withKit = spawnSync(process.execPath, [cli, "doctor", "--cwd", cwd], { encoding: "utf8", env: { ...process.env, AGENT_STACK_KIT: kitFixture } });
  assert.match(withKit.stdout, /Auto-fix: node .*scripts[\\/]fix\.mjs/);
  assert.ok(!withKit.stdout.includes("pocketsflow"), "kit owners get the fix command, not the offer");
});

test("cli doctor --json returns the machine-readable report and exits 1 only on errors", () => {
  const cwd = fresh("json");
  write(path.join(cwd, ".cursor", "mcp.json"), "{ broken");
  const r = spawnSync(process.execPath, [cli, "doctor", "--cwd", cwd, "--json"], { encoding: "utf8" });
  assert.equal(r.status, 1);
  const j = JSON.parse(r.stdout);
  assert.equal(j.summary.errors >= 1, true);
  assert.ok(j.issues.some((i) => i.code === "E_JSON"));
});

test.after(() => rmSync(tmpRoot, { recursive: true, force: true }));
