// Browser demo: every query is a real MCP tools/call against /mcp over the loaded DineSafe data.
let rpcId = 0;
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const badge = (st) => '<span class="badge ' + (st === "Pass" ? "b-Pass" : st === "Conditional Pass" ? "b-Conditional" : st === "Closed" ? "b-Closed" : "b-other") + '">' + esc(st) + "</span>";
const sevClass = (s) => "sev sev-" + String(s || "").charAt(0);

async function callTool(name, args) {
  const body = { jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name, arguments: args } };
  const res = await fetch("/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify(body) });
  const json = await res.json();
  $("#rpc-log").textContent = "→ " + JSON.stringify(body, null, 2) + "\n\n← " + JSON.stringify(json, null, 2).slice(0, 6000);
  if (json.error) throw new Error(json.error.message);
  if (json.result.isError) throw new Error(json.result.content[0].text);
  return json.result.structuredContent;
}
function clean(o) { const r = {}; for (const [k, v] of Object.entries(o)) if (v !== "" && v != null) r[k] = v; return r; }
function fail(el, e) { el.innerHTML = '<p class="muted">' + esc(e.message) + "</p>"; }

function estTable(rows) {
  if (!rows.length) return '<p class="muted">No matching establishments in DineSafe.</p>';
  return "<table><tr><th>Establishment</th><th>Address</th><th>Latest status</th><th>Inspected</th><th>Infractions at latest</th><th>Inspections</th></tr>" +
    rows.map((r) => '<tr class="click" data-id="' + esc(r.establishment_id) + '"><td>' + esc(r.name) + "</td><td>" + esc(r.address) + "</td><td>" + badge(r.latest_status) + "</td><td>" + esc(r.latest_inspection_date) + "</td><td>" + r.latest_infraction_count + "</td><td>" + r.inspections_on_record + "</td></tr>").join("") + "</table>";
}
function bindRows(root) { root.querySelectorAll("tr.click").forEach((tr) => tr.addEventListener("click", () => showDetail(tr.dataset.id))); }

async function showDetail(id) {
  const el = $("#detail");
  el.classList.remove("hidden");
  el.innerHTML = "Loading…";
  try {
    const h = await callTool("get_inspection_history", { establishment_id: id, limit: 50 });
    if (!h.found) return fail(el, new Error(h.message));
    const e = h.establishment;
    const map = e.latitude ? ' · <a target="_blank" rel="noopener" href="https://www.openstreetmap.org/?mlat=' + e.latitude + "&mlon=" + e.longitude + '#map=18/' + e.latitude + "/" + e.longitude + '">map</a>' : "";
    el.innerHTML = "<h2>" + esc(e.name) + "</h2><div class=muted>" + esc(e.address) + map + " · id " + esc(e.establishment_id) + "</div>" +
      "<p>Latest: " + badge(e.latest_status) + " on " + esc(e.latest_inspection_date) + " · on record: " + Object.entries(h.status_counts).map(([k, v]) => esc(k) + " " + v).join(", ") + "</p>" +
      h.inspections.map((i) => '<div class="insp"><b>' + esc(i.date) + "</b> " + badge(i.status) + ' <span class="muted">' + esc(i.observation || "") + "</span>" +
        (i.infractions.length ? "<ul>" + i.infractions.map((x) => '<li><span class="' + sevClass(x.severity) + '">' + esc(x.severity) + "</span> " + esc(x.detail) + ' <span class="muted">(' + esc(x.category) + ")</span>" + (x.outcome ? " — <b>" + esc(x.outcome) + "</b>" + (x.amount_fined ? " $" + x.amount_fined : "") : "") + "</li>").join("") + "</ul>" : "") + "</div>").join("") +
      '<p class="muted">' + esc(h.attribution) + "</p>";
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    history.replaceState(null, "", "?id=" + encodeURIComponent(id));
  } catch (err) { fail(el, err); }
}

