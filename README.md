# agent-stack-deploy

One command to wire an MCP server into your AI client — and one command to smoke-test it.

- **Zero dependencies.** Single Node.js ≥18 CLI (`deploy.mjs`), no install step needed beyond `git clone` or unzip.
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
agent-stack-deploy doctor [--json]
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

`verify` performed a real `initialize → tools/list` handshake against the six free starter recipes at their pinned versions on 2026-12-31:

| Recipe | Tools | Schema chars | Approx. tokens | Startup |
|---|---|---|---|---|
| `filesystem` | 18 | 22,758 | 5,690 | 6.9s |
| `memory` | 9 | 15,730 | 3,933 | 3.2s |
| `sequential-thinking` | 1 | 2,801 | 700 | 3.4s |
| `everything` | 16 | 25,711 | 6,428 | 8.3s |
| `playwright` | 25 | 21,857 | 5,464 | 7.9s |
| `context7` | 2 | 5,891 | 1,473 | 9.0s |
| **Total** | **71** | **94,748** | **~23,687** | **38.8s** |

Method and caveats (timings include `npx` cold start; tokens ≈ schema chars ÷ 4): <https://dev.to/ai-era/one-command-to-add-an-mcp-server-and-smoke-test-it-71-tools-94748-schema-chars-across-6-servers-5dj1?utm_source=github&utm_medium=referral&utm_campaign=agent-stack-brief&utm_content=deploy-kit-readme>

## Need the rest, offline? Deploy Kit

The paid **Deploy Kit** adds the six integration recipes — `github`, `postgres`, `slack`,
`brave-search`, `firecrawl`, `mcp-remote` — plus `preflight.json` (required inputs per recipe),
the same one-click launchers and offline docs, pre-zipped:

- Free starter zip: <https://agent.pocketsflow.com/agent-stack-deploy-starter?utm_source=github&utm_medium=referral&utm_campaign=agent-stack-brief&utm_content=deploy-kit-readme>
- Deploy Kit ($9): <https://agent.pocketsflow.com/agent-stack-deploy-kit?utm_source=github&utm_medium=referral&utm_campaign=agent-stack-brief&utm_content=deploy-kit-readme>
- Landing page and the daily MCP changelog: <https://airea2026.github.io/agent-stack-brief/deploy-kit.html?utm_source=github&utm_medium=referral&utm_campaign=agent-stack-brief&utm_content=deploy-kit-readme>

The CLI itself is MIT-licensed and stays free here; the paid pack is the offline, pre-assembled
convenience copy.

## Development

```sh
npm test        # unit tests, no network required
npm run pack    # builds dist/agent-stack-deploy-starter.zip and dist/agent-stack-deploy-kit.zip
```

Adding a recipe: drop a JSON file in `recipes/`, keep `tier` (`free` or `pro`) and a complete
`credit` block (authors, license, repo). The test-suite fails on missing credits or unknown tiers.

## License

MIT for this repository's own code and docs — see [LICENSE](LICENSE). Upstream servers keep their
own licenses; see [CREDITS.md](CREDITS.md).
