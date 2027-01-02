# Changelog — agent-stack-deploy

All notable changes to the `agent-stack-deploy` CLI (npm package, `agent-deploy` alias) are
documented here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning:
SemVer. Dates are the UTC publication dates on npm. The paid Deploy Kit keeps its own record in
`kit/CHANGELOG.md`.

## [0.6.1] - 2027-01-02

### Changed
- Official site and store moved to the brand domains: every link the CLI prints now points at
  `https://aieras.cc/` (daily brief, updates page) and `https://age.aieras.cc/<slug>` (Support & Kit,
  Deploy Kit, starter zip). Neutral UTM tags are unchanged. No command behaviour changed.
- `package.json` homepage and `server.json` websiteUrl follow the same single source (`src/links.mjs`).

## [0.6.0] - 2027-01-02

### Added
- `scripts/newuser-sim.mjs` (`npm run test:newuser [-- --kit=<unzipped pack>]`): the release check
  that runs only the documented commands from an empty folder with its own empty npm cache —
  `npx agent-stack-deploy@0.6.0 --version / doctor / add filesystem --client=claude --set dirs=. /
  verify filesystem --set dirs=. / doctor --live --report=diag.json`, then the pack's
  `preflight.mjs --json`, `up.mjs --only=memory,context7 --cwd=<fresh dir> --yes` and
  `doctor --live --json`. Inherited API keys are stripped; `--json`/`--save=<file>` export the
  per-step timings; exit 1 on the first failed step.

### Changed
- Storefront reopened with v0.6.0: `STORE_OPEN = true` — the after-value line, the kit offer and
  the unknown-recipe hint link the store again with their neutral UTM tags and quote the real
  prices (they pointed at the status page while sales were paused).
- README: the Deploy Kit section states the terms (14-day refund, no questions asked; first
  reply within 48 hours to a `support:` GitHub issue) and documents `npm run test:newuser`.

## [0.5.3] - 2027-01-02

### Added
- `scripts/time-onboarding.mjs` (`npm run time:onboarding`): reproducible stopwatch for onboarding.
  It times the same servers three ways — by hand (`npm view` → write `.mcp.json` → handshake),
  free CLI (`add` + `verify`), and the Deploy Kit's `up.mjs` one command — in fresh project
  folders, each mode with its own empty npm cache (run 1 cold, runs 2–3 warm). `--kit=<root>`
  enables the two kit modes; `--json` / `--save=<file>` export the samples. Needs network; never
  touches your global npm cache. The numbers it produced on 2027-01-02 are published in the Deploy
  Kit README and on the Deploy Kit page with their method and limits.

## [0.5.2] - 2027-01-02

Found by a hostile re-check of what the CLI claims, against npm metadata and a second OS.

### Fixed
- Windows handshake for `command: "node"` servers: `verify` / `doctor --live` rewrote `node` to
  `node.cmd`, which does not exist (only npm/npx ship .cmd shims), so a working server failed its
  handshake. Only `npx` and `npm` are rewritten now; regression test with a stdio fixture server.
- `writeConfig` is atomic (temp file in the same folder + rename): a crash or full disk can no
  longer leave a truncated client config behind.
- Runtime claims match npm: each free recipe carries the `node` range its pinned version declares
  (`filesystem`, `memory`, `sequential-thinking`, `everything` >=24; `playwright` >=20;
  `context7` >=20.18.1). `add` and `verify` print a warning on stderr when the running Node is
  below it, keeping `--print` / `--json` stdout clean. `engines.node` is now `>=22`: 22.23.4 is
  what was tested, on Windows 11 and Ubuntu 22.04 (the CLI test suite passes on both).
- Credits checked against npm and each tarball's LICENSE file: the four `@modelcontextprotocol`
  reference servers are mid-transition from MIT to Apache-2.0 (npm `license`: SEE LICENSE IN
  LICENSE), not plain MIT.

### Added
- `restoreServer()` in `src/configs.mjs`: put one server back to its pre-run state (previous
  entry, or removed) — used by the Deploy Kit's `up.mjs` rollback.

## [0.5.1] - 2027-01-02

### Added
- `doctor --report[=<file>]` writes the full diagnosis as JSON (default `diag.json` in the current
  directory): clients, issues with `code`/`severity`/`fixable`, `--live` handshake results and the
  summary. Config paths and env var names only — never an env value or token — so the file can be
  attached to an issue. `--json --report=<file>` keeps stdout pure JSON and logs the path to stderr.

### Changed
- Store links in CLI output respect the closed storefront. While the Deploy Kit is paused
  (`STORE_OPEN = false` in `src/links.mjs`, the single switch), the kit offer, the after-value line
  and the unknown-recipe hint point at the status page (`/updates.html`) with the same neutral UTM
  instead of a checkout that returns 404, and no price is quoted. `$9` / `support from $1` return
  when the store reopens and the flag flips.

## [0.5.0] - 2027-01-01

### Added
- `list` names the Deploy Kit integration recipes when the kit is not installed
  (`In the Deploy Kit (not in the free starter): …`).
- Unknown-recipe errors say where a recipe lives: pro ids point to the Deploy Kit, remote-only ids
  (`github`) explain that the official server is remote and point to `mcp-remote`, anything else
  keeps the plain `unknown recipe "<id>"` message.
- `FREE_RECIPE_IDS` / `PRO_RECIPE_IDS` exported from `src/recipes.mjs` as the single free/pro boundary.

### Changed
- Free starter pins refreshed: `filesystem` 2.6.0 → 3.0.0, `memory` 2.2.4 → 2.2.5,
  `context7` 4.9.21 → 4.9.22. README measurements re-run 2027-01-02 (71 tools, 95,829 schema chars,
  ~23,958 tokens, 22.8 s total for the six free recipes).
- `CREDITS.md` updated for the new pins and for the five integration recipes (postgres via DBHub,
  slack, brave-search, firecrawl, mcp-remote).

### Removed
- The `github` recipe: `@modelcontextprotocol/server-github` is archived upstream.

## [0.4.0] - 2026-12-31

### Added
- Kit-only integration recipes, loaded when `AGENT_STACK_KIT` points at an unpacked kit.
- `mcp-remote` recipe for bridging remote MCP servers into stdio-only clients.
- Kit offer copy aligned with `SOLUTIONS.md` and the three one-click scripts (preflight, fix, up).

## [0.3.0] - 2026-12-31

### Added
- `doctor`: read-only diagnosis of the client config files (wrong root key, invalid JSON, missing
  `command`/`args`, missing required inputs, duplicate entries, unpinned packages); `--live` runs
  real `initialize → tools/list` handshakes; `--json` for machine-readable output.
- npm package ships the free starter recipes only; integration recipes live in the paid kit.

## [0.2.0] - 2026-12-31

### Added
- `mcp`: run as a stdio MCP server with the tools `list_servers`, `get_server`, `verify_server`
  and `plan_add_server`.
- Tracked support/kit link printed after a value-delivering command.

## [0.1.1] - 2026-12-31

### Fixed
- Primary CLI name `agent-stack-deploy` in help and README; npm bin alias so `npx agent-stack-deploy` resolves.

## [0.1.0] - 2026-12-31

### Added
- First release: `list`, `add`, `remove` and a real `verify` handshake (tool count, schema chars,
  approximate tokens, startup time) for the free starter recipes.
- Non-destructive merge into `.mcp.json` (Claude Code), `.cursor/mcp.json`,
  `.vscode/mcp.json` and Claude Desktop, plus `--client=print`.
