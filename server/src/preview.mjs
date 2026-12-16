// Pro preview features (free during preview): operator summary, inspection alerts and Montréal convictions.
// Every figure comes from the loaded open data. The risk score is computed by this connector and is not a
// Toronto Public Health rating.
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { csvToObjects } from "./csv.mjs";
import { normalize, ATTRIBUTION, SOURCE } from "./data.mjs";

export const PREVIEW_LABEL = "Pro preview (free during preview)";
export const MONTREAL_CSV = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "montreal-violations.csv");
export const MONTREAL_SOURCE = {
  name: "Inspections des aliments et contrevenants (offenders file), Ville de Montréal",
  dataset_url: "https://donnees.montreal.ca/dataset/inspection-aliments-contrevenants",
  download_url: "https://donnees.montreal.ca/dataset/05a9e718-6810-4e73-8bb9-5955efeb91a0/resource/7f939a08-be8a-45e1-b208-d8744dca8fc6/download/violations.csv",
  licence: "Creative Commons Attribution 4.0 International (CC BY 4.0)",
  licence_url: "https://creativecommons.org/licenses/by/4.0/",
  attribution: "Source: Ville de Montréal, Inspections des aliments et contrevenants, CC BY 4.0."
};
const WEIGHTS = { closed: 5, conditional: 3, crucial: 2, significant: 1 };
const clampInt = (v, def, min, max) => { const x = Number.parseInt(v, 10); return Number.isFinite(x) ? Math.min(Math.max(x, min), max) : def; };
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const addDays = (iso, days) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
const ymd = (s) => (/^\d{8}$/.test(s || "") ? s.slice(0, 4) + "-" + s.slice(4, 6) + "-" + s.slice(6, 8) : null);

function nameMatcher(query) {
  const q = normalize(query || "");
  const terms = q ? q.split(" ") : [];
  if (!terms.length) throw new Error("Provide an operator or chain name, e.g. 'tim hortons'.");
  return (name) => { const n = " " + normalize(name) + " "; return terms.every((t) => n.includes(" " + t)); };
}

// ---------- operator summary ----------
export function operatorSummary(store, { query, postal_prefix, days, limit } = {}) {
  const match = nameMatcher(query);
  const pp = postal_prefix ? postal_prefix.replace(/\s+/g, "").toUpperCase() : null;
  const end = store.maxDate;
  const windowDays = clampInt(days, 730, 30, 3650);
  const start = addDays(end, -windowDays + 1);
  const max = clampInt(limit, 25, 1, 200);
  const locs = [];
  const latestCounts = { Pass: 0, "Conditional Pass": 0, Closed: 0 };
  const totals = { inspections: 0, conditional_pass: 0, closed: 0, crucial: 0, significant: 0, minor: 0, fined: 0 };
  for (const est of store.establishments.values()) {
    if (!match(est.name)) continue;
    if (pp && !(est.postal_code || "").replace(" ", "").startsWith(pp)) continue;
    const w = { inspections: 0, conditional_pass: 0, closed: 0, crucial: 0, significant: 0, minor: 0, fined: 0 };
    for (const i of est.inspections) {
      if (i.date < start || i.date > end) continue;
      w.inspections++;
      if (i.status === "Conditional Pass") w.conditional_pass++;
      if (i.status === "Closed") w.closed++;
      for (const x of i.infractions) {
        if (x.severity === "C - Crucial") w.crucial++; else if (x.severity === "S - Significant") w.significant++; else if (x.severity === "M - Minor") w.minor++;
        w.fined += x.amount_fined || 0;
      }
    }
    latestCounts[est.latest_status] = (latestCounts[est.latest_status] || 0) + 1;
    for (const k in totals) totals[k] += w[k];
    const score = w.closed * WEIGHTS.closed + w.conditional_pass * WEIGHTS.conditional + w.crucial * WEIGHTS.crucial + w.significant * WEIGHTS.significant;
    locs.push({ establishment_id: est.id, name: est.name, address: est.address, postal_code: est.postal_code, latest_status: est.latest_status, latest_inspection_date: est.latest_inspection_date, window: w, risk_score: score });
  }
  if (!locs.length) return { tier: PREVIEW_LABEL, query, found: false, message: "No Toronto DineSafe establishment names match. Try fewer words.", attribution: ATTRIBUTION };
  locs.sort((a, b) => b.risk_score - a.risk_score || (b.latest_inspection_date || "").localeCompare(a.latest_inspection_date || "") || a.address.localeCompare(b.address));
  locs.forEach((l, i) => (l.rank = i + 1));
  const out = {
    tier: PREVIEW_LABEL,
    query, postal_prefix: pp, found: true,
    locations: locs.length,
    window: { from: start, to: end, days: windowDays },
    latest_status_counts: latestCounts,
    window_totals: totals,
    ranked_locations: locs.slice(0, max),
    returned: Math.min(max, locs.length),
    risk_score_method: "risk_score is computed by this connector over the window: " + WEIGHTS.closed + " per Closed inspection, " + WEIGHTS.conditional + " per Conditional Pass, " + WEIGHTS.crucial + " per crucial infraction and " + WEIGHTS.significant + " per significant infraction. It is not a Toronto Public Health rating; use it only to decide which locations to look at first.",
    note: "Locations are grouped by name match, not by legal owner. DineSafe doesn't publish who owns or operates a location.",
    source: SOURCE, attribution: ATTRIBUTION
  };
  if (store.montreal) {
    const m = montrealConvictions(store, { query, limit: 5 });
    out.montreal_convictions = { matching_establishments: m.establishments_matched, convictions: m.total_convictions, note: "Same name words in the Ville de Montréal convictions list. A name match isn't proof it's the same operator.", attribution: MONTREAL_SOURCE.attribution };
  }
  return out;
}

