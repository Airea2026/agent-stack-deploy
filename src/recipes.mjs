import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const RECIPES_DIR = path.join(root, "recipes");
export const TIERS = ["free", "pro"];
const INPUT_TARGETS = ["arg", "env"];

export function validateRecipe(r) {
  const errs = [];
  if (!r || typeof r !== "object") return ["recipe is not an object"];
  for (const k of ["id", "title", "summary", "command"]) {
    if (!r[k] || typeof r[k] !== "string") errs.push(`missing ${k}`);
  }
  if (r.id && !/^[a-z0-9][a-z0-9-]*$/.test(r.id)) errs.push(`id "${r.id}" must be lowercase kebab-case`);
  if (!Array.isArray(r.args)) errs.push("args must be an array");
  if (!TIERS.includes(r.tier)) errs.push(`tier must be one of ${TIERS.join("/")}`);
  if (!r.credit || !r.credit.authors || !r.credit.license || !r.credit.repo) {
    errs.push("credit needs authors, license and repo (upstream attribution is mandatory)");
  }
  if (!Array.isArray(r.inputs)) errs.push("inputs must be an array");
  for (const i of r.inputs || []) {
    if (!i.name || !INPUT_TARGETS.includes(i.target)) errs.push(`bad input ${JSON.stringify(i && i.name)}`);
  }
  return errs;
}

export function loadRecipes(dir = RECIPES_DIR) {
  const files = readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
  const recipes = files.map((f) => JSON.parse(readFileSync(path.join(dir, f), "utf8")));
  for (const r of recipes) {
    const errs = validateRecipe(r);
    if (errs.length) throw new Error(`invalid recipe ${r.id || "?"}: ${errs.join("; ")}`);
  }
  const ids = new Set();
  for (const r of recipes) {
    if (ids.has(r.id)) throw new Error(`duplicate recipe id: ${r.id}`);
    ids.add(r.id);
  }
  return recipes.sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) || a.id.localeCompare(b.id));
}

export function getRecipe(id, dir = RECIPES_DIR) {
  const hit = loadRecipes(dir).find((r) => r.id === id);
  if (!hit) throw new Error(`unknown recipe "${id}" (run: agent-stack-deploy list)`);
  return hit;
}

// Resolve a recipe with supplied values into a concrete command/args/env pair.
// Missing required inputs are reported instead of guessed, so nothing starts half-configured.
export function resolveRecipe(recipe, values = {}) {
  const args = [...(recipe.args || [])];
  const env = {};
  const provided = {};
  const missing = [];
  for (const input of recipe.inputs || []) {
    let v = values[input.name];
    if (v === undefined || v === null || v === "") v = input.default;
    if (v === undefined || v === null || v === "") {
      if (input.required) missing.push(input);
      continue;
    }
    v = String(v);
    provided[input.name] = v;
    if (input.target === "env") env[input.name] = v;
    else if (input.split) args.push(...v.split(/\s+/).filter(Boolean));
    else args.push(v);
  }
  return { id: recipe.id, command: recipe.command, args, env, missing, values: provided };
}

export function parseSetFlags(pairs = []) {
  const out = {};
  for (const pair of pairs) {
    const i = pair.indexOf("=");
    if (i <= 0) throw new Error(`--set expects NAME=VALUE, got "${pair}"`);
    out[pair.slice(0, i)] = pair.slice(i + 1);
  }
  return out;
}
