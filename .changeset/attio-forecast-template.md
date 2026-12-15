---
"@ziffr/web": minor
---

A new Automation Template sends your Attio sales forecast to Ziffr for the quarter that is running, as it stands now: closed won and lost, pipeline value, and if you like commit, best case, worst case, closed this year and next quarter's pipeline, with deals in other currencies converted at the day's European Central Bank rate. It runs every day and a minute or so after a deal changes in Attio (when you set up Attio's webhook once), and a Feed set to State keeps the latest figures, so each Metric's history shows how the quarter developed. Pick "Attio forecast" under "Fill from n8n".
