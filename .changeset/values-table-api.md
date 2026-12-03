---
"@ziffr/web": minor
---

Programs can now send a whole table of values, periods down and Metrics across, in one call: `POST /api/v1/observations/table`, `observations.submitTable` in the SDK and the `submit_values_table` MCP tool, up to 500 values at a time. Each cell meets the same rules as a single value and is answered on its own with its row and column, so one refused cell stops no other. It uses the same key scope as sending one value, and counts against the key's daily limit.
