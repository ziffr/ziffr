---
"@ziffr/web": patch
---

The HubSpot, Salesforce, Pipedrive and Zoho CRM forecast templates can now send what was won since the quarter began, which is what "Closed this quarter" in the Sales forecast Pack means: give the Metric the figure `closed-qtd` (HubSpot and Salesforce also have commit and best case that way). Before, a weekly Metric got that week's won deals only. Likewise `pipeline-qtd`, `commit-qtd` and `best-case-qtd` leave out open deals expected after the quarter. The older settings in the flow mean quarter to date for weekly Metrics again. If you downloaded one of these files already, download it again and set the figures.
