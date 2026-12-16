// MCP tool definitions. Every tool is read-only (readOnlyHint: true) and only reads the loaded DineSafe data.
import { operatorSummary, inspectionAlerts, montrealConvictions } from "./preview.mjs";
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
  },
  {
    name: "operator_summary",
    title: "Operator and chain summary (Pro preview)",
    description: "Pro preview (free during preview). Every Toronto DineSafe location whose name matches an operator or chain (for example 'tim hortons'), with each location's latest status, Conditional Pass and Closed results, crucial and significant infractions and fines over a window (default 730 days), ranked by a risk score computed by this connector (not a Toronto Public Health rating). Also counts matching names in the Montréal convictions list.",
    annotations: RO,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Operator or chain name words, e.g. 'tim hortons' or 'pizza pizza'." },
        postal_prefix: { type: "string", description: "Optional postal code prefix to narrow the area, e.g. M5V." },
        days: { type: "integer", minimum: 30, maximum: 3650, default: 730, description: "Window in days, ending on the latest inspection date in the data." },
        limit: { type: "integer", minimum: 1, maximum: 200, default: 25, description: "Ranked locations to return." }
      },
      required: ["query"]
    },
    handler: (store, a) => operatorSummary(store, a)
  },
  {
    name: "inspection_alerts",
    title: "Inspection alerts since a date (Pro preview)",
    description: "Pro preview (free during preview). New Conditional Pass or Closed results on or after a date for a watchlist of establishment ids, establishments matching a name, a postal prefix, or all of Toronto. For a watchlist it also lists each establishment with its alert count. Ask again later for new results; it doesn't send notifications.",
    annotations: RO,
    inputSchema: {
      type: "object",
      properties: {
        since: { type: "string", description: "Start date YYYY-MM-DD." },
        establishment_ids: { type: "array", items: { type: "string" }, maxItems: 100, description: "Watchlist of establishment ids from search_establishments." },
        query: { type: "string", description: "Name words, e.g. a chain name." },
        postal_prefix: { type: "string", description: "Postal code prefix, e.g. M6J." },
        statuses: { type: "array", items: { type: "string", enum: ["Conditional Pass", "Closed"] }, description: "Default both." },
        limit: { type: "integer", minimum: 1, maximum: 200, default: 50 }
      },
      required: ["since"]
    },
    handler: (store, a) => inspectionAlerts(store, a)
  },
  {
    name: "montreal_food_convictions",
    title: "Montréal food safety convictions (Pro preview)",
    description: "Pro preview (free during preview). Food establishments in Montréal convicted under Quebec food law, from the Ville de Montréal open data list of offenders (CC BY 4.0): establishment, address, category, offence and judgment dates, fine and the offence description in French. Convictions only, not routine inspection results. Search by name or street words, a judgment date, or a category such as Restaurant.",
    annotations: RO,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Establishment name or street words." },
        since: { type: "string", description: "Only judgments on or after this date, YYYY-MM-DD." },
        category: { type: "string", description: "Category as published in French, e.g. Restaurant, Boulangerie, Épicerie." },
        limit: { type: "integer", minimum: 1, maximum: 200, default: 25, description: "Establishments to return." }
      }
    },
    handler: (store, a) => montrealConvictions(store, a)
  }
].map((t) => ({ ...t, annotations: { title: t.title, ...t.annotations } }));

export function publicTools() {
  return TOOLS.map(({ handler, ...t }) => t);
}
