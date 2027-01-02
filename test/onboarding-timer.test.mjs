// Offline checks for scripts/time-onboarding.mjs: argument handling and usage text. The timed
// run itself needs the npm registry, so it is not part of the unit suite; its 2027-01-02 output
// is recorded in the brief repository (config.json → deploy.timing) and republished with method.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const script = path.join(root, "scripts", "time-onboarding.mjs");
const run = (args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8", timeout: 30000, cwd: root });

test("--help lists every mode and states what is timed and what the cache protocol is", () => {
  const r = run(["--help"]);
  assert.equal(r.status, 0, r.stderr);
  for (const name of ["manual-starter", "cli-starter", "kit-starter", "manual-pro", "kit-pro"]) assert.ok(r.stdout.includes(name), `help must name mode ${name}`);
  assert.match(r.stdout, /empty npm cache/);
  assert.match(r.stdout, /never touches your global npm cache/);
});

test("unknown mode and kit modes without --kit exit 2 with a one-line message, no stack", () => {
  const bad = run(["--modes=nope"]);
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /unknown mode\(s\): nope/);
  assert.doesNotMatch(bad.stderr, /^\s+at\s/m);
  const noKit = run(["--modes=kit-starter"]);
  assert.equal(noKit.status, 2);
  assert.match(noKit.stderr, /need --kit=<unzipped kit root>/);
  const fakeKit = run([`--kit=${mkdtempSync(path.join(os.tmpdir(), "asd-kit-"))}`, "--modes=kit-starter"]);
  assert.equal(fakeKit.status, 2);
  assert.match(fakeKit.stderr, /does not look like an unzipped Deploy Kit/);
});
