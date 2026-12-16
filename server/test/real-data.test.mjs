// Integration tests against the real DineSafe CSV in server/data (run npm run fetch-data first).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { loadStore, DEFAULT_CSV, getStats, searchEstablishments } from "../src/data.mjs";
import { createServer } from "../src/server.mjs";
import { handleRpc } from "../src/mcp.mjs";
import { TOOLS } from "../src/tools.mjs";

const have = existsSync(process.env.DINESAFE_CSV || DEFAULT_CSV);
const store = have ? loadStore() : null;

test("real DineSafe CSV loads with expected shape", { skip: !have && "no data file" }, () => {
  const s = getStats(store);
  assert.ok(s.rows_loaded > 50000, "rows " + s.rows_loaded);
  assert.ok(s.establishments > 5000);
  assert.ok(s.inspections > 20000);
  assert.match(s.latest_inspection_date, /^\d{4}-\d{2}-\d{2}$/);
  for (const k of ["Pass", "Conditional Pass", "Closed"]) assert.ok(s.inspection_status_counts[k] > 0, k);
});

test("every tool is read-only and returns data", { skip: !have && "no data file" }, () => {
  for (const t of TOOLS) assert.equal(t.annotations.readOnlyHint, true, t.name);
  const anyEst = store.establishments.values().next().value;
  const word = anyEst.name.split(/\s+/).find((w) => w.length > 3) || anyEst.name;
  const calls = [
    ["search", { query: word }],
    ["fetch", { id: anyEst.id }],
    ["search_establishments", { query: word }],
    ["get_inspection_history", { establishment_id: anyEst.id }],
    ["list_recent_enforcement", { days: 60 }],
    ["summarize_infractions", { since: "2026-01-01" }],
    ["get_dataset_info", {}]
  ];
  for (const [name, args] of calls) {
    const r = handleRpc(store, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
    assert.equal(r.result.isError, false, name + ": " + r.result.content[0].text);
    assert.ok(r.result.content[0].text.length > 20, name);
  }
});

test("no phone numbers appear in tool output", { skip: !have && "no data file" }, () => {
  const r = searchEstablishments(store, { query: "pizza", limit: 50 });
  const text = JSON.stringify(r);
  assert.ok(!/"phone"/.test(text));
  assert.ok(!/\b416\d{7}\b/.test(text));
});

test("HTTP MCP endpoint: initialize, tools/list, tools/call", { skip: !have && "no data file" }, async () => {
  const server = createServer(store);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = "http://127.0.0.1:" + server.address().port;
  const rpc = async (body) => (await fetch(base + "/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify(body) }));
  try {
    const init = await (await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } })).json();
    assert.equal(init.result.serverInfo.name, "dinesafe-toronto");
    assert.equal((await rpc({ jsonrpc: "2.0", method: "notifications/initialized" })).status, 202);
    const list = await (await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" })).json();
    assert.equal(list.result.tools.length, TOOLS.length);
    const call = await (await rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "list_recent_enforcement", arguments: { status: "Closed", days: 365 } } })).json();
    assert.ok(call.result.structuredContent.total_matches > 0);
    assert.equal(call.result.structuredContent.results[0].status, "Closed");
    const page = await fetch(base + "/");
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Open Government Licence/);
  } finally { server.close(); }
});