// ---------- alerts ----------
export function inspectionAlerts(store, { since, establishment_ids, query, postal_prefix, statuses, limit } = {}) {
  if (!isDate(since)) throw new Error("since is required, as YYYY-MM-DD.");
  const wanted = Array.isArray(statuses) && statuses.length ? statuses.filter((s) => s === "Conditional Pass" || s === "Closed") : ["Conditional Pass", "Closed"];
  if (!wanted.length) throw new Error("statuses can contain Conditional Pass and Closed.");
  const ids = Array.isArray(establishment_ids) ? establishment_ids.map((x) => String(x).trim()).filter(Boolean).slice(0, 100) : [];
  const match = query ? nameMatcher(query) : null;
  const pp = postal_prefix ? postal_prefix.replace(/\s+/g, "").toUpperCase() : null;
  const max = clampInt(limit, 50, 1, 200);
  const idSet = new Set(ids);
  const scope = ids.length ? "watchlist of " + ids.length + " establishment id(s)" : match ? "names matching '" + query + "'" : pp ? "postal prefix " + pp : "all of Toronto";
  const alerts = [];
  const watched = new Map();
  for (const est of store.establishments.values()) {
    if (ids.length && !idSet.has(est.id) && !(est.old_id && idSet.has(est.old_id))) continue;
    if (match && !match(est.name)) continue;
    if (pp && !(est.postal_code || "").replace(" ", "").startsWith(pp)) continue;
    if (ids.length) watched.set(est.id, { establishment_id: est.id, name: est.name, address: est.address, latest_status: est.latest_status, latest_inspection_date: est.latest_inspection_date, alerts: 0 });
    for (const i of est.inspections) {
      if (i.date < since) break; // newest first
      if (!wanted.includes(i.status)) continue;
      if (watched.has(est.id)) watched.get(est.id).alerts++;
      alerts.push({ establishment_id: est.id, name: est.name, address: est.address, inspection_date: i.date, status: i.status, infraction_count: i.infractions.length,
        crucial: i.infractions.filter((x) => x.severity === "C - Crucial").length,
        top_infractions: i.infractions.slice(0, 3).map((x) => ({ detail: x.detail, severity: x.severity })) });
    }
  }
  alerts.sort((a, b) => b.inspection_date.localeCompare(a.inspection_date) || (a.status === "Closed" ? -1 : 1));
  const out = {
    tier: PREVIEW_LABEL, since, statuses: wanted, scope,
    data_latest_inspection_date: store.maxDate,
    total_alerts: alerts.length, returned: Math.min(max, alerts.length), alerts: alerts.slice(0, max),
    note: "Alerts are inspections with these results on or after the date, up to the latest inspection in the loaded DineSafe file. Ask again later to see new ones; this connector doesn't send notifications.",
    attribution: ATTRIBUTION
  };
  if (ids.length) {
    out.watchlist = [...watched.values()];
    out.not_found = ids.filter((id) => ![...watched.values()].some((w) => w.establishment_id === id) && ![...store.establishments.values()].some((e) => e.old_id === id && watched.has(e.id)));
  }
  return out;
}

