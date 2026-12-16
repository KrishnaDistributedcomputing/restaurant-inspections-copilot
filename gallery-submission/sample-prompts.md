# Sample prompts

All answers come from the DineSafe MCP tools over Toronto Public Health open data.

| Prompt | Tool(s) |
|---|---|
| Which Toronto food premises were closed by inspectors in the last 90 days? | list_recent_enforcement |
| Show the inspection history for Pizza Pizza on Queen St W | search_establishments, get_inspection_history |
| Which places in M5V got a Conditional Pass at their latest inspection? | search_establishments (status, postal_prefix) |
| Summarize infractions at Tim Hortons locations this year | summarize_infractions (query, since) |
| What are the most common crucial infractions citywide? | summarize_infractions (severity) |
| How current is the DineSafe data? | get_dataset_info |
| Find "sushi" on Spadina and fetch the full record for the first one | search, fetch |
