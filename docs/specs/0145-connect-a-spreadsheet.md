# 0145: Connect your Google Sheet, connect your Excel workbook

Two pages, `/connect-google-sheet` and `/connect-excel`, for Starter Kits and numbers that are filled from a spreadsheet. Owners and Admins only.

## Decisions

- One Feed per Workspace and spreadsheet; `sheet_connections` records it and the cells each Metric is read from.
- Only numbers the person may change are listed, sent or handed out. Unticking a number takes the Feed's Token from it.
- Both pages end in one downloaded n8n workflow (owner, 2026-12-29). The script and key buttons left the pages; the spreadsheets guide keeps the script as the way by hand.
- Numbers are picked by clicking in a copy of the file, read in the browser only. Nobody types a cell address. The picker is a component of its own, for later pages.
- The pasted link of the real file is checked on the server and written into the workflow, so n8n asks for no file choice.
- The downloaded file holds the Feed Key, so that one import is enough (accepted by the owner). The page says to keep it private and where to revoke it. The key can only send this Feed's numbers.
- Only tab names, cell addresses and the file's id or link reach a workflow, checked on the server.
- Power Automate stays in the guide, marked untried.

## Not covered

Dashboards and decks of the Starter Kit, numbers kept once for each salesperson, team or the like (the Starter Kit's set-up makes those), and removing a connection from the page.
