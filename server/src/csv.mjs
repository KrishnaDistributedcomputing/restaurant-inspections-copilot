// Minimal RFC 4180 CSV parser (quoted fields, escaped quotes, embedded commas and newlines).
export function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows = [];
  let row = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    let field;
    if (text[i] === '"') {
      let j = i + 1;
      let out = "";
      for (;;) {
        const q = text.indexOf('"', j);
        if (q === -1) { out += text.slice(j); i = n; break; }
        out += text.slice(j, q);
        if (text[q + 1] === '"') { out += '"'; j = q + 2; continue; }
        i = q + 1;
        break;
      }
      field = out;
    } else {
      let j = i;
      while (j < n) {
        const c = text.charCodeAt(j);
        if (c === 44 || c === 10 || c === 13) break;
        j++;
      }
      field = text.slice(i, j);
      i = j;
    }
    row.push(field);
    if (i >= n) { rows.push(row); break; }
    const c = text[i];
    if (c === ",") { i++; if (i >= n) { row.push(""); rows.push(row); } continue; }
    if (c === "\r") i++;
    if (text[i] === "\n") i++;
    rows.push(row);
    row = [];
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}

export function csvToObjects(text) {
  const rows = parseCsv(text);
  const header = rows[0] || [];
  const out = new Array(Math.max(rows.length - 1, 0));
  for (let r = 1; r < rows.length; r++) {
    const o = {};
    for (let c = 0; c < header.length; c++) o[header[c]] = rows[r][c] ?? "";
    out[r - 1] = o;
  }
  return { header, records: out };
}
