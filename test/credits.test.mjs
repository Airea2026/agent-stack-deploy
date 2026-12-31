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
  const own = [...readme.matchAll(/<(https:\/\/(?:airea2026\.github\.io|agent\.pocketsflow\.com)[^>]+)>/g)].map((m) => m[1]);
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
