// MCP tool definitions. Every tool is read-only (readOnlyHint: true) and only reads the loaded DineSafe data.
import { searchEstablishments, getInspectionHistory, listRecentEnforcement, summarizeInfractions, getStats, findEstablishment, ATTRIBUTION, SOURCE } from "./data.mjs";

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const PUBLIC_BASE = () => (process.env.PUBLIC_BASE_URL || "http://localhost:" + (process.env.PORT || 3102)).replace(/\/$/, "");

export const TOOLS = [
  {
    name: "search",
    title: "Search DineSafe",
    description: "Search Toronto DineSafe food premises by name, street address or postal code. Returns ids, titles and urls; pass an id to fetch for the full inspection document. Real Toronto Public Health open data.",
    annotations: RO,
    inputSchema: { type: "object", properties: { query: { type: "string", description: "Establishment name, street or postal code, e.g. 'pizza queen st' or 'M5V'." } }, required: ["query"] },
    handler: (store, a) => {
      const r = searchEstablishments(store, { query: a.query, limit: 10 });
      return { results: r.results.map((e) => ({ id: e.establishment_id, title: e.name + " \u2013 " + e.address, url: PUBLIC_BASE() + "/?id=" + encodeURIComponent(e.establishment_id) })), attribution: ATTRIBUTION };
    }
  },
  {
    name: "fetch",
    title: "Fetch inspection document",
    description: "Fetch the full DineSafe document for one establishment id returned by search: address, latest status, every inspection on record with infractions, severity, outcomes and fines.",
    annotations: RO,
    inputSchema: { type: "object", properties: { id: { type: "string", description: "Establishment id from search." } }, required: ["id"] },
    handler: (store, a) => {
      const h = getInspectionHistory(store, { establishment_id: a.id, limit: 200 });
      if (!h.found) return h;
      const est = findEstablishment(store, a.id);
      const lines = h.inspections.map((i) => i.date + ": " + i.status + (i.infraction_count ? " (" + i.infractions.map((x) => x.severity + " \u2013 " + x.detail).join("; ") + ")" : " (no infractions)"));
      return {
        id: est.id,
        title: est.name + " \u2013 " + est.address,
        text: [est.name, est.address, "Latest status: " + h.establishment.latest_status + " on " + h.establishment.latest_inspection_date, ...lines, ATTRIBUTION].join("\n"),
        url: PUBLIC_BASE() + "/?id=" + encodeURIComponent(est.id),
        metadata: { source: SOURCE.name, licence: SOURCE.licence, status_counts: h.status_counts }
      };
    }
  },
  {
    name: "search_establishments",
    title: "Search establishments",
    description: "Find Toronto food premises in DineSafe by name, address or postal code, optionally filtered by latest inspection status (Pass, Conditional Pass, Closed) or postal prefix such as M5V. Returns establishment ids, address, latest status and date.",
    annotations: RO,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Name, street or postal code words. All words must match." },
        status: { type: "string", enum: ["Pass", "Conditional Pass", "Closed"], description: "Only establishments whose latest inspection had this status." },
        postal_prefix: { type: "string", description: "Postal code prefix, e.g. M5V or M4M1." },
        limit: { type: "integer", minimum: 1, maximum: 50, default: 10 }
      }
    },
    handler: (store, a) => searchEstablishments(store, a)
  },
  {
    name: "get_inspection_history",
    title: "Get inspection history",
    description: "Every DineSafe inspection on record for one establishment id, newest first: date, status, infractions with severity and category, court outcome and amount fined.",
    annotations: RO,
    inputSchema: {
      type: "object",
      properties: {
        establishment_id: { type: "string", description: "Establishment id from search_establishments." },
        limit: { type: "integer", minimum: 1, maximum: 200, default: 20 }
      },
      required: ["establishment_id"]
    },
    handler: (store, a) => getInspectionHistory(store, a)
  },
  {
    name: "list_recent_enforcement",
    title: "List recent Conditional Pass and Closed",
    description: "Inspections that ended in Conditional Pass or Closed within a date window, newest first. Defaults to the 30 days ending on the latest inspection date in the data.",
    annotations: RO,
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["both", "Conditional Pass", "Closed"], default: "both" },
        days: { type: "integer", minimum: 1, maximum: 3650, default: 30, description: "Window length in days, ending on 'until' or the latest data date." },
        since: { type: "string", description: "Start date YYYY-MM-DD (overrides days)." },
        until: { type: "string", description: "End date YYYY-MM-DD." },
        limit: { type: "integer", minimum: 1, maximum: 200, default: 25 }
      }
    },
    handler: (store, a) => listRecentEnforcement(store, a)
  },
  {
    name: "summarize_infractions",
    title: "Summarize infractions",
    description: "Count DineSafe infractions by severity, category and specific infraction, with fines, for one establishment id, establishments matching a query (e.g. a chain name or street), or citywide. Optional date window and severity filter.",
    annotations: RO,
    inputSchema: {
      type: "object",
      properties: {
        establishment_id: { type: "string" },
        query: { type: "string", description: "Name or address words to scope the summary, e.g. 'tim hortons' or 'spadina'." },
        since: { type: "string", description: "YYYY-MM-DD" },
        until: { type: "string", description: "YYYY-MM-DD" },
        severity: { type: "string", enum: ["C - Crucial", "S - Significant", "M - Minor", "NA"] },
        top: { type: "integer", minimum: 1, maximum: 50, default: 10 }
      }
    },
    handler: (store, a) => summarizeInfractions(store, a)
  },
  {
    name: "get_dataset_info",
    title: "Dataset info",
    description: "Row, establishment and inspection counts, date range and licence of the loaded DineSafe data.",
    annotations: RO,
    inputSchema: { type: "object", properties: {} },
    handler: (store) => getStats(store)
  }
];

export function publicTools() {
  return TOOLS.map(({ handler, ...t }) => t);
}
