---
"@ziffr/web": minor
---

The n8n file for Google Sheets and Excel now asks for where the numbers are (the sheet link and tab name, or the workbook, sheet and table) and fills them in; a pasted Google Sheets link is turned into its id, and Check my setup says what is still missing. The Sheets, Excel, Notion, Airtable and own-system files now run at the Feed's own time instead of always "Every day at 9", and every n8n file has a manual start so Execute workflow works.
