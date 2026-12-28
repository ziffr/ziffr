# Email

Ziffr can send real email and take replies to it, so people record a number by answering a message. This guide shows what people do with those emails, and how to set up mail if you run Ziffr yourself.

On a hosted Ziffr, mail already works. The setup sections are for self-hosting. Without them nothing is sent and messages wait in the Outbox. The demo never sends email.

## Answer a Prompt by email

A Prompt is a message that asks you for a number. You can reply to it like any email.

1. Open the Prompt in your mail app.
2. Press reply and write the number, for example `31200`, then send. Write a Breakdown with one row per line, for example `Shop 30`.
3. Ziffr sends a short email that says what became of your answer.

Each email has a reply address of its own, so reply to the message itself, from the address it was sent to. The email also has a link to answer in Ziffr instead.

For example, Northwind asks Carla for the net revenue of November. She replies `98500` and gets an email that says it was recorded.

What happens to your reply:

| You reply | What Ziffr does |
| --- | --- |
| A number, or one line per Breakdown row | Records it. The Metric's In-period Aggregation, Locks and Approvals apply. |
| A number that only stands inside a sentence, or a hedged or second-hand one | Records nothing and asks "Did you mean 42?". Answer "yes" or with the number alone. |
| A correction in words | Offers it and waits for your "yes". |
| A question | Says "I can’t answer questions here". The question is not saved. |
| A number for a Metric that does not take values by email | Sends you your form link instead. |

