import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeZip } from "./zip.mjs";
import { loadRecipes } from "../src/recipes.mjs";

// Builds the free offline pack:
//   dist/agent-stack-deploy-starter.zip  — free tier recipes only (mirrors the public repo)
// The paid Deploy Kit is assembled outside this repository.
// Upstream servers are never bundled: each recipe only stores package name, pinned version and inputs.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const read = (rel) => readFileSync(path.join(root, rel));
const entry = (name, data) => ({ name, data: Buffer.isBuffer(data) ? data : Buffer.from(data, "utf8"), mtime: new Date() });

const recipes = loadRecipes();
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));

function preflight(recipes) {
  const out = { generatedBy: "agent-stack-deploy", version: pkg.version, note: "Compiled from recipes/*.json: the inputs each recipe needs before its first start.", packages: {} };
  for (const r of recipes) {
    const pkgSpec = (r.args || []).find((a) => !a.startsWith("-") && a.includes("@"));
    out.packages[r.id] = {
      package: pkgSpec || null,
      version: r.version || null,
      tier: r.tier,
      requiredInputs: (r.inputs || []).filter((i) => i.required).map((i) => ({ name: i.name, target: i.target })),
      optionalInputs: (r.inputs || []).filter((i) => !i.required).map((i) => ({ name: i.name, target: i.target })),
      credit: r.credit,
    };
  }
  return out;
}

const launchers = [
  entry("deploy.cmd", read("deploy.cmd")),
  entry("deploy.sh", read("deploy.sh")),
  entry("deploy.command", read("deploy.command")),
];

const core = (prefix, tierFilter, extra = []) => {
  const list = recipes.filter((r) => tierFilter(r));
  const entries = [
    entry(`${prefix}/deploy.mjs`, read("deploy.mjs")),
    entry(`${prefix}/package.json`, read("package.json")),
    entry(`${prefix}/LICENSE`, read("LICENSE")),
    entry(`${prefix}/CREDITS.md`, read("CREDITS.md")),
    entry(`${prefix}/CHANGELOG.md`, read("CHANGELOG.md")),
    entry(`${prefix}/README.md`, read("README.md")),
    entry(`${prefix}/QUICKSTART.md`, read("QUICKSTART.md")),
    ...launchers.map((l) => entry(`${prefix}/${l.name}`, l.data)),
    ...readdirSync(path.join(root, "src")).map((f) => entry(`${prefix}/src/${f}`, read(`src/${f}`))),
    // scripts/ ships with the pack so `npm run time:onboarding` (the published stopwatch) and the
    // other package.json scripts work from the unzipped folder, not only from a git clone.
    ...readdirSync(path.join(root, "scripts")).filter((f) => f.endsWith(".mjs")).map((f) => entry(`${prefix}/scripts/${f}`, read(`scripts/${f}`))),
    ...list.map((r) => entry(`${prefix}/recipes/${r.id}.json`, read(`recipes/${r.id}.json`))),
    ...extra,
  ];
  return entries;
};

mkdirSync(dist, { recursive: true });

const starterEntries = core("agent-stack-deploy-starter", (r) => r.tier === "free");
const starterFile = path.join(dist, "agent-stack-deploy-starter.zip");
const nStarter = writeZip(starterEntries, starterFile);

// The paid Deploy Kit (integration recipes + kit/scripts + preflight.json) is assembled outside
// this repository so that its recipes and proprietary scripts never land in the public package.
console.log(`[pack] starter: ${nStarter} files -> dist/agent-stack-deploy-starter.zip (${statSync(starterFile).size} bytes)`);
