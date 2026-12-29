<!-- part: Numbers -->
<!-- covers: ee/hierarchies/src/**; terms: Hierarchy, Hierarchy Item, Hierarchy Number, Hierarchy cell, Item Access -->
<!-- screens: apps/web/src/app/hierarchies/** -->
# Hierarchies

A **Hierarchy** shows one number at every level of a breakdown, such as sales by region and country, with the figures below added up. Use it when many people each own a part and you want to see the whole.

Each entry is a **Hierarchy Item** with a name and an owner, under one other item or at the top. A number you put on the Hierarchy is a **Hierarchy Number**, and every item gets its own copy, a **Hierarchy cell**: a Metric with its own owner, target, comments and history.

Owners and Admins make and change Hierarchies. They see the figures of an item only where they own it or have access on it, as everyone else does (see [Let people see part of it](#let-people-see-part-of-it)). Making and changing them needs a paid plan; what you already have stays readable.

## Make one from a file

1. On **Metrics**, choose **Hierarchies**, then **New Hierarchy from a file**.
2. Prepare a CSV file with one row per item and the columns **Item**, **Parent** and **Owner email**. Leave **Parent** empty for a top item. **Download an example** gives you a file to fill in.
3. Fill in **Name**, **Starts in** (a month) and choose the **CSV file**.
4. Choose **Show the preview**. Nothing is made yet. You see each item with its parent and owner, and a warning for each unknown email.
5. Choose **Make this Hierarchy**. The Hierarchy's page opens.

Example: Northwind makes "Sales regions" with Sales at the top, DACH and Nordics below it, and the countries below those.

- If an owner's email is empty, or belongs to no Member of the Workspace, you own the item.
- A file is refused if an item has two parents or appears twice, items form a circle, a parent has no row of its own, there are more than 12 levels, or there are more than 1,000 items.

## Put numbers on it

1. Open the Hierarchy and find **Numbers**.
2. Give the number a **Name of the number** and, if it has one, a **Unit**.
3. Under **On the items above** choose **Added up from the items below** (such as bookings) or **Each item's own value only** (such as a satisfaction score).
4. Under **One value per** choose a day, week, month, quarter or year, and under **Over several periods** how values are combined.
5. Choose **Add the number**. It appears in the list with its unit and period, and every item gets its cell. Items you add later get theirs too.

Example: Northwind adds "Bookings" in €, one value per month, added up from the items below.

- A Hierarchy takes at most 10 numbers.
- A number whose values are never summed cannot be added up.
- Cells stay out of your ordinary lists of Metrics and do not count against your Metric limit.

## Name Submitters for many items

Only Submitters send values, so a new Hierarchy has nobody who can. Owners and Admins name them on many items at once.

1. Open the Hierarchy and find **Who submits** (it shows once there is a number). Under **People**, **Select all** ticks up to 20 at once and **Select none** clears them.
2. Choose **Add people** or **Remove people**.
3. Choose **Item and everything below it** and a **Number**, or **All numbers**.
4. Tick up to 20 people: Members, Guests or Contacts, yourself included.
5. Choose **Preview** to see how many numbers change, then confirm with **Add to … numbers** or **Remove from … numbers**.

- Nothing is sent to anyone when you do this: no first request goes out, as it would when you add a Submitter to a single Metric.
- Removing someone works as on a single Metric: their form links stop, messages still waiting to go out to them are not sent, and the values they sent stay.
- Each change is in the Audit Log.
- Items added or moved under the item later are not covered until you run this again.
- Adding needs a paid plan; removing does not.

## Fill in the figures

A cell takes values the way any Metric does: name someone under **Who submits** and Ziffr asks them, or let a [Feed](../guides/feeds.md#into-a-hierarchy) send them. An item with items below it takes its own figure the same ways. A person who is asked for several cells in the same run gets one message with one form for all of them. To set when cells are asked for, put them on a Workflow: on the Workflows page, **Add Metrics…** offers the cells you own.

### Send values from a file

1. Open **Hierarchies** and choose **Send values from a file** under the Hierarchy.
2. Choose **Download a file to fill in**. It lists the cells you are named to send values for and may see, with the period that last ended. You can also write your own file (CSV or a workbook) with the columns **Item**, **Number**, **Period** and **Value**, one row per cell.
3. Fill in **Value** and choose the file under **File (CSV or workbook)**. Rows without a value are left out.
4. Read the preview. Each row says whether it will be recorded, or why not.
5. Choose **Record … values**. You see one line for each value recorded.

Example: Anna, who is named on DACH, fills in 400,000 for Bookings in November 2026 and records it.

- A row is refused when the item or number is not known, the item takes no such number, you are not named to send it, or the period is locked or not a period. Write a period like `2026-03`, `Q1 2026` or `2026-03-02`.
- A number you sent yourself, on the web form or by pasting, that the period already holds is **Unchanged** and is not written again (where a new value replaces the old one).
- Approval, locked periods and notes work as they do for any value.
- A value for a period you have already filled replaces it.
- Only Submitters send values, Owners and Admins included. Add yourself first, on one cell or [on many items](#name-submitters-for-many-items).
- An item you may not see is answered like one that does not exist.
- A file holds up to 2,000 rows and 256 KB.

## Look at an item and what is below it

1. On **Metrics**, choose **Hierarchies**, then an item. An Owner or Admin can also tap an item's name on the Hierarchy. Every item page has a link of its own, which you can keep or send to someone who may see it.
2. With several numbers, choose one above the table.
3. Use the arrows next to the period for earlier and later periods. You first see the last completed period.
4. Tap a name under **Directly below** to go down, and use the path above the title to go back up.

Example: Jonas opens Sales and sees Bookings for November 2026: added up, how many are in, and each region below.

| On the page | What it says |
| --- | --- |
| **Added up** | The sum of everything below. |
| **Own figure** | What was recorded for the item itself. **(counts above)** marks one that the level above adds up. |
| **History and notes of the own figure** | Opens the item's cell. |
| **Target**, **Gap** | How far the figure is from the item's target. With items below, the added-up figure is compared, and the gap says **Not final** until every figure is in. An own figure that counts above is compared instead. |
| **In** | How many of the figures below have arrived, such as 231 of 250. |
| **Updating** | Something below changed and the sum is being worked out. Reload in a moment. |

You see an item, its path and the items below it only as far as your access reaches.

To set a target, open the item's cell and use its **Targets** tab, as for any Metric.

## See what is missing

1. On an item page, press the count next to **In**, such as **231 of 250**.
2. Read the list: where each missing figure sits, who is asked for it and when it was due.
3. Choose **Remind** to send the usual reminder to the people who owe the value.

- **Nobody is asked for it** means that no one has to send it.
- A value that is **Waiting for approval** or **Rejected** is not in the sum yet, so it is on the list too.
- The list is shown only if you may see every figure below the item, like the count itself.
- Where own figures count above, nothing below an item whose own figure is given is listed.
- **Remind** is there for a value that Ziffr has asked for and that has reached its Due Date, for the cell's owner and for Admins and Owners. Quiet Hours apply, and nobody gets two reminders within ten minutes.

## Change it from a month on

1. Open the Hierarchy. Pick a month under **As it stands in** and choose **Show** to see it as it was or will be.
2. Under **Change the items**, choose **What to do**: **Add an item**, **Move an item** or **End an item**.
3. Fill in the item, where it goes (**Under**) and **From the month**, then save.

Example: Northwind moves Austria under Nordics from January 2027. Earlier months keep it under DACH.

- A move takes everything below the item with it.
- An ended item counts until the month before. Move or end the items below it first.
- A change never touches earlier months.

## Change or remove a number

1. In **Numbers**, choose **Change** next to a number to change its name, unit, or how it behaves for the items above, then **Save the change**. The change reaches every item's cell.
2. Choose **Remove** to take a number off every item, then **Remove the number**.
3. To undo, choose **Bring back** under **Removed numbers**. Every item gets its number again, with the values it had.

- The period can only change while nothing is recorded for the number: no values, targets or projections.
- A removed number's values are kept, not deleted, but it no longer shows on the Hierarchy and takes no new values.
- You cannot bring one back while the Hierarchy has 10 numbers or another number has its name.
- While a number is removed, no single item's copy of it can be deleted or brought back on its own.

## Choose which figure counts above

An item with items below it can have two figures: the sum of what is below, and a figure of its own, such as the number a country lead reports. The own figure is recorded like any other value of the item's cell (by a Feed, a file, a reply or the form), with its history, notes and Approval. It never overwrites the sum.

1. In **Numbers**, find an added-up number. It says what the level above adds up.
2. Choose **Change what counts**.
3. Under **The level above adds up** choose **What is below** or **Own figure where given**, and the date under **From the period that holds**.
4. Choose **Save the setting**.

| Choice | What the level above adds up |
| --- | --- |
| **What is below** (default) | Each item's added-up figure. Own figures are only shown. |
| **Own figure where given** | Each item's own figure, or its added-up one where it has none. A given own figure counts as complete for the levels above, even while figures below it are missing. The item itself still shows how many of its figures are in. |

- The change applies from the period you choose, for every item. Earlier periods keep their sums, and changes made for later periods are replaced.
- The sums from that period on are worked out again, and the change is written in the Audit Log. A sum of old values that have already been condensed cannot be worked out again, so it is no longer shown.
- Where own figures count above, a person sees a sum only if they may see every figure in it, the own figures of the items in between included.

## Ask a lead for their number

The owner of an item with items below it is its lead. When a Workflow asks for their own figure of an added-up number, the question says what is below, such as **DACH, March 2026: what is below adds up to €1.11m (3 of 3 in).** They answer as they answer any question, and only their answer is recorded. Ziffr never fills in the sum as their figure.

To also tell each lead when everything below their item is in, tick **Tell each lead when everything below their item is in** next to an added-up number. Each lead gets one message per item and period, without any figure, with a link to the item. A lead is told only if they may see every figure below the item: owning the item alone is not enough, so give them access on it. It covers the current period and the one before. Removing the number, or changing it to or from an own figure, switches this off: the message to leads is now off; turn it on again if you want it.

- The question waits until everything below is in, at the latest until the Due Date. Then it goes with the count of what is still missing.
- It can only wait while Ziffr has another day to ask on, on or before the Due Date, and while the same period is still being worked on. A daily number has none, and neither has an Asking Schedule with no further day until then, such as once a month: the lead is then asked at once, with the count of what is missing.
- The sum is worked out when the message is sent, by email, Slack, Teams, Telegram or WhatsApp. Someone who may not see every figure in it is asked without it. The Outbox shows the question without the sum.
- A question with a sum is sent by itself, not gathered with others.
- A WhatsApp message outside the 24-hour chat uses an approved template, which has no room for the sum.

## Let people see part of it

1. On the Hierarchy, find **Who sees what**.
2. Choose a **Person or Group** and an **Item**.
3. Choose **Give access**. They see every number at that item and at every item below it, and nothing above or beside it.
4. **Remove** takes the access away. Access given on an item higher up still applies.

Example: Northwind gives Anna access on DACH, so she sees DACH, Germany and Austria, not Sales or Nordics.

- When an item moves, what they see moves with it.
- Access works the same for a Guest: they see only what it covers.
- Owning an item gives you its own numbers, not those of the items below it. Give the owner access if they should see them.
- Naming someone as a Submitter of a cell does not let them open it. They can still send the value by their form link or by replying when Ziffr asks. They are told only that a value is already there, not what it is, even if they sent it themselves.
- The Approver of a cell is someone who may see it, and a cell is not handed over to another owner on its own. No named Approver is passed over: while one of them lacks access, the value waits for Approval. Give every Approver access on the item, then enter the value again.
- A cell cannot be shared by itself, added to a Release List, shown by a View Link or sent outside the Workspace, and a deck that shows one cannot be mailed. A dashboard or deck that shows a cell gives nobody sight of it.
- When an item ends, access from the items above stops reaching it. Access given directly on the ended item keeps working until someone removes it.

## Read it from a program or an assistant

- An Access Key with `metrics:read` reads a Hierarchy, its items and their sums, with the access of the person who made the key. See [the API guide](../guides/api.md#hierarchies).
- An AI assistant connected over MCP does the same with `list_hierarchies` and `get_hierarchy_item`.
- Ask Ziffr has the same two lookups, in the chat apps and in the Inbox of your Nordwind Workspace, on a Workspace where it answers open questions ([Ask Ziffr in chat](06-connecting.md#ask-ziffr-in-chat)). Ask, for example, "how is DACH doing this month?" or "what is below Sales in March?". You can also ask who has not delivered, how an item changed against the period before and which item directly below has the highest figure; Ziffr writes those lines and compares itself. Ask for two levels ("each region and the countries below it") and Ziffr reads and lists them, and says so if it could not show every level. A question in German is answered with German words and month names; the names of items and numbers stay as typed. Who is asked for a missing figure is written into your answer only, and the model is not told. A change is given only where both periods have a complete figure. With Memory on you can ask a follow-up ("and which country is the biggest there?"): only your question and which items, number and period it was about are remembered, not words, figures or names of who is asked. If your access to one of those items is taken away, that part of the conversation is no longer used.

You get one line per item with the added-up figure and how many are in, the item's own figure, its Target and the gap, with the same numbers as on the Hierarchy page. A sum that is not complete says so. What you may not see is not named and not counted.

## Related

- [Metrics](10-metrics.md)
- [Managing Metrics](12-managing-metrics.md)
- [Offered Metrics](16-offered-metrics.md)
- [Feeds](../guides/feeds.md#into-a-hierarchy)
- [API guide](../guides/api.md#hierarchies)
