// Loads Toronto Public Health DineSafe open data and answers read-only queries over it.
// Every figure returned comes straight from the CSV. Phone numbers are deliberately dropped at load time.
import { readFileSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { csvToObjects } from "./csv.mjs";
import { loadMontreal } from "./preview.mjs";

export const ATTRIBUTION = "Contains information licensed under the Open Government Licence \u2013 Toronto.";
export const SOURCE = {
  name: "DineSafe, Toronto Public Health",
  dataset_url: "https://open.toronto.ca/dataset/dinesafe/",
  licence: "Open Government Licence \u2013 Toronto",
  licence_url: "https://open.toronto.ca/open-data-license/",
  attribution: ATTRIBUTION
};
export const DEFAULT_CSV = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "dinesafe.csv");

const REQUIRED = ["estId", "estName", "address", "inspectionStatus", "inspectionDate", "severity"];
const nil = (v) => (v == null || v === "" || v === "None" ? null : v);
const SEVERITY_RANK = { "C - Crucial": 3, "S - Significant": 2, "M - Minor": 1, NA: 0 };
const STATUS_RANK = { Closed: 3, "Conditional Pass": 2, Pass: 1 };

export function cleanAddress(a) {
  return (a || "").replace(/\s+None\s+/g, " ").replace(/\s+None$/, "").replace(/\s+/g, " ").trim();
}
export function normalize(s) {
  return (s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}
function postalOf(addr) {
  const m = /([A-Z]\d[A-Z])\s?(\d[A-Z]\d)\s*$/i.exec(addr || "");
  return m ? (m[1] + " " + m[2]).toUpperCase() : null;
}
function num(v) { const x = Number(v); return v === "" || v == null || v === "None" || Number.isNaN(x) ? null : x; }

export function buildStore(records, meta = {}) {
  const missing = REQUIRED.filter((k) => records.length && !(k in records[0]));
  if (missing.length) throw new Error("DineSafe CSV is missing columns: " + missing.join(", "));
  const establishments = new Map();
  const inspections = new Map();
  let minDate = null, maxDate = null;
  for (const r of records) {
    const estId = r.estId;
    if (!estId) continue;
    let est = establishments.get(estId);
    if (!est) {
      est = {
        id: estId,
        old_id: nil(r.oldEstId),
        name: r.estName,
        address: cleanAddress(r.address),
        postal_code: postalOf(cleanAddress(r.address)),
        latitude: num(r.latitude),
        longitude: num(r.longitude),
        inspections: []
      };
      est._key = normalize(est.name + " " + est.address);
      establishments.set(estId, est);
    }
    const date = r.inspectionDate;
    if (date) {
      if (!minDate || date < minDate) minDate = date;
      if (!maxDate || date > maxDate) maxDate = date;
    }
    const ikey = estId + "|" + date;
    let insp = inspections.get(ikey);
    if (!insp) {
      insp = { id: ikey, establishment_id: estId, date, status: r.inspectionStatus, observation: nil(r.observation), infractions: [] };
      inspections.set(ikey, insp);
      est.inspections.push(insp);
    } else if ((STATUS_RANK[r.inspectionStatus] || 0) > (STATUS_RANK[insp.status] || 0)) {
      insp.status = r.inspectionStatus;
      insp.observation = nil(r.observation);
    }
    const detail = nil(r.typeDesc);
    if (detail) {
      insp.infractions.push({
        detail,
        category: nil(r.deficiencyDesc),
        severity: nil(r.severity),
        outcome: nil(r.OutcomeDesc),
        outcome_date: nil(r.OutcomeDate),
        amount_fined: num(r.amountFined)
      });
    }
  }
  for (const est of establishments.values()) {
    est.inspections.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    const latest = est.inspections[0];
    est.latest_status = latest ? latest.status : null;
    est.latest_inspection_date = latest ? latest.date : null;
  }
  return { establishments, inspections, rows: records.length, minDate, maxDate, loadedAt: new Date().toISOString(), ...meta };
}

export function loadStore(csvPath = process.env.DINESAFE_CSV || DEFAULT_CSV) {
  if (!existsSync(csvPath)) {
    throw new Error("DineSafe CSV not found at " + csvPath + ". Run: npm run fetch-data");
  }
  const t0 = Date.now();
  const { records } = csvToObjects(readFileSync(csvPath, "utf8"));
  const store = buildStore(records, { csvPath, fileModified: statSync(csvPath).mtime.toISOString() });
  store.montreal = loadMontreal(); // optional Montréal convictions file (Pro preview)
  store.loadMs = Date.now() - t0;
  return store;
}

// ---------- query helpers ----------
const clampInt = (v, def, min, max) => {
  const x = Number.parseInt(v, 10);
  return Number.isFinite(x) ? Math.min(Math.max(x, min), max) : def;
};
const isDate = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
function addDays(iso, days) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function summarizeEst(est) {
  const last = est.inspections[0];
  return {
    establishment_id: est.id,
    name: est.name,
    address: est.address,
    postal_code: est.postal_code,
    latest_status: est.latest_status,
    latest_inspection_date: est.latest_inspection_date,
    latest_infraction_count: last ? last.infractions.length : 0,
    inspections_on_record: est.inspections.length,
    latitude: est.latitude,
    longitude: est.longitude
  };
}
function inspectionOut(insp) {
  const fines = insp.infractions.reduce((s, x) => s + (x.amount_fined || 0), 0);
  return {
    date: insp.date,
    status: insp.status,
    observation: insp.observation,
    infraction_count: insp.infractions.length,
    total_fined: fines || 0,
    infractions: insp.infractions
  };
}

export function getStats(store) {
  const statusCounts = {};
  for (const i of store.inspections.values()) statusCounts[i.status] = (statusCounts[i.status] || 0) + 1;
  return {
    rows_loaded: store.rows,
    establishments: store.establishments.size,
    inspections: store.inspections.size,
    inspection_status_counts: statusCounts,
    earliest_inspection_date: store.minDate,
    latest_inspection_date: store.maxDate,
    file_modified: store.fileModified || null,
    loaded_at: store.loadedAt,
    source: SOURCE,
    montreal_convictions: store.montreal ? { rows: store.montreal.rows.length, latest_judgment_date: store.montreal.latestJudgment, source: "Ville de Montréal, Inspections des aliments et contrevenants (CC BY 4.0)" } : null
  };
}

export function searchEstablishments(store, { query = "", status, postal_prefix, limit } = {}) {
  const q = normalize(query);
  const terms = q ? q.split(" ") : [];
  const pp = postal_prefix ? postal_prefix.replace(/\s+/g, "").toUpperCase() : null;
  const max = clampInt(limit, 10, 1, 50);
  if (!terms.length && !status && !pp) throw new Error("Provide a query, status or postal_prefix.");
  const hits = [];
  for (const est of store.establishments.values()) {
    if (status && est.latest_status !== status) continue;
    if (pp && !(est.postal_code || "").replace(" ", "").startsWith(pp)) continue;
    let score = 0;
    if (terms.length) {
      if (!terms.every((t) => est._key.includes(t))) continue;
      const nm = normalize(est.name);
      score = nm === q ? 100 : nm.startsWith(q) ? 50 : est._key.includes(q) ? 20 : 10;
    }
    hits.push([score, est]);
  }
  hits.sort((a, b) => b[0] - a[0] || (b[1].latest_inspection_date || "").localeCompare(a[1].latest_inspection_date || "") || a[1].name.localeCompare(b[1].name));
  return {
    query, total_matches: hits.length, returned: Math.min(max, hits.length),
    results: hits.slice(0, max).map(([, e]) => summarizeEst(e)),
    attribution: ATTRIBUTION
  };
}

export function findEstablishment(store, id) {
  if (!id) throw new Error("establishment_id is required.");
  const est = store.establishments.get(String(id).trim());
  if (est) return est;
  for (const e of store.establishments.values()) if (e.old_id && e.old_id === String(id).trim()) return e;
  return null;
}

export function getInspectionHistory(store, { establishment_id, limit } = {}) {
  const est = findEstablishment(store, establishment_id);
  if (!est) return { found: false, establishment_id, message: "No DineSafe establishment with that id. Use search_establishments first.", attribution: ATTRIBUTION };
  const max = clampInt(limit, 20, 1, 200);
  const counts = { Pass: 0, "Conditional Pass": 0, Closed: 0 };
  for (const i of est.inspections) counts[i.status] = (counts[i.status] || 0) + 1;
  return {
    found: true,
    establishment: summarizeEst(est),
    status_counts: counts,
    inspections: est.inspections.slice(0, max).map(inspectionOut),
    source_url: SOURCE.dataset_url,
    attribution: ATTRIBUTION
  };
}

export function listRecentEnforcement(store, { status = "both", days, since, until, limit } = {}) {
  const wanted = status === "Closed" ? ["Closed"] : status === "Conditional Pass" ? ["Conditional Pass"] : ["Conditional Pass", "Closed"];
  const end = isDate(until) ? until : store.maxDate;
  const start = isDate(since) ? since : addDays(end, -clampInt(days, 30, 1, 3650) + 1);
  const max = clampInt(limit, 25, 1, 200);
  const rows = [];
  for (const i of store.inspections.values()) {
    if (!wanted.includes(i.status) || i.date < start || i.date > end) continue;
    const est = store.establishments.get(i.establishment_id);
    const sev = {};
    for (const x of i.infractions) sev[x.severity || "Unspecified"] = (sev[x.severity || "Unspecified"] || 0) + 1;
    rows.push({
      establishment_id: est.id, name: est.name, address: est.address,
      inspection_date: i.date, status: i.status,
      infraction_count: i.infractions.length, severity_counts: sev,
      top_infractions: i.infractions
        .slice().sort((a, b) => (SEVERITY_RANK[b.severity] || 0) - (SEVERITY_RANK[a.severity] || 0))
        .slice(0, 3).map((x) => ({ detail: x.detail, severity: x.severity }))
    });
  }
  rows.sort((a, b) => b.inspection_date.localeCompare(a.inspection_date) || (STATUS_RANK[b.status] - STATUS_RANK[a.status]) || a.name.localeCompare(b.name));
  return {
    statuses: wanted, from: start, to: end, data_latest_inspection_date: store.maxDate,
    total_matches: rows.length, returned: Math.min(max, rows.length),
    results: rows.slice(0, max), attribution: ATTRIBUTION
  };
}

export function summarizeInfractions(store, { establishment_id, query, since, until, severity, top } = {}) {
  let ests;
  let scope;
  if (establishment_id) {
    const e = findEstablishment(store, establishment_id);
    if (!e) return { found: false, establishment_id, message: "No DineSafe establishment with that id.", attribution: ATTRIBUTION };
    ests = [e]; scope = { establishment: summarizeEst(e) };
  } else if (query) {
    const terms = normalize(query).split(" ").filter(Boolean);
    ests = [...store.establishments.values()].filter((e) => terms.every((t) => e._key.includes(t)));
    scope = { query, establishments_matched: ests.length };
  } else {
    ests = [...store.establishments.values()]; scope = { citywide: true };
  }
  const start = isDate(since) ? since : null;
  const end = isDate(until) ? until : null;
  const max = clampInt(top, 10, 1, 50);
  let inspectionsN = 0, infractionsN = 0, totalFined = 0, convictions = 0;
  const bySeverity = {}, byCategory = new Map(), byDetail = new Map(), byStatus = {};
  for (const e of ests) for (const i of e.inspections) {
    if ((start && i.date < start) || (end && i.date > end)) continue;
    inspectionsN++;
    byStatus[i.status] = (byStatus[i.status] || 0) + 1;
    for (const x of i.infractions) {
      if (severity && x.severity !== severity) continue;
      infractionsN++;
      const s = x.severity || "Unspecified";
      bySeverity[s] = (bySeverity[s] || 0) + 1;
      const c = x.category || "Uncategorized";
      byCategory.set(c, (byCategory.get(c) || 0) + 1);
      byDetail.set(x.detail, (byDetail.get(x.detail) || 0) + 1);
      if (x.amount_fined) { totalFined += x.amount_fined; convictions++; }
    }
  }
  const topOf = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([k, v]) => ({ name: k, count: v }));
  return {
    found: true, scope, from: start || store.minDate, to: end || store.maxDate,
    inspections: inspectionsN, inspection_status_counts: byStatus,
    infractions: infractionsN, by_severity: bySeverity,
    top_categories: topOf(byCategory), top_infractions: topOf(byDetail),
    fines: { infractions_with_fine: convictions, total_amount_fined: totalFined },
    attribution: ATTRIBUTION
  };
}
