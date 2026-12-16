# Copilot agent package

Declarative agent for Microsoft 365 Copilot with a RemoteMCPServer action pointing at `<MCP_BASE_URL>/mcp`.

- `appPackage/manifest.json`, `declarativeAgent.json`, `mcpPlugin.json`: app package templates with placeholders such as MCP_BASE_URL in double braces.
- `appPackage/mcp-tools.json`: generated from the server with `npm run sync-tools` in `server/`. Do not edit by hand.
- `env/.env.local.sample`: copy to `env/.env.local` and set `MCP_BASE_URL` to a public HTTPS URL for the server (Copilot cannot reach `localhost`; use a dev tunnel or Azure App Service).

Build the zip:

```powershell
.\scripts\pack-agent.ps1        # from the repo root; writes copilot-agent\build\appPackage.zip
```

Then upload it in Teams (Apps > Manage your apps > Upload an app) or Microsoft 365 Agents Toolkit, with custom app upload enabled for your tenant.
