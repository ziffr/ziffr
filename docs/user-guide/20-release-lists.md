<!-- part: Screen by screen -->
<!-- screens: apps/web/src/app/r/**, apps/web/src/app/settings/release-lists/** -->
<!-- covers: ee/release-lists/src/recipient*.ts, ee/release-lists/src/release-lists.ts, ee/release-lists/src/publisher-domain.ts, ee/release-lists/src/release-notices.ts, ee/release-lists/src/release-reminder*.ts; terms: Recipient, Release -->
# Release Lists

A **Release List** is a list of Metrics that an Owner tells named people outside the Workspace about. This chapter has two parts: the Owner's screen, then what a Recipient sees.

## For Owners: setting up Release Lists

Only an Owner has this page, and only where your plan includes Release Lists; otherwise the page says so in one sentence. It is under [Connections → Going out → Release Lists](app:/connectors/going-out/release-lists).

**In a free trial** you have Release Lists with a small number of Recipients: 5 unless the service sets another number, counted over all Owners, lists and Workspaces of the trial. Invitations and notices count towards the trial's daily limits for messages, and invitations also towards its invitation emails; one that is held is not sent. When the trial ends and you have not upgraded, nothing more is sent and nothing is deleted.

**Your domain.** Enter your company's domain and press **Claim domain**. Your own sign-in address has to be on that domain. Ziffr shows one TXT record, a name and a value, each with a copy button. Add it where the domain's DNS is managed, wait a few minutes and press **Check now**. The answer says verified, that we found no record yet, that the record does not match, that it could not be looked up just now (try again in a few minutes), or that you tried too often and should wait. A verified domain shows **Check now** too: Ziffr also looks for the record again whenever you invite someone or tell people. If the record is gone or has changed, the domain shows as not verified again with the same record to put back, and nobody can be invited or told until you check it again; a lookup that merely failed changes nothing. A name that is not a public domain is answered under the field of **Use another domain**. **Release the domain** lets it go; what you published stays, and inviting again needs a new check.

**Lists.** Give a new list a name and press **Make list**. Each list shows its Metrics in order and its Releases. A list with no Metric says so; if your Workspace has none, it links to creating one. To add a Metric, choose it and press **Add to this list**. If people are already on the list, Ziffr first names them and asks you to confirm, because they would see the Metric.

**Publish a Release.** Under a Metric, say why the number is new or changed (the reason is required) and press **Publish and tell people**. The Release is a copy of the latest value as it is now. Publishing the same number for the same period again changes nothing: Ziffr says "Nothing changed since the last Release" and tells nobody. Releases are grouped by Metric, the latest first, and older ones are collapsed under **Earlier Releases**; only the latest Release of a Metric can be withdrawn or told again. Under it you see who was told: how many were told, how many are not told yet (a send limit, a stop request or a failed send held them; if this keeps happening the line suggests pressing **Tell the others again** or checking your domain), how many are waiting for the Recipient to sign in, and whether nothing went because your plan or your domain check lapsed. If your domain is no longer verified, the line says so and gives the count already told; if the domain's record could not be looked up just now, it says that instead. **Tell the others again** tries the ones not told yet and says, for example, "2 told, 1 waiting to sign in". Under a list's name you see how many people are invited. **Withdraw** takes a Release back, with a reason.

**Be reminded to publish.** Under each list, **Remind me to publish** is Off by default. Choose **Every week**, **Every month**, **Every quarter**, **Every half year** or **Every year**, and then **Working days after the period ends** (0 to 20, and 3 to start with; 0 means the day after it ends; for a week 0 to 4, so the reminder comes inside the next week). A week is the seven days from the day your Workspace starts its week on, in your Workspace's time zone. Ziffr then emails you, or messages you the way you chose in your settings and after your quiet hours, on that working day after the period ends, at your Workspace's run hour: "Time to publish the results of your list: these 3 Metrics have new values since the last Release", with the Metrics you can see and a link back to this page. It comes once per period, and not at all when nothing has a new final value or when your plan no longer includes Release Lists. It publishes nothing and tells nobody on the list: Ziffr never refreshes a list by itself, so you still review and press **Publish and tell people**.

**Recipients.** Under each list, type one email address and press **Invite**. Ziffr checks your domain again, your plan's number of Recipients and a limit per hour; if one stops you, it says which in plain words. Each Recipient is shown with where they stand: invited and not signed in yet, signed in, access ended, or access ended with everything hidden. It also says whether the invitation email went out. Sometimes the invitation is saved but no email goes out; then the page says so, and you share the link to `/r` yourself. Until your domain is verified and the list holds a Metric, the form is disabled and says why. Inviting is hidden when your plan no longer includes Release Lists; everything below still works.

- **Revoke access** asks you to confirm. The Recipient keeps what was published up to now, unless you tick **Also hide everything now**.
- **If the Owner is deleted.** When the person who owns a list deletes their account, the list and its Releases stay, because the numbers are the Workspace's, and their name goes. The list is marked as ended: it publishes and tells nobody, and nothing can be added to it. Another Owner of the Workspace still sees it on this page and can withdraw a Release. If the Workspace itself is deleted, everything goes.
- **Hide everything now** appears for a Recipient whose access ended and who still sees what was published. It cannot be undone.
- **Erase this Recipient's data** asks you to confirm. Their address and confirmations are deleted from all your lists in this Workspace, all their access ends, and this cannot be undone.

## For Recipients: numbers shared with you

A **Recipient** is someone outside your Workspace whom an Owner invited, by email address, to read the numbers of a Release List. This chapter is for that person. They need no Ziffr account and no password.

## Signing in

1. Open the invitation email and go to the address it names, or open `/r` on the same site.
2. Enter the address you were invited with and press **Send me a link**. The page then says "Link sent to" your address, and reminds you to check your spam folder; **Use another address** takes you back to the form. It says the same whether or not the address was invited.
3. Open the link in the same browser you asked from, within 30 minutes. It works once. In another browser it says "This link does not work in this browser": open it in the browser where you asked (the link in the email still works there), or ask for a new link. A link used a second time says it was already used, a late one says it has expired, and one that is cut off says it no longer works: ask for a new one.

## What you see

The page shows each list you were invited to, the Owner's verified domain, and for each number its current value, its period, when it was released and why. It shows only what the Owner released: never a draft, a Metric, a Workspace or another Recipient. A number that was withdrawn is marked as withdrawn. A list with nothing released yet says so.

## Confirming a number

Press **I have taken note of this number** under a current number. Ziffr keeps who confirmed and when, and the Owner sees how many confirmed. Pressing again changes nothing. You can read and confirm; you can change nothing else.

## Using the numbers in a spreadsheet

Under each list, **Use in a spreadsheet** makes an address that a spreadsheet can read. Choose **These numbers as they are now** (they stay as they were, and a row says "newer available" when the Owner released a newer one) or **Always the latest**, then press **Make an address**. Copy it at once; it is not shown again. In Google Sheets type `=IMPORTDATA("the address"; ","; "en_US")`; in Excel use Data, Get Data, From Web. Keep the `"en_US"` at the end: the file writes decimals with a point, and without it a sheet set to German or another language with a decimal comma turns some into text or dates. If your formula has only the address, add `; ","; "en_US"` before the closing bracket; a cell that still shows a date afterwards needs **Format**, **Number**, **Automatic**. Each row has the number, unit, period (a full date such as 2026-11-01), value, version and status: "withdrawn" has no value to use, and "unmaintained" says the Owner no longer keeps the number up to date. Anyone with the address can read the list, so keep it private; **Stop this address** ends it.

## When your access ends

If the Owner ends your access, you keep what you could see up to that moment, marked with the date, and nothing released later, and you cannot confirm. The Owner may also hide everything at once, and then you see nothing. If your data is erased, your access ends entirely.

If the Owner's account is deleted, the list has ended: you keep every Release you were given and see "This list has ended". Nothing new will be released on it.
