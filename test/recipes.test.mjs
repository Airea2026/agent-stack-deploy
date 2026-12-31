import test from "node:test";
import assert from "node:assert/strict";
import { loadRecipes, getRecipe, resolveRecipe, validateRecipe, parseSetFlags, TIERS } from "../src/recipes.mjs";

test("every shipped recipe is valid, credited and unique", () => {
  const recipes = loadRecipes();
  assert.ok(recipes.length >= 10, "expected at least 10 recipes");
  const ids = new Set();
  for (const r of recipes) {
    assert.deepEqual(validateRecipe(r), [], `recipe ${r.id}`);
    assert.ok(!ids.has(r.id), `duplicate ${r.id}`);
    ids.add(r.id);
    assert.ok(TIERS.includes(r.tier));
    assert.match(r.credit.repo, /^https:\/\//, `${r.id} credit repo`);
    assert.ok(r.credit.license && r.credit.authors, `${r.id} credit fields`);
  }
  const free = recipes.filter((r) => r.tier === "free");
  const pro = recipes.filter((r) => r.tier === "pro");
  assert.ok(free.length >= 4, "free starter tier should be useful on its own");
  assert.ok(pro.length >= 4, "paid kit adds recipes beyond the free tier");
});

test("validateRecipe rejects missing credit and unknown tier", () => {
  const bad = validateRecipe({ id: "x", title: "X", summary: "s", command: "npx", args: [], tier: "gold", inputs: [] });
  assert.ok(bad.some((e) => /credit/.test(e)));
  assert.ok(bad.some((e) => /tier/.test(e)));
});

test("getRecipe throws a helpful error for unknown ids", () => {
  assert.throws(() => getRecipe("does-not-exist"), /unknown recipe/);
});

test("resolveRecipe fills defaults, splits arg inputs and maps env inputs", () => {
  const fs = getRecipe("filesystem");
  const r = resolveRecipe(fs, {});
  assert.equal(r.missing.length, 0);
  assert.ok(r.args.includes("-y"));
  assert.equal(r.args[r.args.length - 1], ".", "default directory is appended as an arg");

  const r2 = resolveRecipe(fs, { dirs: "./a ./b" });
  assert.deepEqual(r2.args.slice(-2), ["./a", "./b"]);

  const gh = getRecipe("github");
  assert.equal(resolveRecipe(gh, {}).missing.length, 1, "required token must be reported, never guessed");
  const r3 = resolveRecipe(gh, { GITHUB_PERSONAL_ACCESS_TOKEN: "tok" });
  assert.equal(r3.env.GITHUB_PERSONAL_ACCESS_TOKEN, "tok");
  assert.deepEqual(r3.missing, []);
});

test("parseSetFlags parses NAME=VALUE pairs and rejects malformed ones", () => {
  assert.deepEqual(parseSetFlags(["A=1", "B=x=y"]), { A: "1", B: "x=y" });
  assert.throws(() => parseSetFlags(["nope"]), /NAME=VALUE/);
});
