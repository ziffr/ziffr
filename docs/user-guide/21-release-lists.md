<!-- part: Present and understand -->
<!-- screens: apps/web/src/app/r/**, apps/web/src/app/settings/release-lists/** -->
<!-- covers: ee/release-lists/src/recipient*.ts, ee/release-lists/src/release-lists.ts, ee/release-lists/src/publisher-domain.ts, ee/release-lists/src/release-notices.ts, ee/release-lists/src/release-reminder*.ts; terms: Recipient, Release -->
# Release Lists

With a **Release List** you send chosen numbers to named people outside your Workspace, who confirm that they have taken note. Use it when investors, partners or members should get a figure only after you release it, with the reason for it.

The first part is for the Owner. The second is for a **Recipient**, someone who was invited.

Only an Owner has the page [Connections → Going out → Release Lists](app:/connectors/going-out/release-lists), and only where the plan includes Release Lists. Otherwise the page says so.

## Verify your company's domain

People you invite see that the numbers come from your company's domain. Do this once, before you invite anyone. Your own sign-in address has to be on that domain.

1. Under **Your domain**, type it, for example northwind.example, and choose **Claim domain**.
2. Ziffr shows one TXT record with a **Name** and a **Value**, each with a copy button.
3. Add the record where the domain's DNS is managed. Wait a few minutes.
4. Choose **Check now**.

The answer says one of these: verified, no record found yet, the record does not match, it could not be looked up just now (try again in a few minutes), or you tried too often (wait). A name that is not a public domain is refused under the field.

Ziffr looks for the record again each time you invite someone or tell people. If it is gone or changed, the domain shows as not verified, and you cannot invite or tell until you put it back and check again. A lookup that only failed changes nothing. **Claim this domain instead** switches to another domain. **Release the domain** lets it go: what you published stays, and inviting again needs a new check.

## Make a list and add Metrics

1. Under **New list**, type a **Name**, such as "Northwind investors", and choose **Make list**.
2. Under **Add a Metric**, choose Revenue.
3. Choose **Add to this list**. The Metric says "Not released yet."

If people are already on the list, Ziffr first names them, because they would see the Metric. Choose **Yes, add it** or **Cancel**. A list shows its Metrics in order.

## Invite a Recipient

1. Under the list, type one email address, for example the address of an investor.
2. Choose **Invite**.
3. Ziffr says that the invitation email was sent. If it says that the invitation was saved but no email went out, send them the link to `/r` yourself.

The form stays disabled, with the reason, until your domain is verified and the list holds a Metric. Ziffr also checks your plan's number of Recipients and a limit per hour. Each Recipient shows where they stand: invited and not signed in yet, signed in, access ended, or access ended with everything hidden.

## Publish a Release

A **Release** is a copy of a Metric's latest value as it is now, with your reason.

1. Under the Metric in the list, type why the number is new or changed, for example "November closed". The reason is required.
2. Choose **Publish and tell people**. Only a final value can be released. If it waits for approval, was sent back or is still a running total, Ziffr says so and publishes nothing.
3. The Release appears under **Releases**. Below it you see who was told.

If the number and period are the same as the last Release, Ziffr says "Nothing changed since the last Release" and tells nobody.

| The line under a Release says | Meaning |
| --- | --- |
| how many were told | The notice went out. |
| how many are not told yet, or failed | A send limit, a stop request or a failed send. Choose **Tell the others again**. If it keeps happening, check your domain. |
| waiting for the Recipient to sign in | They were invited but have not signed in yet. |
| nobody was told | Your plan or your domain check lapsed. |

Releases are grouped by Metric, the latest first; older ones are under **Earlier Releases**. Only the latest Release of a Metric can be withdrawn or told again. To take back the latest one, choose **Withdraw**, give the reason and choose **Withdraw this Release**.

## Be reminded to publish

1. Under the list, find **Remind me to publish**. It is **Off** by default.
2. Choose **Every week**, **Every month**, **Every quarter**, **Every half year** or **Every year**.
3. Choose **Working days after the period ends**: 0 to 20 (3 to start with; 0 is the day after it ends). For a week, 0 to 4. A week starts on the day your Workspace starts its week on.

Ziffr then messages you (by email or the way you chose, after your quiet hours) on that day at your Workspace's run hour: "Time to publish the results of your list", with the Metrics that have new values and a link to this page. It comes once per period, and not when nothing has a new final value or your plan no longer includes Release Lists. It publishes nothing and tells nobody on the list.

## End someone's access

| Button | What happens |
| --- | --- |
| **Revoke access** | Asks you to confirm with **Yes, revoke access**. The Recipient keeps what was published up to now, unless you tick **Also hide everything now**. |
| **Hide everything now** | For a Recipient whose access ended and who still sees old Releases. Asks you to confirm. It cannot be undone. |
| **Erase this Recipient's data** | Asks you to confirm with **Erase their data**. Their address and confirmations are deleted from all your lists in this Workspace and all their access ends. It cannot be undone. |

If the person who owns a list deletes their account, the list and its Releases stay, without their name. The list is marked as ended: it publishes and tells nobody, and nothing can be added. Another Owner can still see it and withdraw a Release. If the Workspace is deleted, everything goes.

## Plans and trials

In a free trial you can invite a small number of Recipients: 5 unless the service sets another number, counted over all Owners, lists and Workspaces of the trial. Invitations and notices count towards the trial's daily message limits, and invitations also towards its invitation emails. A held invitation is not sent. When the trial ends and you have not upgraded, nothing more is sent and nothing is deleted. Without the plan, inviting is hidden, but you can still read, withdraw and end access.

## For Recipients: numbers shared with you

A Recipient reads the numbers an Owner released to them. No Ziffr account or password is needed.

### Sign in

1. Open the invitation email and go to the address it names, or open `/r` on that site.
2. Type the address you were invited with and choose **Send me a link**.
3. The page says "Link sent to" your address. Check your spam folder too. It says the same whether or not the address was invited.
4. Open the link in the same browser, within 30 minutes. It works once.

In another browser it says the link does not work in this browser: open it where you asked, or ask for a new one. A used, late or cut-off link says so. **Use another address** takes you back.

### Read and confirm

The page shows each list you were invited to, the Owner's verified domain, and for each number its value, period, release date and reason. It shows only what was released. If the Owner withdraws the latest Release, you see the one before it again. If none is left, the number says "This number was withdrawn." A spreadsheet address set to **Always the latest** says "withdrawn".

Choose **I have taken note of this number** under a current number to tell the Owner you saw it. Ziffr keeps who confirmed and when, and the Owner sees how many confirmed. You can read and confirm, nothing else.

### Use the numbers in a spreadsheet

1. Under the list, open **Use in a spreadsheet**.
2. Choose **These numbers as they are now** (they stay as they were; a row says "newer available" after a newer Release) or **Always the latest**.
3. Choose **Make an address**, then **Copy the address**. It is not shown again.
4. In Google Sheets, type `=IMPORTDATA("the address"; ","; "en_US")`. In Excel, use Data, Get Data, From Web.

Keep the `"en_US"` at the end: the file writes decimals with a point, and without it a sheet set to German or another language with a decimal comma turns some into text or dates. If your formula has only the address, add `; ","; "en_US"` before the closing bracket. A cell that still shows a date afterwards needs **Format**, **Number**, **Automatic**.

Each row has the number, unit, period (a full date such as 2026-11-01), value, version and status. "withdrawn" has no value. "unmaintained" says the Owner no longer keeps the number up to date. Anyone with the address can read the list, so keep it private. **Stop this address** ends it.

### When your access ends

You keep what you could see up to that moment, marked with the date, and nothing released later. You cannot confirm any more. The Owner may also hide everything, and then you see nothing. If your data is erased, your access ends completely. If the Owner's account is deleted, you keep every Release and see that the list has ended.

## Related

- [Findings and sharing](18-findings-and-sharing.md)
- [Connections and data](27-connections-and-data.md)
