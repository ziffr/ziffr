<!-- part: Screen by screen -->
<!-- covers: ee/hierarchies/src/**; terms: Hierarchy, Hierarchy Item, Hierarchy Number, Hierarchy cell, Item Access -->
<!-- screens: apps/web/src/app/hierarchies/** -->
# Hierarchies

A **Hierarchy** is how something breaks down, such as your sales organisation by region and country, or your product range. Each entry is a **Hierarchy Item** with a name and an owner, and it sits under one other item or at the top.

Owners and Admins of a Workspace can see and change Hierarchies. Other people see the items they have access on (see [Let people see part of it](#let-people-see-part-of-it)). Making and changing them needs a paid plan; what you already have stays readable.

## Make one from a file

On **Metrics**, choose **Hierarchies**, then **New Hierarchy from a file**.

1. Prepare a CSV file with one row per item and the columns **Item**, **Parent** and **Owner email**. Leave **Parent** empty for a top item. **Download an example** gives you a file to fill in.
2. Give the Hierarchy a name, say which month it starts, and choose your file.
3. Choose **Show the preview**. Nothing is made yet. Look at it, then choose **Make this Hierarchy**. You get exactly what you saw.

If an owner's email is empty, or belongs to no Member of the Workspace, you own the item. The preview says so for each unknown email.

Ziffr refuses a file in which an item has two parents or appears twice, items form a circle, a parent has no row of its own, there are more than 12 levels, or there are more than 1,000 items.

## Change it from a month on

Open a Hierarchy and pick a month under **As it stands in** to see the Hierarchy as it was or will be. Under **Change the items** you can:

- **Add an item** under another one, from a month on.
- **Move an item**, with everything below it, from a month on.
- **End an item** from a month on. It counts until the month before. Move or end the items below it first.

A change never touches earlier months: a country that moves to another region in April still belongs to the old region in March.

## Put numbers on it

Open a Hierarchy and go to **Numbers**. Give the number a name, a unit if it has one, say what one value stands for (a day, a week, a month, a quarter or a year) and how it behaves for the items above (**On the items above**):

- **Added up from the items below**, such as revenue.
- **Each item's own value only**, such as a satisfaction score.

A Hierarchy takes at most 10 numbers. A number whose values are never summed cannot be added up.

Every item gets its own copy of each number, called a **Hierarchy cell**: a Metric with the item's owner, its own target, comments and history. Items you add later get theirs too. Cells stay out of your ordinary lists of Metrics and do not count against your Metric limit.

## Change or remove a number

Next to each number are **Change** and **Remove**. You can change its name, unit and how it behaves for the items above, and the change reaches every item's copy. The period can only change while nothing is recorded for the number, no values, targets or projections.

**Remove** asks you first. The number then leaves every item: its recorded values are kept, not deleted, but it no longer shows on the Hierarchy and takes no new values. To undo it, choose **Bring back** under **Removed numbers**: every item gets its number again, with the values it had. You can't bring one back while the Hierarchy has 10 numbers or another number has its name. While a number is removed, no single item's copy of it can be deleted or brought back on its own.

## Fill in the figures

A cell takes values the way any Metric does: name someone under **Who submits** on the cell and Ziffr asks them, or let a [Feed](../guides/feeds.md#into-a-hierarchy) send them. An item with items below it takes its own figure the same ways. A person who is asked for several cells in the same run gets one message with one form for all of them.

### Send values from a file

For many cells at once, open **Hierarchies** and choose **Send values from a file** under the Hierarchy.

1. Choose **Download a file to fill in**. It lists the cells you are named to send values for under **Who submits**, with the period that last ended. You can also write your own file (CSV or a workbook) with the columns **Item**, **Number**, **Period** and **Value**, one row per cell.
2. Fill in **Value** and choose the file. Rows without a value are left out.
3. Read the preview. Each row says what it would do, or why not: the item or number is not known, the item takes no such number, you are not named to send it, the period is locked or not a period. A number you sent yourself, on the web form or by pasting, that the period already holds is **Unchanged** and is not written again (where a new value replaces the old one).
4. Choose **Record**. Approval, locked periods and notes work as they do for any value.

Only Submitters send values, Owners and Admins included: to upload for a cell, first add yourself, for many items at once, as described in [Name Submitters for many items](#name-submitters-for-many-items) (or under **Who submits** on a single cell). An item you may not see is answered like an item that does not exist. A file holds up to 2,000 rows and 256 KB.

## Name Submitters for many items

Only Submitters send values, so a new Hierarchy has nobody who can. Owners and Admins name them for many items at once: open the Hierarchy and go to **Who submits**.

1. Choose **Add people** or **Remove people**.
2. Choose an item. The change covers it and everything below it, as the Hierarchy stands today.
3. Choose one number, or **All numbers**.
4. Pick up to 20 people: Members, Guests or Contacts, yourself included.
5. Press **Preview** to see how many numbers change, then confirm.

Nothing is sent to anyone when you do this: no first request goes out, as it would when you add a Submitter to a single Metric. Removing someone works as it does there: their form links stop, messages still waiting to go out to them are not sent, and the values they sent stay. Each change is in the Audit Log. Items added or moved under the item later are not covered until you run it again. Adding needs a paid plan; removing does not.

## Choose which figure counts above

An item with items below it can have two figures: the sum of what is below, and a figure of its own, such as the number a country lead reports. The own figure is recorded like any other value of the item's Hierarchy cell (by a Feed, a file, a reply or the form), with its history, notes and Approval. It never overwrites the sum.

For each number that is added up, the **Numbers** card says what the level above adds up. Choose **Change what counts** to set it, for every item:

- **What is below** (the default): each item's added-up figure. Own figures are only shown.
- **Own figure where given**: each item's own figure, or its added-up one where it has none. A given own figure counts as complete for the levels above, even while figures below it are missing. The item itself still shows how many of its figures are in.

The change applies from the period you choose. Earlier periods keep their sums, and changes made for later periods are replaced. The sums from that period on are worked out again, and the change is written in the Audit Log. A sum of old values that have already been condensed cannot be worked out again, so it is no longer shown.

Where own figures count above, a person sees a sum only if they may see every figure in it, the own figures of the items in between included.

## Look at an item and what is below it

On **Metrics**, choose **Hierarchies**, then an item. An Owner or Admin can also tap an item's name in the list of items on the Hierarchy. Every item has a page with a link of its own, which you can keep or send to someone who may see it.

The page shows the item's figures, then one table with the items directly below it:

- **Added up**: the sum of everything below. **Own figure**: what was recorded for the item itself. Both show side by side. **(counts above)** marks an own figure that the level above adds up. **History and notes of the own figure** opens the item's cell.
- **Target** and **Gap**: how far the figure is from the item's target. For an item with items below it, the added-up figure is compared, and the gap says **Not final** until every figure is in. An own figure that counts above is compared instead.
- **In**: how many of the figures below have arrived, such as 231 of 250.

**Updating** means something below changed and the sum is being worked out; reload the page in a moment. Tap a name to go down, and use the path above the title to go back up. With several numbers, choose one above the table. The arrows next to the period show earlier and later periods. You first see the last completed period.

You see an item, its path and the items below it only as far as your access reaches.

## See what is missing

While figures are still missing, press the count, such as **231 of 250**. The list below the item shows each one that is missing: where it sits, who is asked for it and when it was due. **Nobody is asked for it** means that no one has to send it. A value that is **Waiting for approval** or **Rejected** is not in the sum yet, so it is on the list too. The list is shown only if you may see every figure below the item, like the count itself. Where own figures count above, nothing below an item whose own figure is given is listed, because that figure stands for all of it.

**Remind** sends the usual reminder to the people who owe the value. It is there once the value is due, for the cell's owner and for Admins and Owners. Quiet Hours apply, and nobody gets two reminders within ten minutes.

## Read it from a program or an assistant

An Access Key with `metrics:read` reads a Hierarchy, its items and their sums, with the access of the person who made the key: see [the API guide](../guides/api.md#hierarchies). An AI assistant connected to Ziffr over MCP does the same with `list_hierarchies` and `get_hierarchy_item`. Ask Ziffr has the same two lookups, in the chat apps and in the Practice Inbox, on a Workspace where it answers open questions ([Ask Ziffr in chat](04-connecting.md#ask-ziffr-in-chat)). Ask, for example, "how is DACH doing this month?" or "what is below Sales in March?". You get one line per item with the added-up figure and how many are in, the item's own figure, its Target and the gap, with the same numbers as on the Hierarchy page. A sum that is not complete says so. You can also ask who has not delivered, how an item changed against the period before and which item directly below has the highest figure. Ask for two levels ("each region and the countries below it") and Ziffr reads and lists them, and says so if it could not show every level. A question in German is answered with German words and month names; the names of items and numbers stay as typed. Ziffr writes those lines and does the comparing itself. Who is asked for a missing figure is written into your answer only, and the model is not told. A change is given only where both periods have a complete figure.

With Memory on, you can ask a follow-up such as "and which country is the biggest there?". What is remembered of such an answer is only your question and which items, number and period it was about, not its words, figures or the names of who is asked. If your access to one of those items is taken away, that part of the conversation is no longer used.

It answers from your access only: what you may not see is not named and not counted into what you are told.

## Ask a lead for their number

The owner of an item with items below it is its lead. When their own figure of an added-up number is asked by a Workflow, the question says what is below, such as **DACH, March 2026: what is below adds up to €1.11m (3 of 3 in).** They answer as they answer any question, and only their answer is recorded. Ziffr never fills in the sum as their figure.

- The question waits until everything below is in, on the Due Date at the latest, then with the count of what is still missing. It can only wait while Ziffr has another day to ask on, on or before the Due Date and while the same period is still being worked on. A daily number has none, and neither has an Asking Schedule with no further day until then, such as one that asks once a month: the lead is then asked at once, with the count of what is missing.
- The sum is worked out for the person at the moment the message is sent, by email, Slack, Teams, Telegram or WhatsApp. Someone who may not see every figure in it is asked without it. The Outbox shows the question without the sum.
- A question with a sum is sent by itself, not gathered with others into one message.
- A WhatsApp message outside the 24-hour chat uses an approved template, which has no room for the sum.

To also tell each lead when everything below their item is in, tick **Tell each lead when everything below their item is in** next to an added-up number in the **Numbers** card. Each lead gets one message per item and period, without any figure, with a link to the item. It covers the current period and the one before.

## Let people see part of it

Under **Who sees what**, choose a person or a Group, then an item, then **Give access**. They see every number at that item and at every item below it, and nothing above or beside it. When an item moves, what they see moves with it.

- Access works the same for a Guest: they see only what it covers.
- Owning an item gives you its own numbers, not the numbers of the items below it. Give the owner access if they should see those.
- Naming someone as a Submitter of a cell does not let them open it. They can still send the value by their form link or by replying when Ziffr asks. They are told only that a value is already there, not what it is, even if they sent it themselves.
- The Approver of a cell is someone who may see it, and a cell is not handed over to another owner on its own. No named Approver is passed over: while one of them lacks access, the value waits for Approval. Give every Approver access on the item, then enter the value again.
- A cell cannot be shared by itself, added to a Release List, shown by a View Link or sent outside the Workspace, and a deck that shows one cannot be mailed. A dashboard or deck that shows a cell gives nobody sight of it.

**Remove** takes the access away. Access given on an item higher up still applies.

When an item ends, access from the items above stops reaching it. Access given directly on the ended item keeps working until someone removes it.
