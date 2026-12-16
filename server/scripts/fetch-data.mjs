// Downloads the latest DineSafe CSV from the City of Toronto open data portal (CKAN).
import { writeFile, mkdir, rename } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const PACKAGE = "https://ckan0.cf.opendata.inter.prod-toronto.ca/api/3/action/package_show?id=dinesafe";
const FALLBACK = "https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/b6b4f3fb-2e2c-47e7-931d-b87d22806948/resource/af0f5b8a-4b73-4a50-8781-65e949792b40/download/dinesafe.csv";
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "data", "dinesafe.csv");

let url = FALLBACK;
try {
  const meta = await (await fetch(PACKAGE)).json();
  const csv = meta.result.resources.find((r) => (r.format || "").toUpperCase() === "CSV" && /dinesafe/i.test(r.name || r.url));
  if (csv && csv.url) url = csv.url;
} catch (e) { console.warn("Catalogue lookup failed, using direct link:", e.message); }
console.log("Downloading " + url);
const res = await fetch(url);
if (!res.ok) throw new Error("Download failed: HTTP " + res.status);
const text = await res.text();
if (!text.startsWith("_id,") && !text.slice(0, 200).includes("estId")) throw new Error("Unexpected file format");
await mkdir(dirname(out), { recursive: true });
await writeFile(out + ".tmp", text, "utf8");
await rename(out + ".tmp", out);
console.log("Saved " + (text.length / 1e6).toFixed(1) + " MB, " + (text.split("\n").length - 1) + " lines to " + out);

// Montréal food safety convictions (Ville de Montréal, CC BY 4.0), used by montreal_food_convictions.
const MTL = "https://donnees.montreal.ca/dataset/05a9e718-6810-4e73-8bb9-5955efeb91a0/resource/7f939a08-be8a-45e1-b208-d8744dca8fc6/download/violations.csv";
const mtlOut = join(dirname(out), "montreal-violations.csv");
try {
  // The portal refuses some default clients, so send an ordinary browser-style user agent.
  const r = await fetch(MTL, { headers: { "user-agent": "Mozilla/5.0 (compatible; restaurant-inspections-copilot open data download)" } });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const t = await r.text();
  if (!t.slice(0, 200).includes("id_poursuite")) throw new Error("Unexpected file format");
  await writeFile(mtlOut + ".tmp", t, "utf8");
  await rename(mtlOut + ".tmp", mtlOut);
  console.log("Saved Montréal convictions: " + (t.split("\n").length - 1) + " lines to " + mtlOut);
} catch (e) { console.warn("Montréal convictions download failed (the Montréal tool will be unavailable): " + e.message); }