// ---------- Montréal convictions ----------
export function loadMontreal(csvPath = process.env.MONTREAL_CSV || MONTREAL_CSV) {
  if (!existsSync(csvPath)) return null;
  const { records } = csvToObjects(readFileSync(csvPath, "utf8"));
  const rows = records.map((r) => ({
    case_id: r.id_poursuite, business_id: r.business_id, establishment: (r.etablissement || "").trim(), address: (r.adresse || "").trim(), city: (r.ville || "").trim(), category: (r.categorie || "").trim(),
    offence_date: ymd(r.date), judgment_date: ymd(r.date_jugement), description_fr: (r.description || "").trim(), fine: r.montant ? Number(r.montant) : null,
    business_status: (r.statut || "").trim(), business_status_date: ymd(r.date_statut),
    _key: normalize((r.etablissement || "") + " " + (r.adresse || ""))
  }));
  let latest = null;
  for (const r of rows) if (r.judgment_date && (!latest || r.judgment_date > latest)) latest = r.judgment_date;
  return { rows, latestJudgment: latest, fileModified: statSync(csvPath).mtime.toISOString() };
}

export function montrealConvictions(store, { query, since, category, limit } = {}) {
  const m = store.montreal;
  if (!m) throw new Error("The Montréal convictions file isn't loaded on this server. Run npm run fetch-data.");
  const q = normalize(query || "");
  const terms = q ? q.split(" ") : [];
  if (!terms.length && !since && !category) throw new Error("Provide a query (name or street), a since date or a category.");
  if (since != null && !isDate(since)) throw new Error("since must be YYYY-MM-DD.");
  const cat = category ? normalize(category) : null;
  const max = clampInt(limit, 25, 1, 200);
  const hits = m.rows.filter((r) => (!terms.length || terms.every((t) => r._key.includes(t))) && (!since || (r.judgment_date || "") >= since) && (!cat || normalize(r.category).includes(cat)));
  const byEst = new Map();
  for (const r of hits) {
    const k = r.business_id || r.establishment + "|" + r.address;
    let e = byEst.get(k);
    if (!e) { e = { business_id: r.business_id, establishment: r.establishment, address: r.address, city: r.city, category: r.category, business_status: r.business_status, business_status_date: r.business_status_date, convictions: 0, total_fines: 0, latest_judgment_date: null, cases: [] }; byEst.set(k, e); }
    e.convictions++;
    e.total_fines += r.fine || 0;
    if (!e.latest_judgment_date || (r.judgment_date || "") > e.latest_judgment_date) e.latest_judgment_date = r.judgment_date;
    e.cases.push({ case_id: r.case_id, offence_date: r.offence_date, judgment_date: r.judgment_date, fine: r.fine, description_fr: r.description_fr });
  }
  const ests = [...byEst.values()].sort((a, b) => (b.latest_judgment_date || "").localeCompare(a.latest_judgment_date || "") || b.convictions - a.convictions);
  for (const e of ests) { e.cases.sort((a, b) => (b.judgment_date || "").localeCompare(a.judgment_date || "")); e.cases = e.cases.slice(0, 10); }
  return {
    tier: PREVIEW_LABEL,
    city: "Montréal",
    what_this_is: "Convictions only: offences under Quebec food law that led to a court judgment and a fine, published by the Ville de Montréal. It isn't a list of routine inspection results, so a place with no conviction hasn't necessarily passed an inspection. Descriptions are in French, as published.",
    query: query || null, since: since || null, category: category || null,
    total_convictions: hits.length, establishments_matched: ests.length, returned: Math.min(max, ests.length),
    establishments: ests.slice(0, max),
    data_latest_judgment_date: m.latestJudgment,
    source: MONTREAL_SOURCE, attribution: MONTREAL_SOURCE.attribution
  };
}