The rules for reading numbers are in [how Ziffr reads a number you send](../user-guide/06-connecting.md#how-ziffr-reads-a-number-you-send).

## Reply to a question or task

1. Reply to the email.
2. Your words appear in the Thread.

To propose a Correction, put a line of its own in the reply: `Correction: 1234`. The same word in another Answer Language, such as `Korrektur:`, works too. The number is read in the Workspace's Number Style, and a currency or percent sign may stand beside it. A line that starts with the word but gives no clear number proposes nothing: your reply is posted as words, approves and confirms nothing, and Ziffr tells you how to write it. A reply that mentions a Correction next to a number anywhere else ("approved, correction: 4300") does not approve or confirm either.

A "yes" accepts an offered number only when nothing else is written under it.

## What Ziffr ignores

- Quoted text, signatures and footers, including legal disclaimers, company and VAT lines and ruler lines.
- Replies from another address than the one the email went to.
- Auto-replies, and messages already taken.
- Replies after 30 days.
- A "yes" to an older email than the latest offer.

## Send a value by email

You can send a number that nobody asked for. You need **Quick add** on in the Workspace and email working both ways.

1. Open [Your channels](https://app.ziffr.net/settings/deliveries).
2. Under **Send numbers to Ziffr**, beside **By email**, choose **Make my address**.
3. Save the address in your contacts. Ziffr shows it only once.
4. Write a new email to it, from the address Ziffr has for you, with the Metric and the value, such as `Coffee sold 300`. One value per line also works.

Ziffr answers with what it recorded. Limits, confirmation steps and **Replace address** are in [Send a value by email](../user-guide/28-your-settings.md#send-a-value-by-email).

On a self-hosted Ziffr this needs the signed forward below. A mailbox does not take these emails.

## Say it instead of typing it

Use your phone keyboard's microphone (dictation) to speak the number. The phone turns speech into text and Ziffr reads the text.

1. Start a new email to your Quick add address, or reply to a Prompt.
2. Tap the microphone on the keyboard (iPhone: the mic key; Android: the mic on Gboard).
3. Say the Metric and the number, for example "Coffee sold 300". Say the number as digits if you can.
4. Read the text, then send it.

Ziffr does not read voice recordings or sound files attached to an email. More: [Say it instead of typing it](../user-guide/11-adding-values.md#say-it-instead-of-typing-it).

## Stop Prompts and reminders by email

1. Open any Prompt or reminder email.
2. Use the link at the foot, under "To get no more of these by email:", or your mail app's unsubscribe button.
3. On the page that opens, choose **Stop asking me by email**.

This stops Prompts and reminders by email for you in that Workspace. Questions, tasks and replies in their Threads still arrive. The owners of the Metrics you are asked for are told which of their numbers this concerns.

To turn them on again (only you can):

- Choose **Undo** on the page that just stopped them. It works for 30 minutes, once.
- Or, signed in, open [Emails](https://app.ziffr.net/settings/emails) and tick **Requests for numbers and reminders**.
- Or use the email the Metric's owner may send you. Its link works once, for seven days. You get at most one such email in 30 days per Workspace.

## Set up sending

Do this once, if you run Ziffr yourself.

1. Set these three values where Ziffr runs:

```sh skip="settings for a mail server"
ZIFFR_SITE_URL=https://ziffr.example.com          # links in emails lead here
ZIFFR_SMTP_URL=smtps://user:password@smtp.example.com:465
ZIFFR_MAIL_FROM="Ziffr <ziffr@example.com>"
```

2. Use a sender address on a domain whose SPF and DKIM include your mail provider. Otherwise mail lands in spam.
3. Have a scheduler call the delivery job every few minutes. It retries failed sends ([scheduled jobs](jobs.md)).

```sh skip="a cron recipe with the job secret, which the test app does not set"
ZIFFR_JOB_SECRET=$(openssl rand -hex 32)
# every 5 minutes, from cron or your platform's scheduler:
curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/deliveries
```

An Installation Admin can instead set the mail server and sender on the Installation settings page (`/installation`) and send a test email there. A value in the environment wins ([self-hosting](self-hosting.md#installation-settings)).

Any SMTP provider works. Every email has a plain-text part, and most also have an HTML part in the Workspace's Theme. Sign-in emails have Ziffr's own look.

**Sign-in links** go through your mail server when Supabase Auth hands them to Ziffr with its Send Email Hook (`POST /api/auth/send-email`, signed with `ZIFFR_AUTH_HOOK_SECRET`). The same email then carries a 6-digit sign-in code, made by Ziffr. The Docker setup does this itself. With your own Supabase project, [add the hook](self-hosting.md#with-your-own-supabase-project). Without it, Auth sends sign-in links with its own mail settings, with no code.

**Deck Mails** (decks mailed to people outside) can have their own sender: `ZIFFR_DECK_MAIL_FROM`, and with Amazon SES also `ZIFFR_DECK_MAIL_SES_CONFIGURATION_SET`. Use a subdomain such as `send.example.com` with its own SPF and DKIM. A hosted Ziffr mails no deck until this is set; a self-hosted one uses `ZIFFR_MAIL_FROM`.

### Check that mail goes out

Open **Connections** and look at the Outbox. Each email shows **Emailed**, **Waiting to send** or **Not sent**, with the reason. A failed send is tried again after 1, 2, 4 and 8 minutes, then marked as not sent.

### Limits

| Limit | Amount |
| --- | --- |
| Emails a Workspace sends a day | 500 |
| Emails to one inbox an hour, all Workspaces together | 20 |
| Emails one person causes a day, all Workspaces together | 300 |
| Invitations a day, per Workspace and per person | 50 |
| Invitations a day to one inbox | 3 |

A `+tag` or Gmail dots do not make another inbox. Emails over a limit wait and go out in a later run of the job.

## Taking replies

Each email has a reply address, and Ziffr has to receive what arrives there. There are two ways:

- **A mailbox** (start here). Ziffr reads one mailbox over IMAP. No domain or code needed.
- **A signed forward** (advanced). Your mail provider forwards each reply to Ziffr. Needed for Quick add by email.

### With a mailbox

Reply addresses look like `ziffr+k3x9…@company.com`. With a mailbox set up, emails are answered to it.

1. Make a mailbox only for Ziffr, such as `ziffr@company.com`. It must accept plus addresses (`name+anything@domain`). Gmail does; in Microsoft 365 plus addressing is an organisation setting.
2. Make an app password if your provider asks for one. Gmail needs 2-step verification, then **App passwords** in the Google account. Microsoft 365 needs IMAP on for the mailbox. An organisation that has turned off basic sign-in for IMAP cannot be used, because signing in with Google or Microsoft is not supported.
3. On the Installation settings page, in **Replies by email**, choose **A mailbox**. Enter the address, IMAP host (such as `imap.gmail.com` or `outlook.office365.com`), port (empty means 993), user and password. Ziffr always uses TLS and checks the certificate, and never shows the password again. Or set `ZIFFR_MAILBOX_ADDRESS`, `_HOST`, `_PORT`, `_USER` and `_PASSWORD` on the server.
4. In **Mail**, choose **Send a test email**.
5. Under **A mailbox**, choose **Receive a test email**. Ziffr mails a plus address, reads it back, deletes it and says "The test email arrived". It shows the name your mail server calls itself. It waits up to a minute and records nothing.
6. Choose **Confirm this name** under **A mailbox** (see [Checking who sent a reply](#checking-who-sent-a-reply)).

**What Ziffr reads.** Every minute it looks at new messages only, at most 50 a run. It reads only messages sent to a valid reply address; everything else it never downloads or touches. A host inside your own network is refused unless you allow it, as for the mail server.

**What Ziffr deletes.** Use a mailbox only for Ziffr and limit who can open it: replies hold people's words and numbers.

| Message | What happens to it |
| --- | --- |
| Recorded, posted, proposed or refused with an answer | Deleted after the outcome is saved |
| Over 1 MB or unreadable | Deleted; if it says it is from the person, they get a short refusal |
| A second copy of a reply | Deleted, nothing recorded again |
| Held until confirmed | Stays, flagged, until confirmed or 14 days; then deleted and the person told |
| No valid reply code | Left alone |
| Over the sender's hourly limit | Waits and is tried again for up to 24 hours, then deleted without an answer |

At most 5 replies wait per sender, and the total number waiting is limited too. Ziffr deletes with the IMAP extension UIDPLUS. A server without it only marks messages read and deleted, so your mail client or server must purge them. Providers such as Gmail keep deleted mail in Trash for their own period.

**When it goes wrong.** The **Health** section of Installation settings shows the last good check and, while it fails, why. After three failed minutes in a row every Installation Admin gets one email, and one when it works again. Replies are taken once the mailbox can be reached.

| Message | What to check |
| --- | --- |
| "The mailbox did not accept the user or password." | User, and app password if required |
| "The mailbox host was not found." | Host name |
| "The mailbox host is inside this server's own network." | Allow the host or use another |
| "The mailbox host refused the connection; the port may be closed." | Port |
| "The mailbox did not answer in time." | Provider status |
| "The mailbox's certificate could not be trusted, or it does not speak TLS on that port." | Port and certificate |
| "The mailbox could not be read." | Anything else |

**Receive a test email** can also say "Set up the mailbox first", "Set the mail server and a sender first", "The mail server or the mailbox refused an address with a plus" or "The test email did not arrive in time".

### With a signed forward (advanced)

Each email gets the reply address `reply+<token>@<your inbound domain>`.

1. Pick a domain only for replies, such as `in.ziffr.example.com`. Point its MX records at a provider that can hand you incoming mail.
2. Set:

   ```sh skip="settings for inbound mail"
   ZIFFR_INBOUND_DOMAIN=in.ziffr.example.com
   ZIFFR_INBOUND_SECRET=$(openssl rand -hex 32)
   ZIFFR_INBOUND_AUTHSERV_ID=<see Checking who sent a reply>
   ```

   Or use the Installation settings page. **Make a signing secret** shows the secret once, to copy into your forwarder. **Test replies by email** (shown while no mailbox is set up) emails you and shows when your reply came back.

3. Forward each incoming message, unchanged, to `POST https://ziffr.example.com/api/inbound/email`, signed with two headers:
   - `X-Ziffr-Timestamp`: the time in Unix seconds.
   - `X-Ziffr-Signature`: `sha256=` and the hex HMAC-SHA256 of `<timestamp>.<raw message>` with the secret.

Route every address of the domain to this one endpoint, the `add+` addresses of Quick add too. Your mail provider sees those full addresses, so treat its logs as private.

Ziffr rejects unsigned messages, messages older than five minutes and messages over 1 MB. It also limits how many messages it takes per sender and per hour, so junk cannot crowd out real replies.

### Checking who sent a reply

Anyone can write any `From` address. Ziffr takes a reply at once only when the receiving mail server's own `Authentication-Results` header says DMARC or DKIM passed for the sender. Otherwise it **holds** the reply.

- **Mailbox:** run **Receive a test email**, then **Confirm this name**. Only a name the test found can be confirmed. Changing the mailbox's address or host clears it. A name without a dot, or the name of the server that sends Ziffr's mail, is not offered; in that case set `ZIFFR_MAILBOX_AUTHSERV_ID` in the server's environment, which also wins over the page. The name only counts if your mail server writes its own `Authentication-Results` at the top of each message and removes any others.
- **Signed forward:** set `ZIFFR_INBOUND_AUTHSERV_ID` to the first word of the topmost `Authentication-Results` header of a message your provider received. It does not count for the mailbox.

**Held replies.** Nothing is recorded, posted or proposed. Ziffr emails the person the reply went to, at the address the Workspace keeps for them, a one-time link. The link shows the reply and what it would do; the **Confirm** button takes it. It works once, for 48 hours. At most three replies per email wait at once. Holding and confirming appear in the Audit Log as *email_reply.held* and *email_reply.confirmed*. A reply that would record nothing is answered at once. Without a vouching provider, Approvals are never taken by email.

### A forwarder on Cloudflare Email Routing

Cloudflare Email Routing can send mail to an Email Worker, which forwards it signed. Add `ZIFFR_URL` and `ZIFFR_INBOUND_SECRET` as the Worker's variables and route `*@in.ziffr.example.com` to it:

```js skip="a Cloudflare Email Worker, runs only on Cloudflare"
export default {
  async email(message, env) {
    const raw = new Uint8Array(await new Response(message.raw).arrayBuffer());
    const ts = String(Math.floor(Date.now() / 1000));
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.ZIFFR_INBOUND_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const signed = new Uint8Array([...new TextEncoder().encode(`${ts}.`), ...raw]);
    const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, signed));
    const signature = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
    const res = await fetch(`${env.ZIFFR_URL}/api/inbound/email`, {
      method: "POST",
      headers: { "content-type": "message/rfc822", "x-ziffr-timestamp": ts, "x-ziffr-signature": `sha256=${signature}` },
      body: raw,
    });
    if (!res.ok) message.setReject("Not taken");
  },
};
```

### Other providers

Any provider that gives you each message raw works (Postmark, Mailgun and Amazon SES can store it or pass it to a webhook or function). Write a small forwarder that signs it as above. In Node the signature is:

```js skip="a fragment: ts and raw come from the surrounding code"
import { createHmac } from "node:crypto";
const signature = createHmac("sha256", process.env.ZIFFR_INBOUND_SECRET).update(`${ts}.`).update(raw).digest("hex");
```

Send the message as received. Changing it breaks the provider's `Authentication-Results`.

## Links in emails

Every email has a plain-text part. In the HTML part, Ziffr's link is a button and the stop link is a few words at the foot. A link someone wrote in a name or comment shows where it leads and never becomes a button. In the plain-text part each Ziffr address stands on its own line between angle brackets, so mail apps do not cut it. Links go straight to your Ziffr (sign-in links to its sign-in service): nothing is shortened, redirected or counted.

## Bounces and spam reports (Amazon SES)

This is for Installations that send through Amazon SES. It tells Ziffr which addresses bounce, so your account stays below Amazon's limits (review at a 5% bounce rate, possible stop at 10%).

A **permanent bounce** or a **complaint** (someone reported the mail as spam) blocks the address for all mail Ziffr sends, in every Workspace: a Mail Block. Temporary bounces block nothing. A bounce blocks exactly that address; a complaint blocks the mailbox however it is spelled. Ziffr keeps only a one-way fingerprint.

A Workspace is told of a block only where its own mail caused it. That needs the id Amazon SES gives each mail; through another SMTP relay the block holds but nobody is told. To other Workspaces, a mail to a blocked address looks sent and is not handed to the mail server. If someone says such a mail never arrived, lift the block.

**Sign-in is not blocked.** Sign-in links and codes (including a Release List Recipient's link), sign-up and recovery mails, the address-change mail and account deletion mails still go to a blocked address. Where Supabase Auth sends sign-in mail itself, Ziffr's blocks do not touch it.

### Set up

Use the AWS region your SES sends from.

1. Create a Standard SNS topic, for example `ziffr-mail-feedback`, and set its signature version to 2: `aws sns set-topic-attributes --topic-arn <topic ARN> --attribute-name SignatureVersion --attribute-value 2`.
2. Let only SES publish to it: the access policy allows `sns:Publish` to `ses.amazonaws.com` with a condition that `AWS:SourceAccount` is your account, and to nobody else outside your account. Anyone who can publish to the topic can block addresses.
3. Set `ZIFFR_SES_SNS_TOPIC_ARN` to the topic's ARN (Installation settings page or environment) before you subscribe. Without it the report address does not exist.
4. Subscribe the address: protocol HTTPS, endpoint `https://ziffr.example.com/api/email/ses-feedback`, raw message delivery off. Ziffr confirms it itself and SNS shows **Confirmed** within a minute.
5. For the identity (domain) you send from, choose the topic for **Bounce** and **Complaint** feedback under **Notifications**, or add an SNS event destination to a configuration set. Use one of the two. Do the same for a Deck Mail sender of its own.
6. Let SES suppress bounces only: `aws sesv2 put-account-suppression-attributes --suppressed-reasons BOUNCE`. With `COMPLAINT` included, SES drops every later mail to someone who complained, sign-in links too.

To try it, mail `bounce@simulator.amazonses.com` or `complaint@simulator.amazonses.com` (for example by inviting that address), then invite it again: the invitation says that mail to it does not arrive.

An Installation Admin lifts a block on the Installation settings page, under **Mail**, by typing the address. If it is also on SES's suppression list, run `aws sesv2 delete-suppressed-destination --email-address <address>`.

## Try it locally

Local Supabase runs Mailpit. Start Ziffr with `ZIFFR_SMTP_URL=smtp://127.0.0.1:55425`, `ZIFFR_MAIL_FROM` and `ZIFFR_SITE_URL=http://localhost:3000`. Every email lands at http://127.0.0.1:55424.

## Related

- [Self-hosting](self-hosting.md#installation-settings)
- [Your channels](../user-guide/28-your-settings.md#your-channels)
- [Chat apps](chat-apps.md)
