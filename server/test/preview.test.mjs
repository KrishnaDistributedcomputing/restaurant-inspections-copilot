// Pro preview tools against the real DineSafe and Montréal files (run npm run fetch-data first).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { loadStore, DEFAULT_CSV, normalize } from "../src/data.mjs";
import { handleRpc } from "../src/mcp.mjs";
import { TOOLS } from "../src/tools.mjs";
import { MONTREAL_CSV } from "../src/preview.mjs";
import { csvToObjects } from "../src/csv.mjs";

const have = existsSync(process.env.DINESAFE_CSV || DEFAULT_CSV);
const haveMtl = existsSync(MONTREAL_CSV);
const store = have ? loadStore() : null;
const call = (name, args) => {
  const r = handleRpc(store, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
  assert.equal(r.result.isError, false, name + ": " + r.result.content?.[0]?.text);
  return r.result.structuredContent;
};

test("every tool has a human-readable title and readOnlyHint in tools/list", { skip: !have && "no data file" }, () => {
  const r = handleRpc(store, { jsonrpc: "2.0", id: 1, method: "tools/list" });
  assert.equal(r.result.tools.length, 10);
  for (const t of r.result.tools) {
    assert.ok(t.title && t.title.length > 3, t.name);
    assert.equal(t.annotations.title, t.title, t.name);
    assert.equal(t.annotations.readOnlyHint, true, t.name);
    assert.equal(t.handler, undefined);
  }
});

test("operator_summary groups every matching location and explains the score", { skip: !have && "no data file" }, () => {
  const o = call("operator_summary", { query: "tim hortons", limit: 5 });
  const expected = [...store.establishments.values()].filter((e) => { const n = " " + normalize(e.name) + " "; return n.includes(" tim") && n.includes(" hortons"); }).length;
  assert.equal(o.locations, expected);
  assert.equal(o.ranked_locations.length, 5);
  assert.ok(o.ranked_locations[0].risk_score >= o.ranked_locations[4].risk_score);
  assert.equal(Object.values(o.latest_status_counts).reduce((a, b) => a + b, 0), o.locations);
  assert.match(o.risk_score_method, /not a Toronto Public Health rating/);
  assert.equal(o.tier, "Pro preview (free during preview)");
});

test("inspection_alerts finds the same results as list_recent_enforcement", { skip: !have && "no data file" }, () => {
  const since = "2026-11-01";
  const a = call("inspection_alerts", { since, limit: 200 });
  const e = call("list_recent_enforcement", { since, limit: 200 });
  assert.equal(a.total_alerts, e.total_matches);
  for (const x of a.alerts) { assert.ok(x.inspection_date >= since); assert.ok(["Conditional Pass", "Closed"].includes(x.status)); }
  const id = a.alerts[0].establishment_id;
  const w = call("inspection_alerts", { since, establishment_ids: [id, "not-an-id"] });
  assert.ok(w.watchlist[0].alerts >= 1);
  assert.deepEqual(w.not_found, ["not-an-id"]);
  const bad = handleRpc(store, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "inspection_alerts", arguments: {} } });
  assert.equal(bad.result.isError, true);
});

test("montreal_food_convictions matches the raw Ville de Montréal file", { skip: (!have || !haveMtl) && "no data file" }, () => {
  const raw = csvToObjects(readFileSync(MONTREAL_CSV, "utf8")).records;
  const m = call("montreal_food_convictions", { since: "2026-01-01", limit: 200 });
  const expected = raw.filter((r) => r.date_jugement >= "20260101").length;
  assert.equal(m.total_convictions, expected);
  const one = m.establishments[0].cases[0];
  const row = raw.find((r) => r.id_poursuite === one.case_id);
  assert.equal(one.fine, Number(row.montant));
  assert.match(m.what_this_is, /Convictions only/);
  assert.match(m.attribution, /CC BY 4.0/);
  assert.ok(!JSON.stringify(m).includes("proprietaire"));
});
