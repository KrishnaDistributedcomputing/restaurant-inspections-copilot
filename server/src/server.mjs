// HTTP server: MCP (Streamable HTTP, JSON responses) at /mcp, REST helpers at /api, browser demo at /.
import http from "node:http";
import { readFile } from "node:fs/promises";
import { join, dirname, extname, normalize as pnorm } from "node:path";
import { fileURLToPath } from "node:url";
import { loadStore, getStats } from "./data.mjs";
import { handlePayload, SERVER_INFO } from "./mcp.mjs";

const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };

function send(res, status, body, type = "application/json; charset=utf-8", extra = {}) {
  res.writeHead(status, { "Content-Type": type, "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", ...extra });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req, limit = 1_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (c) => { size += c.length; if (size > limit) { reject(new Error("Body too large")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export function createServer(store) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    try {
      if (req.method === "OPTIONS") return send(res, 204, "");
      if (url.pathname === "/mcp" || url.pathname === "/api/mcp") {
        if (req.method === "GET") return send(res, 405, { error: "This server does not open an SSE stream. POST JSON-RPC messages." }, undefined, { Allow: "POST" });
        if (req.method === "DELETE") return send(res, 200, "");
        if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
        let payload;
        try { payload = JSON.parse(await readBody(req)); } catch { return send(res, 400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); }
        const out = handlePayload(store, payload);
        if (!out) return send(res, 202, "");
        return send(res, 200, out);
      }
      if (url.pathname === "/healthz") return send(res, 200, { ok: true, server: SERVER_INFO, rows_loaded: store.rows });
      if (url.pathname === "/api/stats") return send(res, 200, getStats(store));
      // static files
      let p = url.pathname === "/" ? "/index.html" : url.pathname;
      const file = pnorm(join(PUBLIC_DIR, p));
      if (!file.startsWith(PUBLIC_DIR)) return send(res, 403, { error: "Forbidden" });
      try {
        const buf = await readFile(file);
        return send(res, 200, buf, TYPES[extname(file)] || "application/octet-stream");
      } catch { return send(res, 404, { error: "Not found" }); }
    } catch (e) {
      return send(res, 500, { error: e.message });
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT || 3102);
  const host = process.env.HOST || "127.0.0.1";
  console.log("Loading DineSafe data...");
  const store = loadStore();
  const s = getStats(store);
  console.log("Loaded " + s.rows_loaded + " rows, " + s.establishments + " establishments, " + s.inspections + " inspections (" + s.earliest_inspection_date + " to " + s.latest_inspection_date + ") in " + store.loadMs + " ms");
  createServer(store).listen(port, host, () => {
    console.log("Demo:       http://localhost:" + port + "/");
    console.log("MCP server: http://localhost:" + port + "/mcp");
  });
}
