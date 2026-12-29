# 0145: Connect your Google Sheet, connect your Excel workbook

Two pages, `/connect-google-sheet` and `/connect-excel`, for Starter Kits and numbers that are filled from a spreadsheet. Owners and Admins only.

## Decisions

- One Feed per Workspace and spreadsheet; `sheet_connections` records it.
- Only numbers the person may change are listed or sent. Unticking a number takes the Feed's Token from it.
- Both pages end in one downloaded n8n workflow (owner, 2026-12-29). The script and key buttons left the pages; the spreadsheets guide keeps the script as the way by hand.
- No clicking screen (owner, 2026-12-29, flow route B). The workflow reads the tab named `Ziffr` (Name, Period, Value; or names down, periods across) and matches names to the ticked Metrics. An unknown name, or one that two of them share, is reported in the run and not created. Creating numbers is the paste-values page's job.
- The numbers of the last import from a `Ziffr` tab are ticked. No record says so directly: it is read from the intake log's paste marks.
- The pasted link is checked on the server and written into the workflow, so n8n asks for no file choice. A SharePoint or Teams link uses the generic Microsoft OAuth2 sign-in with `Sites.Read.All`, because the Excel sign-in has no site scopes.
- The downloaded file holds the Feed Key, so that one import is enough (accepted by the owner). The page says to keep it private and where to revoke it. The key can only send this Feed's numbers. A new download ends the keys of the earlier files these pages made for that Feed.
- Power Automate stays in the guide, marked untried.

## Not covered

Dashboards and decks of the Starter Kit, numbers kept once for each salesperson, team or the like (the Starter Kit's set-up makes those), and removing a connection from the page.
