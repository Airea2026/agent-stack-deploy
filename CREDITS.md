# Credits and upstream licenses

`agent-stack-deploy` contains **only** our own CLI code and JSON recipes. It does **not** bundle,
modify or redistribute any third-party server code, binaries or documentation. Each recipe records
the official npm package and version; `npx` downloads it from the public registry at run time.

Copyright in every server listed below remains with its original authors. Names and repository
links are used only to identify the upstream project. Read each upstream license before production
use; where an upstream license is stricter than this repository's MIT license, the upstream license
governs that server.

| Recipe | npm package | Upstream project | Authors | License |
|---|---|---|---|---|
| filesystem | `@modelcontextprotocol/server-filesystem@2.6.0` | [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) | Anthropic and MCP contributors | MIT (see upstream LICENSE) |
| memory | `@modelcontextprotocol/server-memory@2.2.4` | [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) | Anthropic and MCP contributors | MIT (see upstream LICENSE) |
| sequential-thinking | `@modelcontextprotocol/server-sequential-thinking@2.2.2` | [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) | Anthropic and MCP contributors | MIT (see upstream LICENSE) |
| everything | `@modelcontextprotocol/server-everything@2.5.1` | [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) | Anthropic and MCP contributors | MIT (see upstream LICENSE) |
| playwright | `@playwright/mcp@0.0.88` | [microsoft/playwright-mcp](https://github.com/microsoft/playwright-mcp) | Microsoft Playwright team | Apache-2.0 |
| context7 | `@upstash/context7-mcp@4.9.21` | [upstash/context7](https://github.com/upstash/context7) | Upstash | MIT |
| mcp-remote | `mcp-remote@0.21.1` | [geelen/mcp-remote](https://github.com/geelen/mcp-remote) | Glen Maddern and contributors | MIT |
| firecrawl | `firecrawl-mcp@3.47.0` | [firecrawl/firecrawl-mcp-server](https://github.com/firecrawl/firecrawl-mcp-server) | Firecrawl | MIT |
| github | `@modelcontextprotocol/server-github@2025.4.8` | [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) | Anthropic and MCP contributors | MIT |
| postgres | `@modelcontextprotocol/server-postgres@0.6.2` | [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) | Anthropic and MCP contributors | MIT |
| brave-search | `@modelcontextprotocol/server-brave-search@0.6.2` | [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) | Anthropic and MCP contributors | MIT |
| slack | `@modelcontextprotocol/server-slack@2025.4.25` | [modelcontextprotocol/servers](https://github.com/modelcontextprotocol/servers) | Anthropic and MCP contributors | MIT |

Model Context Protocol, Claude, Cursor, VS Code, GitHub, Slack, Brave, Firecrawl, Context7,
Playwright and PostgreSQL are trademarks of their respective owners. This project is not endorsed
by or affiliated with any of them.

If you are an upstream author and want a recipe changed or removed, open an issue in this
repository and it will be handled.
