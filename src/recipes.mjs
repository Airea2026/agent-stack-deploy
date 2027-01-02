import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const RECIPES_DIR = path.join(root, "recipes");
export const TIERS = ["free", "pro"];
const INPUT_TARGETS = ["arg", "env"];

// The paid Deploy Kit carries the integration (pro) recipes in its own folder. The CLI only reads
// them when that folder is present and AGENT_STACK_KIT points at the kit root — the public npm
// package ships the free starter recipes and nothing else.
export const KIT_ENV = "AGENT_STACK_KIT";

// Single source for what each tier ships. The tests assert these lists match the recipe files
// on disk, so the free/pro boundary in help, errors and list output cannot drift from the packs.
export const FREE_RECIPE_IDS = ["filesystem", "memory", "sequential-thinking", "everything", "playwright", "context7"];
export const PRO_RECIPE_IDS = ["postgres", "slack", "brave-search", "firecrawl", "mcp-remote"];
// Integrations that intentionally have no local npm recipe: the honest answer is a remote server.
export const REMOTE_ONLY_HINTS = {
  github: "GitHub's official MCP server is remote (https://api.githubcopilot.com/mcp/, OAuth) — bridge it with the mcp-remote recipe and set url to that address",
};

export function kitDir() {
  const d = process.env[KIT_ENV];
  return d ? path.resolve(d) : null;
}

export function validateRecipe(r) {
  const errs = [];
  if (!r || typeof r !== "object") return ["recipe is not an object"];
  for (const k of ["id", "title", "summary", "command"]) {
    if (!r[k] || typeof r[k] !== "string") errs.push(`missing ${k}`);
  }
  if (r.id && !/^[a-z0-9][a-z0-9-]*$/.test(r.id)) errs.push(`id "${r.id}" must be lowercase kebab-case`);
  if (!Array.isArray(r.args)) errs.push("args must be an array");
  if (r.node !== undefined && (typeof r.node !== "string" || !/^>=/.test(r.node))) errs.push('node must look like ">=22.5.0"');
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

// Absolute paths of every recipe directory in play: the bundled starter recipes, plus the kit's
// recipes when AGENT_STACK_KIT is set. Passing an explicit dir reads only that dir (tests, tools).
export function recipeDirs(dir) {
  if (dir) return [dir];
  const dirs = [RECIPES_DIR];
  const kit = kitDir();
  if (kit) dirs.push(path.join(kit, "recipes"));
  return dirs.filter((d) => existsSync(d));
}

export function loadRecipes(dir) {
  const recipes = [];
  const ids = new Set();
  for (const d of recipeDirs(dir)) {
    const files = readdirSync(d).filter((f) => f.endsWith(".json")).sort();
    for (const f of files) {
      const r = JSON.parse(readFileSync(path.join(d, f), "utf8"));
      const errs = validateRecipe(r);
      if (errs.length) throw new Error(`invalid recipe ${r.id || "?"}: ${errs.join("; ")}`);
      if (ids.has(r.id)) throw new Error(`duplicate recipe id: ${r.id}`);
      ids.add(r.id);
      recipes.push(r);
    }
  }
  return recipes.sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) || a.id.localeCompare(b.id));
}

export function getRecipe(id, dir) {
  const hit = loadRecipes(dir).find((r) => r.id === id);
  if (!hit) throw new Error(`unknown recipe "${id}" (run: agent-stack-deploy list)`);
  return hit;
}

// The package spec of a recipe is its first positional arg, e.g. "@scope/name@1.2.3".
export function packageSpec(recipe) {
  return (recipe.args || []).find((a) => typeof a === "string" && !a.startsWith("-") && a.includes("@")) || null;
}

// "@scope/name@1.2.3" -> "@scope/name"; "name@1.2.3" -> "name".
export function packageName(spec) {
  if (!spec) return null;
  const at = spec.lastIndexOf("@");
  return at > 0 ? spec.slice(0, at) : spec;
}

// Pinned means an explicit numeric version after the name: @1.2.3 / @2025.4.8 (not @latest, not bare).
export function isPinned(spec) {
  return !!spec && /@\d/.test(spec);
}

// Upstream `engines.node` requirement mirrored on the recipe ("node": ">=24" or ">=22.5.0").
// Only the ">=" form npm uses for these packages is understood; anything else is treated as
// "no requirement" rather than blocking the user on a parsing guess.
export function nodeSatisfies(range, version = process.versions.node) {
  if (!range) return true;
  const m = /^>=\s*(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(String(range).trim());
  if (!m) return true;
  const want = [Number(m[1]), Number(m[2] || 0), Number(m[3] || 0)];
  const have = String(version).split(".").map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i++) {
    if (have[i] > want[i]) return true;
    if (have[i] < want[i]) return false;
  }
  return true;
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
