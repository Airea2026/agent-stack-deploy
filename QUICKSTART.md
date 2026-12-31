# Quick start (offline pack)

1. Install Node.js 18 or newer (`node --version`).
2. Unzip this folder anywhere.

Windows:

```bat
deploy.cmd list
deploy.cmd add filesystem --client=claude --set dirs=.
deploy.cmd verify filesystem --set dirs=.
```

macOS / Linux:

```sh
./deploy.sh list
./deploy.sh add filesystem --client=claude --set dirs=.
./deploy.sh verify filesystem --set dirs=.
```

Notes
- `--client=claude` writes `.mcp.json` in the current directory; add `--cwd=path` to target another folder.
- Secrets (tokens, API keys) are written only to your local client config. Nothing is uploaded.
- `verify` downloads the official package with `npx` the first time, so the first run is slower.
- Upstream servers are not included in this pack; each recipe lists its package and credit, see CREDITS.md.
