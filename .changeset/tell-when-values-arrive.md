---
"@ziffr/web": minor
"@ziffr/core": minor
"@ziffr/pack": minor
"@ziffr/mcp": minor
"@ziffr/sdk": minor
---

A Workflow’s Tell step can now tell when a value arrives, and when all values are in. Each is told once per period, only for approved values and never for an Import. Several values that arrive together go out as one message, and everyone hears only about the Metrics they can see.
