# agent-stack-deploy

One command to wire an MCP server into your AI client — and one command to smoke-test it.

- **Zero dependencies.** Single Node.js CLI (`deploy.mjs`), Node ≥22 — tested on Node 22.23.4 on Windows 11 and Ubuntu 22.04 (WSL2). No install step needed beyond `git clone` or unzip.
- **Data-driven recipes.** Each server is a small JSON file: official npm package, pinned version, required inputs, upstream credit.
- **No bundled third-party code.** Recipes only point at the official package; `npx` fetches it from npm at run time. Copyright stays with the original authors — see [CREDITS.md](CREDITS.md).
- **Honest smoke test.** `verify` performs a real MCP `initialize → tools/list` handshake and reports tool count, schema size and startup time.

## Quick start (free starter recipes)

Published on npm — no clone needed:

```sh
npx agent-stack-deploy list
npx agent-stack-deploy add filesystem --client=claude --set dirs=.
npx agent-stack-deploy verify filesystem --set dirs=.
```

Or run from a local clone:

```sh
git clone https://github.com/Airea2026/agent-stack-deploy.git
cd agent-stack-deploy

node deploy.mjs list                     # 6 free recipes
node deploy.mjs add filesystem --client=claude --set dirs=.
node deploy.mjs verify filesystem --set dirs=.
```

Windows users can double-click `deploy.cmd` (or run `deploy.cmd list`); macOS / Linux can use `./deploy.sh` or `./deploy.command`.

Supported clients for `--client=`:

| Value | Config file touched |
|---|---|
| `claude` | `.mcp.json` (Claude Code, project scope) |
| `cursor` | `.cursor/mcp.json` |
| `vscode` | `.vscode/mcp.json` (stdio entry format) |
| `claude-desktop` | Claude Desktop user config |
| `print` | nothing — prints the JSON entry |

Merging is non-destructive: other servers and top-level keys in your config are preserved.

## Commands

```text
agent-stack-deploy list [--tier=free|pro] [--json]
agent-stack-deploy add <recipe> --client=<claude|cursor|vscode|claude-desktop|print> [--cwd=<dir>] [--set=NAME=VALUE ...]
agent-stack-deploy remove <recipe> --client=<client> [--cwd=<dir>]
agent-stack-deploy verify <recipe> [--set=NAME=VALUE ...] [--timeout=90000] [--json]
agent-stack-deploy doctor [--client=<name>] [--cwd=<dir>] [--live] [--json] [--report=<file>]
agent-stack-deploy mcp
```

`agent-deploy` is a short alias for the same binary.

### Use it as an MCP server

The CLI is also a stdio MCP server, so an AI client can look up recipes, smoke-test a server
and get the exact config entry to add — without leaving the chat:

```json
{
  "mcpServers": {
    "agent-stack-deploy": { "command": "npx", "args": ["-y", "agent-stack-deploy", "mcp"] }
  }
}
```

Tools: `list_servers`, `get_server`, `verify_server` (runs the real handshake and returns tool
count, schema size and startup time), `plan_add_server` (returns the entry and target file;
it never writes your config — you run `add` yourself).

Required inputs are never guessed: pass them with `--set NAME=VALUE` (or answer the prompt when
running in an interactive terminal). Secrets stay in your local config file; nothing is uploaded.

## Find problems first: `doctor` (free)

`doctor` reads the client config files on your machine and reports what is wrong with your MCP
setup — read-only, offline, no telemetry, no config file is changed:

```sh
npx agent-stack-deploy doctor            # config checks per client
npx agent-stack-deploy doctor --live     # also runs the real initialize/tools/list handshake
npx agent-stack-deploy doctor --json     # machine-readable report (mcp-health style)
npx agent-stack-deploy doctor --report=diag.json   # save the findings to a file (default diag.json)
```

`--report` writes the same JSON as `--json` to a file so it can be attached to an issue or
diffed later: config paths, issue codes and env var names only — never an env value or token.
Combine with `--live` to include the handshake results (tool count, schema chars, tokens/turn, ms).

