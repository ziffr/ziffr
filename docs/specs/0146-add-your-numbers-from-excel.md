# Add your numbers from Excel

Extends Paste values (spec 0026) for a person who keeps their numbers in Excel and writes no code.

- A dropped workbook with a tab named "Ziffr" (any capitals) is read from that tab alone, in the browser; only its cells are sent. Numbers are written in the Workspace's Number Style and days as ISO dates, so no locale misreads them. Other tabs behave as before.
- A name Ziffr does not know can be created from the preview, ticked by default: owned by the person, who is its one Submitter, with the period read from the dates (monthly by default), newest value wins. The person needs the create permission; the plan's Metric limit leaves the rest out and names them. Guests and the demo create nothing.
- New Metrics go on a dashboard "My numbers" that only its owner sees. One that has a Share, a pending Invitation share or a View Link is left alone and a new private one is made, so sending never shows a number to anyone.
- The preview says new, changed (with the earlier value) and unchanged; spreadsheet errors are refused with their cell.
- Metrics created this way carry `added_from_paste`; their email Prompts and reminders to a member end in the button "Add my numbers", a plain link to the page, which asks for sign-in.
