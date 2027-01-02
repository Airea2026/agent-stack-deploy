import { writeFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { loadRecipes, getRecipe, resolveRecipe, parseSetFlags, kitDir, nodeSatisfies, PRO_RECIPE_IDS } from "./recipes.mjs";
import { CLIENTS, clientTarget, serverEntry, mergeConfig, removeFromConfig, readConfig, writeConfig } from "./configs.mjs";
import { verifyServer } from "./mcp-client.mjs";
import { afterValueLine, kitLine, unknownRecipeMessage } from "./links.mjs";
import { diagnose, which } from "./doctor.mjs";
import { runMcpServer } from "./mcp-server.mjs";
import { VERSION } from "./version.mjs";

const HELP = `agent-stack-deploy ${VERSION} — one command to wire an MCP server into your client and smoke-test it.

Usage:
  agent-stack-deploy list [--tier=free|pro] [--json]
  agent-stack-deploy add <recipe> --client=<${Object.keys(CLIENTS).join("|")}|print> [--cwd=<dir>] [--set=NAME=VALUE ...]
  agent-stack-deploy remove <recipe> --client=<${Object.keys(CLIENTS).join("|")}> [--cwd=<dir>]
  agent-stack-deploy verify <recipe> [--set=NAME=VALUE ...] [--timeout=90000] [--json]
  agent-stack-deploy doctor [--client=<name>] [--cwd=<dir>] [--live] [--json] [--report=<file>]
                              diagnose the client configs (free); --live also runs the real handshake
                              --report writes the full findings as JSON (no secret values) to share or archive
  agent-stack-deploy mcp      run as a stdio MCP server (tools: list_servers, get_server, verify_server, plan_add_server)

The short alias \`agent-deploy\` works the same way.

Recipes are data files under recipes/. Third-party servers are never bundled or modified:
the recipe only stores the official package name, version and required inputs, and every
credit (author, repo, license) is listed in CREDITS.md. The paid Deploy Kit adds the
integration recipes, SOLUTIONS.md (a detailed solution per integration) and three one-click
scripts — preflight.mjs (what is missing), fix.mjs (auto-repair) and up.mjs (batch deploy);
set AGENT_STACK_KIT=<kit folder> to let this CLI read the kit's recipes.`;

function parseArgs(argv) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      const key = eq >= 0 ? a.slice(2, eq) : a.slice(2);
      let val = eq >= 0 ? a.slice(eq + 1) : undefined;
      if (val === undefined) {
        if (key === "json" || key === "help") val = true;
        else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) val = argv[++i];
        else val = true;
      }
      flags[key] = val;
    } else pos.push(a);
  }
  return { pos, flags };
}

async function gatherValues(recipe, flags) {
  const values = { ...(flags.set ? parseSetFlags(Array.isArray(flags.set) ? flags.set : [flags.set]) : {}) };
  // Support repeated --set flags collected manually below.
  if (Array.isArray(flags._sets)) Object.assign(values, parseSetFlags(flags._sets));
  const need = (recipe.inputs || []).filter((i) => i.required && values[i.name] === undefined && i.default === undefined);
  if (need.length && input.isTTY) {
    const rl = createInterface({ input, output });
    for (const item of need) {
      const hint = item.secret ? "" : item.placeholder ? ` (e.g. ${item.placeholder})` : "";
      const answer = (await rl.question(`${item.name}${hint}: `)).trim();
      if (answer) values[item.name] = answer;
    }
    rl.close();
  }
  return values;
}

function collectSets(argv) {
  // parseArgs keeps only the last --set; re-scan to allow repeating --set a=1 --set b=2
  const sets = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--set" && i + 1 < argv.length) sets.push(argv[++i]);
    else if (argv[i].startsWith("--set=")) sets.push(argv[i].slice(6));
  }
  return sets;
}

function formatResolved(resolved) {
  return [resolved.command, ...resolved.args].join(" ");
}

// getRecipe, but an unknown id that belongs to the Deploy Kit (or a remote-only integration)
// gets a message that says where it lives instead of a bare "unknown recipe".
// The upstream package declares a newer Node than the one running: warn on stderr (never block,
// never pollute --print / --json stdout). The declaration is the upstream's; our measurements can
// differ, so the wording says "declares", not "fails".
function warnNode(recipe) {
  if (recipe.node && !nodeSatisfies(recipe.node)) {
    console.error(
      `warning: ${recipe.id} declares Node ${recipe.node} (upstream engines); this is Node ${process.versions.node} — npx may warn and the server runs outside its declared range`,
    );
  }
}

