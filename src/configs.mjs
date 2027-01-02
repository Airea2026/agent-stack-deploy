import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

// Client config formats supported in v0.1. Each is a thin shape adapter; the entry itself is always
// { command, args[, env] } built from the same resolved recipe.
export const CLIENTS = {
  claude: { label: "Claude Code (project .mcp.json)", shape: "mcpServers", rel: ".mcp.json" },
  cursor: { label: "Cursor (project .cursor/mcp.json)", shape: "mcpServers", rel: ".cursor/mcp.json" },
  vscode: { label: "VS Code (project .vscode/mcp.json)", shape: "vscode", rel: ".vscode/mcp.json" },
  "claude-desktop": { label: "Claude Desktop (user config)", shape: "mcpServers", abs: claudeDesktopConfigPath },
};

export function claudeDesktopConfigPath() {
  if (process.platform === "win32") {
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    return path.join(appData, "Claude", "claude_desktop_config.json");
  }
  if (process.platform === "darwin") return path.join(os.homedir(), "Library", "Application Support", "Claude", "claude_desktop_config.json");
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "Claude", "claude_desktop_config.json");
}

export function clientTarget(client, cwd = process.cwd()) {
  const def = CLIENTS[client];
  if (!def) throw new Error(`unknown client "${client}" (use one of: ${Object.keys(CLIENTS).join(", ")}, print)`);
  return { client, shape: def.shape, file: typeof def.abs === "function" ? def.abs() : path.join(cwd, def.rel) };
}

export function serverEntry(resolved, shape) {
  const entry = shape === "vscode" ? { type: "stdio", command: resolved.command, args: resolved.args } : { command: resolved.command, args: resolved.args };
  if (resolved.env && Object.keys(resolved.env).length) entry.env = resolved.env;
  return entry;
}

export const rootKey = (shape) => (shape === "vscode" ? "servers" : "mcpServers");

// Merge one server into an existing config JSON without touching other servers or top-level keys.
export function mergeConfig(text, id, entry, shape) {
  let data = {};
  if (text && text.trim()) {
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error("existing config is not valid JSON; refusing to overwrite it");
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("existing config root must be a JSON object");
  }
  const key = rootKey(shape);
  if (!data[key] || typeof data[key] !== "object" || Array.isArray(data[key])) data[key] = {};
  data[key][id] = entry;
  return JSON.stringify(data, null, 2) + "\n";
}

export function removeFromConfig(text, id, shape) {
  if (!text || !text.trim()) return { changed: false, text: null };
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("existing config is not valid JSON; refusing to edit it");
  }
  const key = rootKey(shape);
  if (!data[key] || !(id in data[key])) return { changed: false, text: JSON.stringify(data, null, 2) + "\n" };
  delete data[key][id];
  return { changed: true, text: JSON.stringify(data, null, 2) + "\n" };
}

export function readConfig(file) {
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

// Atomic replace: write a sibling temp file, then rename over the target. A crash or a full disk
// leaves the previous config intact instead of a truncated JSON file the client cannot read.
export function writeConfig(file, text) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  try {
    writeFileSync(tmp, text);
    renameSync(tmp, file);
  } finally {
    if (existsSync(tmp)) {
      try {
        unlinkSync(tmp);
      } catch {
        /* best effort: the target already holds the new text */
      }
    }
  }
}

// Put one server back to its pre-run state: restore the previous entry when there was one,
// otherwise remove the id. The Deploy Kit's up script uses this to roll back a server whose
// handshake failed after the config had already been written.
export function restoreServer(text, id, previousEntry, shape) {
  let data;
  try {
    data = text && text.trim() ? JSON.parse(text) : {};
  } catch {
    throw new Error("existing config is not valid JSON; refusing to edit it");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("existing config root must be a JSON object");
  const key = rootKey(shape);
  if (!data[key] || typeof data[key] !== "object" || Array.isArray(data[key])) data[key] = {};
  if (previousEntry === undefined || previousEntry === null) delete data[key][id];
  else data[key][id] = previousEntry;
  return JSON.stringify(data, null, 2) + "\n";
}
