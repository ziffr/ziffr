---
"@ziffr/web": patch
"@ziffr/core": patch
---

Spreadsheet Links: **Copy formula** now gives `=IMPORTDATA("address"; ","; "en_US")`, so decimals arrive as numbers in a Google Sheet set to German too. If your sheet has the older formula, add `; ","; "en_US"` after the address; the address stays the same. The link also serves each value with all its decimals instead of rounding it to the Metric's decimals.
