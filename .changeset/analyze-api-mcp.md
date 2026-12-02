---
"@ziffr/web": minor
"@ziffr/sdk": minor
"@ziffr/mcp": minor
---

Programs and assistants can now read Analyze: list the analysis Methods for some Metrics, run one and get its Takeaway, read what Ziffr already knows about a Metric, and list Heads-ups. It is read only, needs the scope "Read metrics" and covers only the Metrics the key's creator sees. In the API it is `GET /analyses`, `POST /analyses/run`, `GET /metrics/{slug}/takeaways` and `GET /heads-ups`; the SDK has `analyses` and the MCP server four tools.
