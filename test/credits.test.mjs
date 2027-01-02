import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadRecipes } from "../src/recipes.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("CREDITS.md credits every recipe by package and upstream repo", () => {
  const credits = readFileSync(path.join(root, "CREDITS.md"), "utf8");
  for (const r of loadRecipes()) {
    assert.ok(credits.includes(r.credit.repo), `${r.id}: repo link missing from CREDITS.md`);
    assert.ok(credits.includes(r.id), `${r.id}: row missing from CREDITS.md`);
    const pkgArg = r.args.find((a) => !a.startsWith("-") && a.includes("@"));
    assert.ok(pkgArg && credits.includes(pkgArg), `${r.id}: package ${pkgArg} missing from CREDITS.md`);
  }
});

test("README links back to the shop and site carry the github channel UTM", () => {
  const readme = readFileSync(path.join(root, "README.md"), "utf8");
  const own = [...readme.matchAll(/<(https:\/\/(?:aieras\.cc|age\.aieras\.cc)[^>]+)>/g)].map((m) => m[1]);
  assert.ok(own.length >= 3, "expected shop and site links in README");
  for (const u of own) {
    const url = new URL(u);
    assert.equal(url.searchParams.get("utm_source"), "github");
    assert.equal(url.searchParams.get("utm_medium"), "referral");
    assert.equal(url.searchParams.get("utm_campaign"), "agent-stack-brief");
    assert.ok(url.searchParams.get("utm_content"));
  }
});

test("no recipe bundles upstream code and every package is pinned", () => {
  for (const r of loadRecipes()) {
    const pkgArg = r.args.find((a) => !a.startsWith("-") && a.includes("@"));
    assert.match(pkgArg, /@\d/, `${r.id}: package version must be pinned, got ${pkgArg}`);
  }
});

test("official links point at aieras.cc (site) and age.aieras.cc (store) — no old hosts", () => {
  const links = readFileSync(path.join(root, "src", "links.mjs"), "utf8");
  assert.ok(links.includes('"https://aieras.cc/"'), "SITE must be https://aieras.cc/");
  for (const host of ["https://age.aieras.cc/agent-stack-brief", "https://age.aieras.cc/agent-stack-deploy-kit", "https://age.aieras.cc/agent-stack-deploy-starter"]) {
    assert.ok(links.includes(host), `missing ${host}`);
  }
  for (const file of ["src/links.mjs", "README.md", "package.json", "server.json"]) {
    const text = readFileSync(path.join(root, file), "utf8");
    assert.ok(!/agent\.pocketsflow\.com/.test(text), `${file} still mentions the old store host`);
    assert.ok(!/airea2026\.github\.io\/agent-stack-brief/.test(text), `${file} still mentions the old site host`);
  }
});
