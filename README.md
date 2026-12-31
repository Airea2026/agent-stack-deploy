# agent-stack-deploy

One command to wire an MCP server into your AI client — and one command to smoke-test it.

- **Zero dependencies.** Single Node.js ≥18 CLI (`deploy.mjs`), no install step needed beyond `git clone` or unzip.
- **Data-driven recipes.** Each server is a small JSON file: official npm package, pinned version, required inputs, upstream credit.
- **No bundled third-party code.** Recipes only point at the official package; `npx` fetches it from npm at run time. Copyright stays with the original authors — see [CREDITS.md](CREDITS.md).
- **Honest smoke test.** `verify` performs a real MCP `initialize → tools/list` handshake and reports tool count, schema size and startup time.

## Quick start (free starter recipes)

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
agent-deploy list [--tier=free|pro] [--json]
agent-deploy add <recipe> --client=<claude|cursor|vscode|claude-desktop|print> [--cwd=<dir>] [--set=NAME=VALUE ...]
agent-deploy remove <recipe> --client=<client> [--cwd=<dir>]
agent-deploy verify <recipe> [--set=NAME=VALUE ...] [--timeout=90000] [--json]
agent-deploy doctor [--json]
```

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
