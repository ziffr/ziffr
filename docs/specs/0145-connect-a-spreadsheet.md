# 0145: Connect your Google Sheet, connect your Excel workbook

Two pages, `/connect-google-sheet` and `/connect-excel`, for Starter Kits and numbers that are filled from a spreadsheet. Owners and Admins only.

## Decisions

- One Feed per Workspace and spreadsheet; `sheet_connections` records it and the cells each Metric is read from.
- Only numbers the person may change are listed, sent or handed out. Unticking a number takes the Feed's Token from it.
- Only tab names and cell addresses reach a script or workflow, checked and escaped on the server.
- Google gets the script of the [spreadsheets guide](../guides/spreadsheets.md) with the rows filled in; it adds the `Ziffr` tab only when missing, so edits in the sheet stay.
- Excel gets the existing n8n template with the cells filled in. Power Automate stays in the guide, marked untried.

## Not covered

Dashboards and decks of the Starter Kit, numbers kept once for each salesperson, team or the like (the Starter Kit's set-up makes those), and removing a connection from the page.
