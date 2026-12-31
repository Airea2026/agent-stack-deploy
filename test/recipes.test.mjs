import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadRecipes, getRecipe, resolveRecipe, validateRecipe, parseSetFlags, TIERS, RECIPES_DIR } from "../src/recipes.mjs";

test("every shipped recipe is valid, credited and unique", () => {
  const recipes = loadRecipes();
  assert.ok(recipes.length >= 4, "free starter tier should be useful on its own");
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
  assert.ok(free.length >= 4, "free starter tier should be useful on its own");
  assert.equal(recipes.filter((r) => r.tier === "pro").length, 0, "pro recipes belong to the paid kit, never to the public package");
});

test("kit recipes load only when AGENT_STACK_KIT points at a kit folder", () => {
  const kit = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "kit");
  const prev = process.env.AGENT_STACK_KIT;
  try {
    delete process.env.AGENT_STACK_KIT;
    assert.ok(!loadRecipes().some((r) => r.id === "demo-pro"), "kit recipe must not load without the env var");
    process.env.AGENT_STACK_KIT = kit;
    const withKit = loadRecipes();
    const demo = withKit.find((r) => r.id === "demo-pro");
    assert.ok(demo, "kit recipe must load when AGENT_STACK_KIT is set");
    assert.equal(demo.tier, "pro");
    assert.ok(withKit.length > loadRecipes(RECIPES_DIR).length);
  } finally {
    if (prev === undefined) delete process.env.AGENT_STACK_KIT;
    else process.env.AGENT_STACK_KIT = prev;
  }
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

  const demo = getRecipe("demo-pro", path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures", "kit", "recipes"));
  assert.equal(resolveRecipe(demo, {}).missing.length, 1, "required token must be reported, never guessed");
  const r3 = resolveRecipe(demo, { DEMO_TOKEN: "tok" });
  assert.equal(r3.env.DEMO_TOKEN, "tok");
  assert.deepEqual(r3.missing, []);
});

test("parseSetFlags parses NAME=VALUE pairs and rejects malformed ones", () => {
  assert.deepEqual(parseSetFlags(["A=1", "B=x=y"]), { A: "1", B: "x=y" });
  assert.throws(() => parseSetFlags(["nope"]), /NAME=VALUE/);
});
