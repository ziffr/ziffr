# View Links

A View Link shows one dashboard or deck to someone outside your team, such as an investor or a board member, without a login. They see that page and nothing else, and cannot change or ask anything.

## Share a dashboard with a link

Example: send the Northwind dashboard to a board member.

1. Open the dashboard. Only its owner can make links; a Guest cannot.
2. Open the **⋯** menu and choose **View links…**. On a deck the steps are in [Sharing a deck](../user-guide/20-decks-and-themes.md#sharing-a-deck).
3. In **For**, write who it is for, such as "Board member".
4. Check **Works until**. It starts at 30 days from today and can be at most 90.
5. Under **Shows**, keep **Live numbers, until the link ends**, or pick a Snapshot to show the numbers of one period frozen. Take the Snapshot first: see [View Links](../user-guide/18-findings-and-sharing.md#view-links).
6. Leave **Show names** off for anyone outside the team: then the link says "Someone" instead of a name.
7. Press **Make link and copy it** and send the link.

The link joins the list in the panel with what it shows and its end date. Ziffr shows the address only once. If you lose it, revoke the link and make a new one.

## End a link

Press **Revoke** in the same panel. The link stops at once. It also stops on its end date.

## See all links of the Workspace

Open **[Connections → Going out → Links that show data](https://app.ziffr.net/connectors/going-out/links)**. It lists View Links, Calendar Links and Spreadsheet Links.

## Rules

- Anyone who has the link can see what it shows, until it ends.
- A live link shows only what the dashboard held when you made it. Widgets and Metrics you add later stay out.
- A Widget that follows a Tag has to be fixed to a list first; the panel offers **Fix the list**.
- Numbers offered by another Workspace are counted in the panel, never named.
- A link keeps working in one browser for 12 hours after it was opened. The visitor's browser must allow cookies.
- A program can make links through the API with an Access Key that has **Manage View Links**: see [Access Keys](access-keys.md).
- For named people who should come back and see releases over time, use a [Release List](../user-guide/21-release-lists.md).

## Related

- All the ways out: [Ways in and out](ways-in-and-out.md).