What it checks:

- invalid JSON or a non-object root in `.mcp.json` / `.cursor/mcp.json` / `.vscode/mcp.json` / Claude Desktop config
- servers written under the wrong key for that client (e.g. `mcpServers` in a VS Code config, which VS Code ignores)
- entries missing `command` or `args`
- a recipe's required env var missing from the entry — the usual cause of a server that "just exits"
- packages that are not pinned to a version
- duplicate entries (same command, args and env under two names)
- with `--live`: every configured server, with tool count, schema size, ≈ tokens per turn and startup time

Findings that are purely mechanical (wrong root key, duplicates, unpinned package on a known
recipe) are marked `auto-fixable`. The free CLI reports them; the paid Deploy Kit's
`kit/scripts/fix.mjs` repairs them, backs up the file first and re-verifies. If `doctor` finds
nothing, it prints `No problems found.` and nothing else.

## Free starter recipes

| Recipe | What it does | Needs |
|---|---|---|
| `filesystem` | Read/search/edit files in directories you allow | allowed directory paths |
| `memory` | Persistent knowledge-graph memory | optional JSON path |
| `sequential-thinking` | Step-by-step reasoning scratchpad | — |
| `everything` | Reference server for client smoke tests | — |
| `playwright` | Real browser control via accessibility trees | — |
| `context7` | Up-to-date library docs | optional API key |

## What the smoke test measured (Node 22, Windows)

`verify` performed a real `initialize → tools/list` handshake against the six free starter recipes at their pinned versions on 2027-01-02:

| Recipe | Tools | Schema chars | Approx. tokens | Startup |
|---|---|---|---|---|
| `filesystem` | 18 | 23,606 | 5,902 | 5.0s |
| `memory` | 9 | 15,730 | 3,933 | 3.6s |
| `sequential-thinking` | 1 | 2,801 | 700 | 2.2s |
| `everything` | 16 | 25,711 | 6,428 | 2.2s |
| `playwright` | 25 | 21,857 | 5,464 | 2.1s |
| `context7` | 2 | 6,124 | 1,531 | 7.7s |
| **Total** | **71** | **95,829** | **~23,958** | **22.8s** |

Method and caveats (timings include `npx` cold start; tokens ≈ schema chars ÷ 4): <https://dev.to/ai-era/one-command-to-add-an-mcp-server-and-smoke-test-it-71-tools-94748-schema-chars-across-6-servers-5dj1?utm_source=github&utm_medium=referral&utm_campaign=agent-stack-brief&utm_content=deploy-kit-readme>

### Node versions the starter servers declare

