---
"@ziffr/web": minor
"@ziffr/sdk": minor
"@ziffr/mcp": minor
---

A Metric can be set to accept forecasts: people and programs may give a value for a period that has not begun, up to 8 periods ahead, and replace it later. Such a value is marked as a forecast and is not judged against the target, and starts no Workflow or Alert, until its period is over. It is off unless you turn it on.
