---
"@ziffr/web": minor
---

The Attio forecast template now sends Closed won and Closed lost for every quarter of the current Fiscal Year, not only the quarter that is running: each earlier quarter is filed under its first day and rebuilt from Attio on every run, so a deal changed later corrects it. A quarter that is locked in Ziffr is offered as a proposed correction and does not fail the run.