async function doSearch(args, out) {
  out.innerHTML = "Searching…";
  try {
    const r = await callTool("search_establishments", clean({ limit: 25, ...args }));
    out.innerHTML = '<div class="count">' + r.total_matches + " matches, showing " + r.returned + "</div>" + estTable(r.results);
    bindRows(out);
  } catch (e) { fail(out, e); }
}
async function doEnforcement(args, out) {
  out.innerHTML = "Loading…";
  try {
    const r = await callTool("list_recent_enforcement", clean({ limit: 100, ...args }));
    out.innerHTML = '<div class="count">' + r.total_matches + " inspections from " + r.from + " to " + r.to + " (latest data date " + r.data_latest_inspection_date + "), showing " + r.returned + "</div>" +
      (r.results.length ? "<table><tr><th>Date</th><th>Status</th><th>Establishment</th><th>Address</th><th>Most serious infractions</th></tr>" + r.results.map((x) => '<tr class="click" data-id="' + esc(x.establishment_id) + '"><td>' + esc(x.inspection_date) + "</td><td>" + badge(x.status) + "</td><td>" + esc(x.name) + "</td><td>" + esc(x.address) + "</td><td>" + x.top_infractions.map((t) => '<div><span class="' + sevClass(t.severity) + '">' + esc(t.severity) + "</span> " + esc(t.detail) + "</div>").join("") + "</td></tr>").join("") + "</table>" : '<p class="muted">None in this window.</p>');
    bindRows(out);
  } catch (e) { fail(out, e); }
}
function bars(list) { const m = Math.max(1, ...list.map((x) => x.count)); return list.map((x) => "<div>" + esc(x.name) + ' <span class="muted">' + x.count.toLocaleString() + '</span><div class="bar" style="width:' + (100 * x.count / m).toFixed(1) + '%"></div></div>').join(""); }
async function doSummary(args, out) {
  out.innerHTML = "Summarizing…";
  try {
    const r = await callTool("summarize_infractions", clean(args));
    if (!r.found) return fail(out, new Error(r.message));
    const scope = r.scope.citywide ? "Citywide" : r.scope.query ? "“" + esc(r.scope.query) + "” (" + r.scope.establishments_matched + " establishments)" : esc(r.scope.establishment.name);
    out.innerHTML = '<div class="count">' + scope + " · " + r.from + " to " + r.to + " · " + r.inspections.toLocaleString() + " inspections · " + r.infractions.toLocaleString() + " infractions · " + r.fines.infractions_with_fine + " fines totalling $" + r.fines.total_amount_fined.toLocaleString() + "</div>" +
      '<div class="grid"><div class="card"><h3>Inspection outcomes</h3>' + bars(Object.entries(r.inspection_status_counts).map(([name, count]) => ({ name, count }))) + '</div><div class="card"><h3>By severity</h3>' + bars(Object.entries(r.by_severity).map(([name, count]) => ({ name, count }))) + '</div><div class="card"><h3>Top categories</h3>' + bars(r.top_categories) + '</div><div class="card"><h3>Top infractions</h3>' + bars(r.top_infractions) + "</div></div>";
  } catch (e) { fail(out, e); }
}

const PROMPTS = [
  ["Which Toronto food premises were closed by inspectors in the last 90 days?", () => doEnforcement({ status: "Closed", days: 90 }, $("#ask-out"))],
  ["Show the inspection history for Pizza Pizza on Queen St W", () => doSearch({ query: "pizza pizza queen st w" }, $("#ask-out"))],
  ["What are the most common crucial infractions citywide this year?", () => doSummary({ severity: "C - Crucial", since: new Date().getFullYear() + "-01-01" }, $("#ask-out"))],
  ["Which places in M5V got a Conditional Pass at their latest inspection?", () => doSearch({ status: "Conditional Pass", postal_prefix: "M5V" }, $("#ask-out"))],
  ["Summarize infractions at Tim Hortons locations", () => doSummary({ query: "tim hortons" }, $("#ask-out"))]
];

document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll("nav button").forEach((x) => x.classList.toggle("active", x === b));
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.id === "tab-" + b.dataset.tab));
}));
$("#f-search").addEventListener("submit", (e) => { e.preventDefault(); doSearch({ query: $("#q").value, status: $("#q-status").value, postal_prefix: $("#q-postal").value }, $("#search-out")); });
$("#f-enf").addEventListener("submit", (e) => { e.preventDefault(); doEnforcement({ status: $("#e-status").value, days: Number($("#e-days").value) }, $("#enf-out")); });
$("#f-sum").addEventListener("submit", (e) => { e.preventDefault(); doSummary({ query: $("#s-q").value, since: $("#s-since").value, until: $("#s-until").value, severity: $("#s-sev").value }, $("#sum-out")); });
$("#prompts").innerHTML = PROMPTS.map((p, i) => '<button data-i="' + i + '">' + esc(p[0]) + "</button>").join("");
$("#prompts").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => PROMPTS[b.dataset.i][1]()));

(async () => {
  try {
    const s = await callTool("get_dataset_info", {});
    $("#stats").innerHTML = s.rows_loaded.toLocaleString() + " rows · " + s.establishments.toLocaleString() + " establishments · " + s.inspections.toLocaleString() + " inspections<br>" + s.earliest_inspection_date + " to " + s.latest_inspection_date;
    doEnforcement({ status: "both", days: 7 }, $("#enf-out"));
  } catch (e) { $("#stats").textContent = "Data not loaded: " + e.message; }
  const id = new URLSearchParams(location.search).get("id");
  if (id) showDetail(id);
})();
