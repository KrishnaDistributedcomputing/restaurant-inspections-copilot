import test from "node:test";
import assert from "node:assert/strict";
import { parseCsv, csvToObjects } from "../src/csv.mjs";
import { buildStore, cleanAddress, searchEstablishments, getInspectionHistory, listRecentEnforcement, summarizeInfractions } from "../src/data.mjs";

test("parses quoted fields, escaped quotes, commas and newlines", () => {
  const rows = parseCsv('a,b,c\r\n"x, y","he said ""hi""","line1\nline2"\n1,,3\n');
  assert.deepEqual(rows, [["a", "b", "c"], ["x, y", 'he said "hi"', "line1\nline2"], ["1", "", "3"]]);
});

test("csvToObjects maps header to values and strips BOM", () => {
  const { header, records } = csvToObjects("\ufeffid,name\n1,A\n2,B");
  assert.deepEqual(header, ["id", "name"]);
  assert.equal(records[1].name, "B");
});

test("cleanAddress removes the literal None unit placeholder", () => {
  assert.equal(cleanAddress("1871 O'Connor Dr None M4A 1X1"), "1871 O'Connor Dr M4A 1X1");
});

const H = "_id,unique_id,estId,oldEstId,estName,address,inspectionStatus,phone,inspectionDate,observation,typeDesc,deficiencyDesc,severity,OutcomeDate,OutcomeDesc,amountFined,latitude,longitude";
const fixture = [H,
  '1,u1,E1,100,TEST CAFE,1 Main St None M5V 1A1,Conditional Pass,4165550000,2026-01-10,Significant,Fail to wash hands,03. HYGIENE,S - Significant,,None,,43.6,-79.4',
  '2,u2,E1,100,TEST CAFE,1 Main St None M5V 1A1,Conditional Pass,4165550000,2026-01-10,Significant,Dirty surface,05. SANITATION,M - Minor,2026-03-01,Conviction - Fined,150,43.6,-79.4',
  '3,u3,E1,100,TEST CAFE,1 Main St None M5V 1A1,Pass,4165550000,2026-02-01,No infractions,None,None,None,,None,,43.6,-79.4',
  '4,u4,E2,,OTHER DINER,9 King St M4M 2B2,Closed,,2026-02-03,Crucial,Pests present,07. PESTS,C - Crucial,,None,,43.7,-79.3'
].join("\n");
const store = buildStore(csvToObjects(fixture).records);

test("groups rows into establishments and inspections and drops phone numbers", () => {
  assert.equal(store.rows, 4);
  assert.equal(store.establishments.size, 2);
  assert.equal(store.inspections.size, 3);
  assert.equal(store.establishments.get("E1").latest_status, "Pass");
  assert.ok(!JSON.stringify(getInspectionHistory(store, { establishment_id: "E1" })).includes("4165550000"));
});

test("search, history, enforcement and summary over the fixture", () => {
  assert.equal(searchEstablishments(store, { query: "test cafe" }).results[0].establishment_id, "E1");
  assert.equal(searchEstablishments(store, { postal_prefix: "M4M" }).results[0].name, "OTHER DINER");
  const h = getInspectionHistory(store, { establishment_id: "E1" });
  assert.equal(h.inspections[0].date, "2026-02-01");
  assert.equal(h.inspections[1].infraction_count, 2);
  assert.equal(h.inspections[1].total_fined, 150);
  const enf = listRecentEnforcement(store, { days: 7 });
  assert.equal(enf.to, "2026-02-03");
  assert.deepEqual(enf.results.map((r) => r.status), ["Closed"]);
  assert.deepEqual(listRecentEnforcement(store, { days: 30 }).results.map((r) => r.status), ["Closed", "Conditional Pass"]);
  const s = summarizeInfractions(store, {});
  assert.equal(s.infractions, 3);
  assert.equal(s.by_severity["C - Crucial"], 1);
  assert.equal(s.fines.total_amount_fined, 150);
});
