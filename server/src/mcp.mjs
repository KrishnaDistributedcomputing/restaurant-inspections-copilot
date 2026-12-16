// JSON-RPC 2.0 handler for the Model Context Protocol (tools only). Used by the HTTP and stdio transports.
import { TOOLS, publicTools } from "./tools.mjs";

export const SERVER_INFO = { name: "dinesafe-toronto", title: "Restaurant Inspections (Toronto DineSafe)", version: "1.1.0" };
const SUPPORTED = ["2025-06-18", "2025-03-26", "2024-11-05"];

const ok = (id, result) => ({ jsonrpc: "2.0", id, result });
const err = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

export function handleRpc(store, msg) {
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return err(msg && msg.id, -32600, "Invalid Request");
  const isNotification = msg.id === undefined || msg.id === null;
  const { id, method, params = {} } = msg;
  switch (method) {
    case "initialize": {
      const v = SUPPORTED.includes(params.protocolVersion) ? params.protocolVersion : SUPPORTED[0];
      return ok(id, {
        protocolVersion: v,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: "Read-only access to Toronto Public Health DineSafe inspection records, plus Ville de Montréal food safety convictions (CC BY 4.0). Tools marked Pro preview are free during the preview. Call tools instead of guessing. Cite the inspection date and status. Contains information licensed under the Open Government Licence \u2013 Toronto."
      });
    }
    case "notifications/initialized":
    case "notifications/cancelled":
      return null;
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, { tools: publicTools() });
    case "tools/call": {
      const tool = TOOLS.find((t) => t.name === params.name);
      if (!tool) return err(id, -32602, "Unknown tool: " + params.name);
      try {
        const data = tool.handler(store, params.arguments || {});
        return ok(id, { content: [{ type: "text", text: JSON.stringify(data, null, 2) }], structuredContent: data, isError: false });
      } catch (e) {
        return ok(id, { content: [{ type: "text", text: "Error: " + e.message }], isError: true });
      }
    }
    default:
      return isNotification ? null : err(id, -32601, "Method not found: " + method);
  }
}

export function handlePayload(store, payload) {
  if (Array.isArray(payload)) {
    const out = payload.map((m) => handleRpc(store, m)).filter(Boolean);
    return out.length ? out : null;
  }
  return handleRpc(store, payload);
}
