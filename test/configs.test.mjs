import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { CLIENTS, clientTarget, serverEntry, mergeConfig, removeFromConfig } from "../src/configs.mjs";

test("client registry exposes the supported project config files", () => {
  assert.ok(CLIENTS.claude && CLIENTS.cursor && CLIENTS.vscode && CLIENTS["claude-desktop"]);
  const t = clientTarget("cursor", "/tmp/work");
  assert.equal(t.file, path.join("/tmp/work", ".cursor", "mcp.json"));
  assert.equal(clientTarget("claude", "/tmp/work").file, path.join("/tmp/work", ".mcp.json"));
  assert.equal(clientTarget("vscode", "/tmp/work").file, path.join("/tmp/work", ".vscode", "mcp.json"));
  assert.equal(clientTarget("vscode", "/tmp/work").shape, "vscode");
  assert.throws(() => clientTarget("emacs"), /unknown client/);
});

test("mergeConfig creates, replaces and preserves unrelated servers", () => {
  const entry = { command: "npx", args: ["-y", "pkg@1"] };
  const a = mergeConfig("", "filesystem", entry, "mcpServers");
  assert.deepEqual(JSON.parse(a), { mcpServers: { filesystem: entry } });

  const withOther = JSON.stringify({ theme: "dark", mcpServers: { other: { command: "x" } } });
  const b = mergeConfig(withOther, "filesystem", entry, "mcpServers");
  const parsed = JSON.parse(b);
  assert.equal(parsed.theme, "dark");
  assert.deepEqual(parsed.mcpServers.other, { command: "x" });
  assert.deepEqual(parsed.mcpServers.filesystem, entry);

  const twice = mergeConfig(b, "filesystem", entry, "mcpServers");
  assert.equal(twice, b, "merging the same entry again is idempotent");
});

test("mergeConfig refuses to clobber a config that is not valid JSON", () => {
  assert.throws(() => mergeConfig("{ not json", "filesystem", { command: "x" }, "mcpServers"), /not valid JSON/);
  assert.throws(() => mergeConfig("[]", "filesystem", { command: "x" }, "mcpServers"), /JSON object/);
});

test("VS Code gets its own servers key and stdio transport marker", () => {
  const resolved = { command: "npx", args: ["-y", "p@1"], env: {} };
  const entry = serverEntry(resolved, "vscode");
  assert.deepEqual(entry, { type: "stdio", command: "npx", args: ["-y", "p@1"] });
  const merged = JSON.parse(mergeConfig("", "filesystem", entry, "vscode"));
  assert.ok(merged.servers.filesystem);
  assert.ok(!merged.mcpServers);
});

test("serverEntry only adds env when values are present", () => {
  assert.deepEqual(serverEntry({ command: "npx", args: [], env: {} }, "mcpServers"), { command: "npx", args: [] });
  assert.deepEqual(serverEntry({ command: "npx", args: [], env: { K: "V" } }, "mcpServers"), { command: "npx", args: [], env: { K: "V" } });
});

test("removeFromConfig deletes only the named server", () => {
  const text = JSON.stringify({ mcpServers: { a: { command: "a" }, b: { command: "b" } } });
  const res = removeFromConfig(text, "a", "mcpServers");
  assert.equal(res.changed, true);
  assert.deepEqual(JSON.parse(res.text), { mcpServers: { b: { command: "b" } } });
  assert.equal(removeFromConfig(res.text, "a", "mcpServers").changed, false);
});
