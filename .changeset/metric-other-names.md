---
"@ziffr/web": minor
---

A Metric can have other names, such as "kcal" or "Kalorien" for Calories: the Metric Owner and Editors add them under **Add other names**, and the API, MCP and Workspace Export carry them. Developers: Metrics have a new `other_names` field; an older Ziffr refuses a Workspace Export file that holds it.
