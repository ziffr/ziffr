---
"@ziffr/web": minor
---

A new Automation Template sends your Attio sales forecast to Ziffr for the quarter that is running, as it stands now: closed won and lost, the pipeline, and commit, worst case and best case from each deal's own commit flag and worst-case and best-case values, plus won and lost this year and the same four for next quarter, with values in other currencies converted at the day's European Central Bank rate. It runs every day and a minute or so after a deal changes in Attio (when you set up Attio's webhook once), and a Feed set to State keeps the latest figures, so each Metric's history shows how the quarter developed. Worst and best case add up every open deal of the quarter, committed ones too; a deal with an empty worst or best number counts its own value there, and the run says how many did. The low case, high case and commit view are Derived Metrics you make in Ziffr. Pick "Attio forecast" under "Fill from n8n".
