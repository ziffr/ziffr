---
"@ziffr/web": minor
"@ziffr/core": minor
"@ziffr/sdk": minor
"@ziffr/mcp": minor
---

Change many Metrics at once from a program: one API call (`POST /metric-changes`) takes the Metrics and one change and answers per Metric, with a dry run that shows what would happen. An assistant connected over MCP proposes the change and applies it after your yes, and Ask Ziffr does the same in chat. Keys stay within their scopes, handing over an owner stays with a person, and there is no Undo call: send the opposite change.
