# Gallery submission (draft)

Draft listing for the Microsoft 365 Copilot partner connectors gallery. Nothing here has been submitted.

Before submitting through Partner Center:
1. Host the server on a public HTTPS URL (for example Azure App Service, Node 22+) and set `PUBLIC_BASE_URL`.
2. Publish a privacy policy, terms and support contact; fill `links` in connector.json.
3. Create the linked SaaS offer on Microsoft Marketplace if charging.
4. Fill `copilot-agent/env/.env.local`, run `scripts\pack-agent.ps1`, and test the package in a tenant with custom app upload.
5. Keep the attribution "Contains information licensed under the Open Government Licence – Toronto." in the listing and in answers, and do not imply City of Toronto endorsement.