function requireRecipe(id) {
  try {
    return getRecipe(id);
  } catch (e) {
    if (!/unknown recipe/.test(e.message)) throw e;
    throw new Error(unknownRecipeMessage(id));
  }
}

export async function main(argv = []) {
  const { pos, flags } = parseArgs(argv);
  const cmd = pos[0] || (flags.help ? "help" : "");
  if (flags.help || cmd === "help" || !cmd) {
    console.log(HELP);
    return 0;
  }
  if (cmd === "version" || flags.version) {
    console.log(VERSION);
    return 0;
  }

  if (cmd === "mcp") {
    // stdio MCP server: stdout is reserved for JSON-RPC, so nothing else may print here.
    return runMcpServer();
  }

  if (cmd === "list") {
    const tier = flags.tier && flags.tier !== "all" ? String(flags.tier) : null;
    if (tier && tier !== "free" && tier !== "pro") throw new Error(`--tier must be free, pro or all`);
    const recipes = loadRecipes().filter((r) => !tier || r.tier === tier);
    if (flags.json) {
      console.log(JSON.stringify(recipes.map((r) => ({ id: r.id, title: r.title, tier: r.tier, summary: r.summary })), null, 2));
      return 0;
    }
    for (const r of recipes) console.log(`${r.tier.padEnd(4)}  ${r.id.padEnd(20)} ${r.title} — ${r.summary}`);
    console.log(`\n${recipes.length} recipe(s). Add one with: agent-stack-deploy add <recipe> --client=claude --set NAME=VALUE`);
    // Offer line only on the listing surface; never after a failed command or with --json.
    if (!kitDir()) {
      console.log(`In the Deploy Kit (not in the free starter): ${PRO_RECIPE_IDS.join(", ")}`);
      console.log(`More recipes & time-savers: ${kitLine("cli-list")}`);
    }
    return 0;
  }

  if (cmd === "add") {
    const id = pos[1];
    if (!id) throw new Error("add needs a recipe id (run: agent-stack-deploy list)");
    const client = String(flags.client || "print");
    const recipe = requireRecipe(id);
    const values = await gatherValues(recipe, { set: collectSets(argv) });
    const resolved = resolveRecipe(recipe, values);
    warnNode(recipe);
    if (resolved.missing.length) {
      throw new Error(`missing required input(s): ${resolved.missing.map((m) => m.name).join(", ")} — pass --set ${resolved.missing[0].name}=... (non-interactive shell)`);
    }
    if (client === "print") {
      const entry = serverEntry(resolved, "mcpServers");
      console.log(JSON.stringify({ mcpServers: { [id]: entry } }, null, 2));
      return 0;
    }
    const target = clientTarget(client, flags.cwd ? String(flags.cwd) : process.cwd());
    const entry = serverEntry(resolved, target.shape);
    const merged = mergeConfig(readConfig(target.file), id, entry, target.shape);
    writeConfig(target.file, merged);
    console.log(`added "${id}" to ${target.file}`);
    console.log(`command: ${formatResolved(resolved)}`);
    if (Object.keys(resolved.env).length) console.log(`env: ${Object.keys(resolved.env).join(", ")}`);
    console.log(`smoke test: agent-stack-deploy verify ${id}${Object.keys(resolved.values).length ? " " + Object.entries(resolved.values).filter(([k]) => k !== "MEMORY_FILE_PATH").map(([k, v]) => `--set ${k}="${v}"`).join(" ") : ""}`);
    console.log("");
    console.log(afterValueLine("add"));
    return 0;
  }

  if (cmd === "remove") {
    const id = pos[1];
    if (!id) throw new Error("remove needs a recipe id");
    const client = String(flags.client || "");
    if (!client || client === "print") throw new Error(`remove needs --client=<${Object.keys(CLIENTS).join("|")}>`);
    const target = clientTarget(client, flags.cwd ? String(flags.cwd) : process.cwd());
    const res = removeFromConfig(readConfig(target.file), id, target.shape);
    if (!res.text) {
      console.log(`no config at ${target.file}; nothing to remove`);
      return 0;
    }
    if (!res.changed) {
      console.log(`"${id}" is not in ${target.file}`);
      return 0;
    }
    writeConfig(target.file, res.text);
    console.log(`removed "${id}" from ${target.file}`);
    return 0;
  }

  if (cmd === "verify") {
    const id = pos[1];
    if (!id) throw new Error("verify needs a recipe id");
    const recipe = requireRecipe(id);
    const values = await gatherValues(recipe, { set: collectSets(argv) });
    const resolved = resolveRecipe(recipe, values);
    warnNode(recipe);
    if (resolved.missing.length) {
      const msg = `missing required input(s): ${resolved.missing.map((m) => m.name).join(", ")} — pass --set NAME=VALUE`;
      if (flags.json) console.log(JSON.stringify({ id, ok: false, error: msg }, null, 2));
      else console.error(`FAIL ${id}: ${msg}`);
      return 2;
    }
    const timeoutMs = flags.timeout ? Number(flags.timeout) : 90000;
    const r = await verifyServer(resolved, { timeoutMs: Number.isFinite(timeoutMs) ? timeoutMs : 90000 });
    if (flags.json) {
      console.log(JSON.stringify({ id, ...r }, null, 2));
    } else if (r.ok) {
      console.log(
        `OK   ${id}: ${r.toolCount} tool${r.toolCount === 1 ? "" : "s"}, ${r.schemaChars.toLocaleString("en-US")} schema chars (~${r.tokensApprox.toLocaleString("en-US")} tokens), ${(r.ms / 1000).toFixed(1)}s`,
      );
      if (r.tools && r.tools.length) console.log(`     tools: ${r.tools.slice(0, 8).join(", ")}${r.tools.length > 8 ? ", …" : ""}`);
      console.log("");
      console.log(afterValueLine("verify"));
    } else {
      console.error(`FAIL ${id} (${(r.ms / 1000).toFixed(1)}s): ${r.error}${r.stderr ? `\n     stderr: ${r.stderr}` : ""}`);
    }
    return r.ok ? 0 : 1;
  }

  if (cmd === "doctor") {
    const res = await diagnose({
      cwd: flags.cwd ? String(flags.cwd) : process.cwd(),
      client: flags.client ? String(flags.client) : null,
      live: !!flags.live,
      timeoutMs: flags.timeout ? Number(flags.timeout) : 60000,
    });
    // --report[=<file>]: the same findings as a JSON file you can attach to a ticket or diff later.
    // default name diag.json in the current directory; relative paths resolve against it.
    let reportFile = null;
    if (flags.report !== undefined) {
      const target = path.resolve(flags.report === true || flags.report === "" ? "diag.json" : String(flags.report));
      try {
        writeFileSync(target, JSON.stringify(res, null, 2) + "\n", "utf8");
      } catch (e) {
        throw new Error(`cannot write the report to ${target}: ${e.code || e.message}`);
      }
      reportFile = target;
    }
    if (flags.json) {
      if (reportFile) console.error(`Report written: ${reportFile}`);
      console.log(JSON.stringify(res, null, 2));
      return res.summary.errors ? 1 : 0;
    }
    const s = res.summary;
    if (reportFile) console.log(`Report written: ${reportFile} (${s.total} finding(s); config paths and env names only, no secret values)`);
    console.log(`agent-stack-deploy doctor ${res.version} — scanned ${s.scanned} config(s), ${s.servers} server entr${s.servers === 1 ? "y" : "ies"}, ${s.total} issue(s)`);
    for (const c of res.clients) if (!c.exists) console.log(`  ${c.client.padEnd(14)} no config at ${c.file}`);
    for (const i of res.issues) {
      console.log(`${i.severity === "error" ? "ERROR" : "WARN "} [${i.client}${i.server ? "/" + i.server : ""}] ${i.code} ${i.message}${i.fixable ? " (auto-fixable)" : ""}`);
    }
    if (res.live) {
      for (const r of res.liveResults) {
        if (r.ok) console.log(`OK    [${r.client}/${r.server}] ${r.toolCount} tools, ${r.schemaChars} schema chars (~${r.tokensApprox} tokens/turn), ${(r.ms / 1000).toFixed(1)}s`);
        else console.log(`FAIL  [${r.client}/${r.server}] ${r.error}`);
      }
    }
    if (!s.total) {
      console.log("No problems found.");
    } else if (s.fixable > 0) {
      // The kit offer appears only when there is something the kit actually fixes.
      console.log(res.kit ? `Auto-fix: node ${path.join(res.kit, "scripts", "fix.mjs")}` : `Auto-fix & more: ${kitLine("cli-doctor")}`);
    }
    return s.errors ? 1 : 0;
  }

  throw new Error(`unknown command "${cmd}" (run: agent-stack-deploy help)`);
}
