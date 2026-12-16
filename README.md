# Restaurant Inspections for Microsoft 365 Copilot

Toronto restaurant and food premises inspection results inside Microsoft 365 Copilot. A food distributor, franchise operator, landlord, insurer or food-safety consultant asks about a restaurant, a chain, a street or recent closures, and Copilot answers from real Toronto Public Health **DineSafe** records.

This folder has a working read-only MCP server, a browser demo that queries the same tools, tests, a Copilot declarative agent package, and a draft gallery listing. It needs only Node.js. There are no npm dependencies.

> **Real open data.** Every establishment, date, status, infraction and fine comes from the DineSafe CSV published by the City of Toronto. Nothing is invented. Phone numbers in the source are dropped at load time.
>
> Contains information licensed under the Open Government Licence – Toronto. Not affiliated with or endorsed by the City of Toronto.

## Run on Windows

Prerequisites: Node.js 20 or newer (tested on Node 26), PowerShell.

```powershell
cd C:\Users\kvenk\Developer\restaurant-inspections-copilot\server
npm run fetch-data      # downloads the latest dinesafe.csv (~50 MB) into server\data
npm test                # 9 tests: unit tests, plus integration tests on the real CSV
npm start               # http://localhost:3102  (MCP at http://localhost:3102/mcp)
```

Or use the scripts in `scripts\` from the repo root:

| Script | What it does |
|---|---|
| `.\scripts\setup.ps1` | Downloads the data if it's missing, runs the tests, starts the server in the foreground |
| `.\scripts\start.ps1` | Starts the server in the background (logs go to `server\server.log`) |
| `.\scripts\stop.ps1` | Stops the server on port 3102 |
| `.\scripts\refresh-data.ps1` | Downloads the latest DineSafe file. Restart the server afterwards |
| `.\scripts\pack-agent.ps1` | Builds `copilot-agent\build\appPackage.zip` |

If PowerShell blocks the scripts, run `powershell -ExecutionPolicy Bypass -File .\scripts\start.ps1`.

Environment variables: `PORT` (default 3102), `HOST` (default 127.0.0.1; set it to 0.0.0.0 when hosting), `PUBLIC_BASE_URL` (used in search result links), and `DINESAFE_CSV` (an alternative data file path).

## Browser demo

Open <http://localhost:3102>. It has these tabs:
- **Search establishments**: search by name, street or postal code, and filter by latest status or postal prefix. Click a row to see the full inspection history.
- **Recent Conditional Pass & Closed**: inspections with those outcomes in the last N days of data.
- **Infraction summary**: counts by severity, category and specific infraction, plus fines, citywide or for a chain or street.
- **Try a Copilot prompt**: sample Copilot questions, each routed to its tool.

Every query is a real MCP `tools/call` POSTed to `/mcp`. Expand **Last MCP call** to see the JSON-RPC request and response.

## MCP server

Streamable HTTP endpoint (with JSON responses): `POST http://localhost:3102/mcp`. A stdio transport is also available: `node server/src/stdio.mjs`. `.vscode/mcp.json` registers both with VS Code.

All tools are read-only (`readOnlyHint: true`, `destructiveHint: false`, `openWorldHint: false`):

| Tool | Purpose |
|---|---|
| `search` / `fetch` | The search-and-fetch pair (ids, titles, urls, then a full text document) |
| `search_establishments` | Search by name, address or postal code, with optional latest-status or postal-prefix filters |
| `get_inspection_history` | Every inspection for one establishment, with infractions, severity, outcome and fine |
| `list_recent_enforcement` | Conditional Pass and Closed inspections in a date window (by default, the 30 days ending on the latest data date) |
| `summarize_infractions` | Counts by severity, category and infraction, plus fines, for one establishment, a query, or citywide |
| `get_dataset_info` | Row counts, date range, licence |

Example:

```powershell
$body = '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_establishments","arguments":{"query":"pizza queen","limit":3}}}'
Invoke-RestMethod -Method Post -Uri http://localhost:3102/mcp -ContentType 'application/json' -Body $body | ConvertTo-Json -Depth 8
```

Other endpoints: `GET /healthz` and `GET /api/stats`.

## How the data is modelled

Each CSV row is one infraction, or one "no infractions" line, from an inspection. Rows are grouped by establishment (`estId`), and an inspection is one establishment on one inspection date. Severities are C - Crucial, S - Significant, M - Minor, and NA. Statuses are Pass, Conditional Pass and Closed. Closures are rare: about 90 in the roughly 3 years of data. The `None` placeholder is removed from addresses.

Source: [DineSafe on Toronto Open Data](https://open.toronto.ca/dataset/dinesafe/), licensed under the [Open Government Licence – Toronto](https://open.toronto.ca/open-data-license/). The City updates it daily, so run `refresh-data.ps1` and then restart the server.

## Copilot agent and gallery

- `copilot-agent/`: the declarative agent, the MCP plugin (RemoteMCPServer) and `mcp-tools.json`, which is generated from the server. See `copilot-agent/README.md`. Copilot can't reach `localhost`, so it needs a public HTTPS URL, such as a dev tunnel or Azure App Service.
- `gallery-submission/`: the draft Partner Center listing, logos and sample prompts. Nothing has been submitted.

## Folder layout

| Folder | Contents |
|---|---|
| `server/src` | `csv.mjs` (parser), `data.mjs` (loading and queries), `tools.mjs` (MCP tools), `mcp.mjs` (JSON-RPC), `server.mjs` (HTTP), `stdio.mjs` |
| `server/public` | Browser demo |
| `server/test` | node:test unit and real-data tests |
| `server/scripts` | `fetch-data`, `sync-tools`, `make-icons` |
| `copilot-agent` | The Microsoft 365 Copilot app package |
| `gallery-submission` | The draft gallery listing |
| `scripts` | Windows PowerShell helpers |