Taken from the npm `engines` field of each pinned version on 2027-01-02 (also mirrored in each
recipe's `node` field; `add` and `verify` print a warning when your Node is below it):

| Recipe | Upstream `engines.node` | Measured on Node 22.23.4 |
|---|---|---|
| `filesystem`, `memory`, `sequential-thinking`, `everything` | `>=24` | handshake OK (below declared range) |
| `playwright` | `>=20` | handshake OK |
| `context7` | `>=20.18.1` | handshake OK |

Read the last column as what we observed, not as a support promise: the four `@modelcontextprotocol`
reference servers declare Node ≥24, so on Node 22 they run outside their declared range. Use Node 24
if you want to stay inside it. Those four packages are also mid-transition from MIT to Apache-2.0
(their `LICENSE` file is the authority — see [CREDITS.md](CREDITS.md)).

## Need the rest? Deploy Kit

The free npm package ships the six starter recipes and the diagnosis. The paid **Deploy Kit** ($9)
is the done-for-you part — with a **14-day refund, no questions asked**, and support through a
public GitHub issue titled `support:` (first reply within 48 hours:
<https://github.com/Airea2026/agent-stack-brief/issues/new?labels=support&title=support%3A%20>):

- the five **integration recipes** — `postgres`, `slack`, `brave-search`, `firecrawl`,
  `mcp-remote` — which do not ship in this repository or in the npm package.
  GitHub's official MCP server is remote (`https://api.githubcopilot.com/mcp/`, OAuth) and is
  bridged with the `mcp-remote` recipe, not with a local package;
- **`kit/SOLUTIONS.md`** — a detailed solution per integration: what it gives your agent, what
  you are missing, where to get it, the exact command, how to verify and troubleshooting;
- **`kit/scripts/preflight.mjs`** — one-click "what am I missing?": checks every recipe's required
  inputs against your environment / `--set` values and prints `READY` or `MISSING` with where to
  obtain each value (read-only, values never printed, `--json`);
- **`kit/scripts/up.mjs`** — one command to prefetch every package, write all chosen servers into
  your client config in one go (with a backup) and verify each with a real handshake;
- **`kit/scripts/fix.mjs`** — reads the `doctor` findings and repairs the auto-fixable ones
  (wrong root key, duplicate entries, unpinned known recipe), backing up the file first;
- `preflight.json` (required inputs per recipe, with how-to-obtain hints) and offline docs.

Links:

- Free starter zip: <https://agent.pocketsflow.com/agent-stack-deploy-starter?utm_source=github&utm_medium=referral&utm_campaign=agent-stack-brief&utm_content=deploy-kit-readme>
- Deploy Kit ($9): <https://agent.pocketsflow.com/agent-stack-deploy-kit?utm_source=github&utm_medium=referral&utm_campaign=agent-stack-brief&utm_content=deploy-kit-readme>
- Landing page and the daily MCP changelog: <https://airea2026.github.io/agent-stack-brief/deploy-kit.html?utm_source=github&utm_medium=referral&utm_campaign=agent-stack-brief&utm_content=deploy-kit-readme>

The CLI code in this repository stays MIT-licensed. The kit's own scripts (`preflight.mjs`,
`up.mjs`, `fix.mjs`) and `SOLUTIONS.md`
are proprietary to Airea2026; the recipes are JSON metadata that credit each upstream project and
never bundle upstream code. The kit scripts point the CLI at the kit folder with
`AGENT_STACK_KIT=<kit folder>`; without that folder the CLI lists and installs only the free six.

## Development

```sh
npm test        # unit tests, no network required
npm run pack    # builds dist/agent-stack-deploy-starter.zip (free starter only)

# reproducible onboarding stopwatch (network; uses its own temp npm cache, not your global one).
# From a clone, point --kit at an unzipped Deploy Kit; inside an unzipped pack, use --kit=. :
npm run time:onboarding -- --repeats=3 --kit=<unzipped Deploy Kit root>

# new-user simulation (network): an empty folder, only the documented commands — npx doctor /
# add / verify / doctor --report, then (with --kit) the pack's preflight, up.mjs and doctor:
npm run test:newuser -- --kit=<unzipped Deploy Kit root>
```

`scripts/time-onboarding.mjs` times the same servers three ways — by hand (`npm view` → write
`.mcp.json` → handshake), this CLI (`add` + `verify`), and the Deploy Kit's `up.mjs` — in fresh
project folders with an empty npm cache for the cold run. The manual column assumes you already
know the exact package, pinned version and flags, so treat it as a lower bound.

Adding a recipe to the public package: drop a JSON file in `recipes/` with `tier: "free"` and a
complete `credit` block (authors, license, repo). Pro recipes belong to the Deploy Kit and live
outside this repository; the test-suite fails if a pro recipe is shipped here, on missing credits
or unknown tiers.

## License

MIT for this repository's own code and docs — see [LICENSE](LICENSE). Upstream servers keep their
own licenses; see [CREDITS.md](CREDITS.md). The paid Deploy Kit's scripts are licensed separately
(proprietary, © Airea2026) — the kit ships its own `kit/KIT-LICENSE.txt`.
