---
"@ziffr/web": minor
---

The Airtable workflow for a Feed can now update when something changes in the table, not only every morning, or both together: you switch its starting points on or off and the mapping stays the same. A change is announced by Airtable with a signature that the workflow checks, a forged message is ignored, an old message sent again is ignored, and repeats change nothing. The guide says that Airtable ends the change webhook after 7 days without a refresh (the workflow refreshes it daily) and that Airtable's free plan has no outgoing webhooks, so there only the schedule works.
