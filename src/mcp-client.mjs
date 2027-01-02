import { spawn, spawnSync } from "node:child_process";
import { VERSION } from "./version.mjs";

// Minimal stdio MCP client: initialize -> notifications/initialized -> tools/list.
// Zero dependencies; only measures what the server actually returns.
export function verifyServer(spec, { timeoutMs = 90000, cwd } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const env = { ...process.env, ...(spec.env || {}) };
    const win = process.platform === "win32";
    const baseCmd = String(spec.command || "");
    // On Windows npm/npx are batch shims (npx.cmd), but node itself is node.exe — appending .cmd
    // to "node" made spawn look for a file that does not exist. Only the two shims are rewritten.
    const command = win && /^(npx|npm)$/.test(baseCmd) ? `${baseCmd}.cmd` : baseCmd;
    const args = (spec.args || []).map((a) => (win && /\s/.test(String(a)) ? `"${a}"` : String(a)));
    let child;
    try {
      child = spawn(command, args, { cwd, env, stdio: ["pipe", "pipe", "pipe"], shell: win, windowsHide: true });
    } catch (err) {
      return resolve({ ok: false, error: err.message, ms: Date.now() - started });
    }

    let buf = "";
    let stderr = "";
    let done = false;
    let initResult = null;

    const finish = (err, extra = {}) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        child.stdin.end();
      } catch {
        /* already closed */
      }
      // On Windows the server runs under cmd.exe; killing only cmd.exe would orphan the node
      // grandchild and keep pipes open, so terminate the whole process tree.
      try {
        if (win && child.pid) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
        else child.kill("SIGTERM");
      } catch {
        /* already gone */
      }
      try {
        child.stdout?.destroy();
        child.stderr?.destroy();
        child.unref();
      } catch {
        /* ignore */
      }
      const ms = Date.now() - started;
      if (err) resolve({ ok: false, error: err.message || String(err), ms, stderr: stderr.trim().split("\n").slice(-3).join(" | ") });
      else resolve({ ok: true, ms, ...extra });
    };

    const timer = setTimeout(() => finish(new Error(`timed out after ${Math.round(timeoutMs / 1000)}s`)), timeoutMs);

    const send = (obj) => {
      try {
        child.stdin.write(JSON.stringify(obj) + "\n");
      } catch (err) {
        finish(err);
      }
    };

    child.on("error", (err) => finish(new Error(`spawn failed: ${err.message}`)));
    child.on("exit", (code, signal) => {
      if (!done) finish(new Error(`server exited before answering (code=${code}, signal=${signal || "none"})`));
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString("utf8");
      if (stderr.length > 8000) stderr = stderr.slice(-4000);
    });
    child.stdout.on("data", (chunk) => {
      buf += chunk.toString("utf8");
      let idx;
      while ((idx = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line) continue;
        let msg;
        try {
          msg = JSON.parse(line);
        } catch {
          continue;
        }
        if (msg.id === 1 && !initResult) {
          if (msg.error) return finish(new Error(`initialize failed: ${msg.error.message || JSON.stringify(msg.error)}`));
          initResult = msg.result || {};
          send({ jsonrpc: "2.0", method: "notifications/initialized", params: {} });
          send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
        } else if (msg.id === 2 && initResult) {
          if (msg.error) return finish(new Error(`tools/list failed: ${msg.error.message || JSON.stringify(msg.error)}`));
          const tools = (msg.result && msg.result.tools) || [];
          const schemaChars = JSON.stringify(tools).length;
          finish(null, {
            toolCount: tools.length,
            tools: tools.map((t) => t && t.name).filter(Boolean),
            schemaChars,
            tokensApprox: Math.round(schemaChars / 4),
            serverInfo: initResult.serverInfo || null,
            protocolVersion: initResult.protocolVersion || null,
          });
        }
      }
    });

    send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "agent-stack-deploy", version: VERSION },
      },
    });
  });
}
