---
"@ziffr/web": minor
"@ziffr/sdk": minor
"@ziffr/mcp": minor
---

A Metric can be set to accept forecasts: people and programs may give a value for a period that has not begun, up to 8 periods ahead, and replace it later. Such a value is marked as a forecast and is not judged against the target or counted, until an actual value replaces it. It starts no Workflow or Alert: the first actual value replaces it and goes the usual way. Only a forecast outside the Allowed range waits for approval. It is off unless you turn it on.
