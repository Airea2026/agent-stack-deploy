# Credits and upstream licenses

`agent-stack-deploy` contains **only** our own CLI code and JSON recipes. It does **not** bundle,
modify or redistribute any third-party server code, binaries or documentation. Each recipe records
the official npm package and version; `npx` downloads it from the public registry at run time.

Copyright in every server listed below remains with its original authors. The five integration recipes (postgres, slack, brave-search, firecrawl, mcp-remote) ship only inside the paid Deploy Kit and are credited in `kit/CREDITS-KIT.md`. GitHub's official MCP server is remote (no npm package is shipped) and is reached through `mcp-remote`; it is not bundled here. Names and repository
links are used only to identify the upstream project. Read each upstream license before production
use; where an upstream license is stricter than this repository's MIT license, the upstream license
governs that server.

| Recipe | npm package | Upstream project | Authors | License |
|---|---|---|---|---|
| filesystem | `@modelcontextprotocol/server-filesystem@3.0.0` | [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) | Anthropic and MCP contributors | MIT → Apache-2.0 transition (see upstream LICENSE) |
| memory | `@modelcontextprotocol/server-memory@2.2.5` | [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) | Anthropic and MCP contributors | MIT → Apache-2.0 transition (see upstream LICENSE) |
| sequential-thinking | `@modelcontextprotocol/server-sequential-thinking@2.2.2` | [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) | Anthropic and MCP contributors | MIT → Apache-2.0 transition (see upstream LICENSE) |
| everything | `@modelcontextprotocol/server-everything@2.5.1` | [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) | Anthropic and MCP contributors | MIT → Apache-2.0 transition (see upstream LICENSE) |
| playwright | `@playwright/mcp@0.0.88` | [microsoft/playwright-mcp](https://github.com/microsoft/playwright-mcp) | Microsoft Playwright team | Apache-2.0 |
| context7 | `@upstash/context7-mcp@4.9.22` | [upstash/context7](https://github.com/upstash/context7) | Upstash | MIT |

License column checked against the npm registry and each package's `LICENSE` file on 2027-01-02:
`playwright`, `context7` and the paid kit's five packages declare MIT / Apache-2.0 as listed; the
four `@modelcontextprotocol` reference servers are in a transition from MIT to Apache-2.0 (new
contributions Apache-2.0; pre-consent MIT contributions stay MIT) and their npm `license` field
says `SEE LICENSE IN LICENSE`. Read the upstream `LICENSE` before redistribution — nothing from
these packages is bundled here.

Model Context Protocol, Claude, Cursor, VS Code, GitHub, Slack, Brave, Firecrawl, Context7,
Playwright and PostgreSQL are trademarks of their respective owners. This project is not endorsed
by or affiliated with any of them.

If you are an upstream author and want a recipe changed or removed, open an issue in this
repository and it will be handled.
