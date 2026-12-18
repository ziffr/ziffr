---
"@ziffr/sdk": patch
"@ziffr/mcp": patch
---

The SDK now exports the definitions of the read tools that the MCP server and Ask Ziffr in chat share (`SHARED_READ_TOOLS`), so the two cannot drift apart. The MCP server's tools `list_metrics`, `get_metric`, `find`, `period_status`, `my_schedule`, `list_takeaways`, `list_heads_ups`, `list_analyses` and `run_analysis` are built from them; their words changed a little, their inputs did not.
