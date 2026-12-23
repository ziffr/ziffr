# Email

Ziffr can send real email and take replies to it ([spec 0004](../specs/0004-real-email.md)). Prompts asking for a number, reminders, questions, tasks and replies in Threads go out through your SMTP server. A reply records the number, answers in the Thread or proposes a Correction. Without the settings below nothing is sent: messages stay in the Outbox, as before. The demo never sends email.

An Installation Admin can also set the mail server and the sender on the Installation settings page (`/installation`) instead of in the environment, and send a test email from there; a value in the environment wins ([self-hosting](self-hosting.md#installation-settings)). The same goes for replies by email: the page makes the signing secret, shows the MX record the domain needs, and tests a real reply.

**Sign-in links** go out the same way when Supabase Auth hands them to Ziffr through its Send Email Hook (`POST /api/auth/send-email`, signed with `ZIFFR_AUTH_HOOK_SECRET`). Docker sets this up on its own; with your own Supabase project, add the hook as the [self-hosting guide](self-hosting.md#with-your-own-supabase-project) says. Without it, Auth sends sign-in links with its own mail settings.

## Sending

Set three things where Ziffr runs:

```sh skip="settings for a mail server"
ZIFFR_SITE_URL=https://ziffr.example.com          # links in emails lead here
ZIFFR_SMTP_URL=smtps://user:password@smtp.example.com:465
ZIFFR_MAIL_FROM="Ziffr <ziffr@example.com>"
```

Any provider with SMTP works. Use an address on a domain whose SPF and DKIM include that provider, or the mail lands in spam. Every email has a plain-text part, and most also an HTML part in the Workspace's Theme. A sign-in link has no Workspace yet, so its HTML part is Ziffr's own look: the name Ziffr, a button with the link (the address itself only as a small line under it, for apps that draw no buttons), and colours that stay readable in a dark mail app.

**Decks mailed to people outside** (Deck Mails) can have a sender of their own: `ZIFFR_DECK_MAIL_FROM`, and with Amazon SES `ZIFFR_DECK_MAIL_SES_CONFIGURATION_SET`. Put it on a subdomain such as `send.example.com` with its own SPF and DKIM. A hosted Installation mails no deck until it is set; a self-hosted one uses `ZIFFR_MAIL_FROM`.

A send that fails is tried again after 1, 2, 4 and 8 minutes, then marked as not sent. Something has to run the retries: have a scheduler call the job every few minutes ([scheduled jobs](jobs.md)).

```sh skip="a cron recipe with the job secret, which the test app does not set"
ZIFFR_JOB_SECRET=$(openssl rand -hex 32)
# every 5 minutes, from cron or your platform's scheduler:
curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/deliveries
```

The Outbox on the Connections page shows each email as **Emailed**, **Waiting to send** or **Not sent**, with the reason.

**Limits.** A workspace sends at most 500 emails a day. One inbox gets at most 20 an hour from all workspaces together, however its address is written (a `+tag` or Gmail's dots make no other inbox). One person causes at most 300 a day from all their workspaces. Emails over a limit wait in the queue and go out with a later run of the job; they hold up nobody else's. Invitations have limits of their own: 50 a day per workspace and per person, and three a day to one inbox.

## Taking replies

People answer an email Ziffr sent by replying to it. Each email has a reply address of its own, and Ziffr has to get what arrives there. There are two ways. The mailbox is the one to start with: it needs no provider that forwards mail and no code on your side. The signed forward is the advanced option, for hosted Ziffr and for operators whose provider can forward each message.

### With a mailbox

Make one ordinary mailbox only for Ziffr, such as `ziffr@company.com`. Ziffr reads it over IMAP every minute and takes the replies from it. Reply addresses then look like `ziffr+k3x9…@company.com`: the mailbox's own name, a plus, a code, the domain ([spec 0083](../specs/0083-replies-by-mailbox.md)).

**Setting it up.**

1. Make the mailbox at your mail provider. It must accept addresses with a plus (`name+anything@domain`). Gmail does, and in Microsoft 365 plus addressing is a setting of the organisation.
2. Where the provider asks for an app password, make one for Ziffr and use it as the password. Gmail needs 2-step verification on and then **App passwords** in the Google account; Microsoft 365 needs IMAP turned on for the mailbox, and an organisation that has turned off basic sign-in for IMAP cannot be used yet, because signing in with Google or Microsoft (OAuth) is not built.
3. On the Installation settings page, in **Replies by email**, choose **A mailbox** and enter the address, the IMAP host (such as `imap.gmail.com` or `outlook.office365.com`), the port (empty means 993; Ziffr always uses TLS and always checks the certificate), the user and the password. The password is sealed when saved and never shown again, not even its last characters. Or set `ZIFFR_MAILBOX_ADDRESS`, `_HOST`, `_PORT`, `_USER` and `_PASSWORD` on the server.
4. In **Mail**, choose **Send a test email**; then, under **A mailbox**, **Receive a test email**. The second sends a message to the mailbox with a plus address of its own, reads it back, deletes it and says "The test email arrived". It also shows the name the mail server wrote in the message, for the sender check below. It waits up to a minute and uses no Workspace and no reply code, so nobody is sent anything and nothing is recorded.

**What Ziffr does to the mailbox.** Every minute the job `replies` connects and looks at new messages only, oldest first, at most 50 taken per run. It reads only messages whose address holds a valid reply code: the text after the last plus, where the part before it is the mailbox's name and the domain is the mailbox's own, and a Prompt or question that has that code. Anything else is not downloaded, not read and not touched. Ziffr keeps its place in the mailbox, so mail it leaves alone never hides a new reply. A host that is inside your own network is refused unless you allow it, as for the mail server, and it is checked again on every connection.

**What it deletes, and when.** Everything it takes is deleted, so use a mailbox only for Ziffr and limit who can open it. A reply holds people's words and numbers.

- A reply that was recorded, posted, proposed, or refused with an answer is deleted once that outcome is saved, never before.
- A message too large (over 1 MB) or one Ziffr cannot read is deleted; the person it belongs to gets a short refusal, but only when the message says it is from them.
- A second copy of a reply already taken or held is deleted without recording anything again.
- A held reply (see Held replies below) stays in the mailbox, flagged, until the person confirms it with its link, or 14 days pass. Then it is deleted, and after 14 days the person is told it was not confirmed.
- A message with no valid code is left alone, always.
- A reply over the hourly limit for its sender waits in the mailbox and is tried again each minute for up to 24 hours. Then it is deleted without an answer, so a flood of forged mail cannot make Ziffr write to anyone. At most 5 wait per sender and at most 80 percent of the 500 places kept for waiting; past that the message is left untouched and Ziffr moves on.
- A message that only shares another reply's Message-ID is left untouched, not deleted, and counted so Health can say so.
- If the mailbox cannot be reached, nothing is deleted.

Ziffr deletes one message at a time with the UID EXPUNGE command (the IMAP extension UIDPLUS). A mailbox server without UIDPLUS would also remove other messages that someone had marked deleted, so there Ziffr only marks the message read and deleted and does not expunge it: it stays until your mail client or the server purges deleted messages.

Providers such as Gmail keep deleted mail in Trash for their own period. Ziffr cannot shorten it: if that matters, set it in the provider.

**Checking senders by mailbox.** The check needs the name of the mail server that holds the mailbox. Choose **Receive a test email**: the page shows the name the server wrote ("The mail server calls itself mx.example.com"), and under **A mailbox** a button **Confirm this name** stores it. Only a name the last successful test found can be confirmed; you never type one. From then on a mailbox reply is taken at once when that server's own `Authentication-Results` says DMARC or DKIM passed for the sender; otherwise Ziffr holds it. The name belongs to the mailbox it was found on (its host and address): changing either clears the confirmation, a confirmed name is ignored for any other mailbox (also where the environment changed them), and a test that ended after the mailbox was changed is not offered. The name only counts if the mailbox server writes its own `Authentication-Results` at the top of every message and removes any written by others. A name equal to the mail server that sends Ziffr's mail (the SMTP relay, or a sub-domain of it) is never offered or confirmed, as the relay may have written that header instead of the mailbox's server; if you are sure, set `ZIFFR_MAILBOX_AUTHSERV_ID` in the server's environment. Only an Installation Admin can confirm. A server that sets `ZIFFR_MAILBOX_AUTHSERV_ID` in its environment wins over the page. A name without a dot (such as `localhost`) is not offered, as a lone word is easy to forge; if your server uses one, set `ZIFFR_MAILBOX_AUTHSERV_ID` in the server's environment. Without a confirmed name (or one set in the server's environment) mailbox replies are always held and confirmed by their senders' links: **Provider that vouches for senders** is the forwarding provider's name and never counts for the mailbox, as nothing shows the mailbox's server writes its headers under it.

**When it goes wrong.** The **Health** section of the Installation settings shows the last good check of the mailbox, and while it fails, why, in plain words; it also shows the last success and failure of both tests. After three failed minutes in a row every Installation Admin gets one email, and one more when it works again. Nothing is lost while it cannot be reached: replies are taken when it can. Health also says how many replies were left because too many wait or because their message ID was seen before, never who sent them. The words, each for one cause:

- "The mailbox did not accept the user or password." Check the user, and use an app password where the provider requires one.
- "The mailbox host was not found." Check the host name.
- "The mailbox host is inside this server's own network."
- "The mailbox host refused the connection; the port may be closed."
- "The mailbox did not answer in time."
- "The mailbox's certificate could not be trusted, or it does not speak TLS on that port."
- "The mailbox could not be read." Anything else.
- Only in **Receive a test email**: "Set up the mailbox first", "Set the mail server and a sender first", "The mail server or the mailbox refused an address with a plus", and "The test email did not arrive in time" (the mailbox may refuse plus addresses, put such mail elsewhere, or be slow).

Mail and the mailbox are all it takes: no inbound domain or signing secret. With a mailbox set up, emails are answered to the mailbox.

### With a signed forward (advanced)

The mailbox is not needed here. Each email gets a reply address of its own, `reply+<token>@<your inbound domain>`. Your mail provider receives replies there and forwards each one to Ziffr.

1. Pick a domain only for replies, such as `in.ziffr.example.com`, and point its MX records at a provider that can hand you incoming mail.
2. Set:

   ```sh skip="settings for inbound mail"
   ZIFFR_INBOUND_DOMAIN=in.ziffr.example.com
   ZIFFR_INBOUND_SECRET=$(openssl rand -hex 32)
   ZIFFR_INBOUND_AUTHSERV_ID=<see below>
   ```

   Or set them on the Installation settings page, where **Make a signing secret** makes the secret and shows it once to copy into your forwarder, and **Test replies by email** (shown only while no mailbox is set up; with a mailbox, use **Receive a test email**) emails you and shows when your reply came back, from your address and whether your provider vouched for it.

3. Forward each incoming message, unchanged, to `POST https://ziffr.example.com/api/inbound/email`, signed:
   - `X-Ziffr-Timestamp`: the time in Unix seconds;
   - `X-Ziffr-Signature`: `sha256=` and the hex HMAC-SHA256 of `<timestamp>.<raw message>` with the secret.

   Ziffr takes nothing unsigned, older than five minutes or larger than 1 MB. It also takes at most 30 messages an hour from one sender, counted apart for mail the provider vouched for, so a flood forged in someone's name never holds back their own replies; and 1,000 an hour in all of those that name a real reply address for their own recipient, so junk cannot use up what real replies need. A ceiling of 10,000 messages an hour, kept apart for mail the provider vouched for and mail it did not, bounds the work a flood can cause, and mail without a sender is not counted at all.

**Checking senders** (signed forward). Anyone can write any `From` address. `ZIFFR_INBOUND_AUTHSERV_ID` names the provider that received the message. Ziffr then takes a reply at once when that provider's own `Authentication-Results` header, the topmost one, says DMARC or DKIM passed for the sender's domain. To find the name, look at a message your provider received: it is the first word of its topmost `Authentication-Results` header.

**Held replies.** Without that setting, or when the provider's header does not say pass, nobody vouches for the sender, so Ziffr holds the reply instead of taking it: nothing is recorded, posted or proposed yet. It emails the person the reply went to, at the address the Workspace keeps for them (never the address the reply came from), with a one-time link. The link opens a small page that shows the reply and what it would do; its **Confirm** button (a POST, so mail scanners that open links change nothing) then takes the reply as a vouched-for one would have been. The link works once and for 48 hours; an unknown, expired or used link shows the same "Link not known" page. At most three replies per email wait at once. Holding and confirming are in the Audit Log as *email_reply.held* and *email_reply.confirmed*. Replies that would record nothing anyway (no number in them) are answered at once and not held. Approvals are never taken by email without a vouching provider.

**What a reply does.**
- **To a Prompt:** the number is recorded, or a Breakdown with one row per line ("Shop 30"). A number that only stands somewhere in a sentence, or is hedged or second-hand, is not recorded: the person is asked "Did you mean 42?" and answers "yes" or with the number alone ([how Ziffr reads a number](../user-guide/04-connecting.md#how-ziffr-reads-a-number-you-send)). The Metric's In-period Aggregation, Locks and Approvals apply, and the person gets a short email saying what became of it. If the Metric does not take values by email, they get their form link instead. A correction in words is offered for a "yes", a question is answered with "I can’t answer questions here" and never saved, and the email's subject and first line name the Metric and Period.
- **To a question or task:** the reply lands in the Thread. A line `Correction: 1234` proposes a Correction; its number is read in the Workspace's Number Style, a currency or percent sign may stand beside it. The same word in another Answer Language ("Korrektur:") counts. A line that starts with it and gives no number that reads one way proposes nothing: the reply is posted as words, approves and confirms nothing, and the person is told how to write it. The same holds for a reply that has a Correction word anywhere with a number or a colon after it ("approved, correction: 4300"): only a line of its own proposes, but any of these keeps the reply from approving or confirming. A "yes" takes an offered number only when nothing else is written under it, and in a chat a line that starts with ">" never supplies a value.
- **What is ignored:** quoted text, signatures and footers (legal disclaimers, company register and VAT lines, ruler lines) are left out. A mail that asks for a "yes" has a mark of its offer in its reply address (`reply+<token>.<mark>@…`), so a "yes" to an older mail changes nothing. Ziffr also ignores:
  - replies from another address than the one the email went to;
  - auto-replies;
  - a message it has already taken;
  - replies after 30 days.

**Values sent without being asked.** A Member can make an address of their own, `add+<secret>@<your inbound domain>`, under Your channels ([spec 0077](../specs/0077-quick-add.md)). They need the signed forward (a mailbox does not take them), and nothing more than the setup above: route every address of the inbound domain to the same endpoint. A message counts only from the address the Workspace keeps for that person. With `ZIFFR_INBOUND_AUTHSERV_ID` set and the sender vouched for, it is taken at once; unvouched, it is held until the person confirms it. Ziffr keeps only a hash of the secret; your mail provider sees the full address, so treat its logs as private.

### A forwarder on Cloudflare Email Routing

Cloudflare Email Routing can send incoming mail to an Email Worker, which forwards it signed. Add `ZIFFR_URL` and `ZIFFR_INBOUND_SECRET` as the Worker's variables, and route `*@in.ziffr.example.com` to it:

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

Any provider that can give you each incoming message raw works, through a small forwarder that signs it as above. Postmark, Mailgun and Amazon SES, for example, can store the raw message or pass it to a webhook or a function. In Node the signature is:

```js skip="a fragment: ts and raw come from the surrounding code"
import { createHmac } from "node:crypto";
const signature = createHmac("sha256", process.env.ZIFFR_INBOUND_SECRET).update(`${ts}.`).update(raw).digest("hex");
```

Check the forwarder sends the message as received: changing it would break the provider's `Authentication-Results`.

## Say it instead of typing it

You can speak a number instead of typing it, with the microphone on your phone's keyboard (dictation). The phone turns your words into text, and Ziffr reads that text like anything you typed. Ziffr does not read voice recordings or sound clips attached to an email.

1. Open a new email to your own Quick add address (see [Your channels](../user-guide/17-your-settings.md#send-a-value-by-email)), or reply to the Prompt you received.
2. Tap the microphone on the keyboard (iPhone: the mic key; Android: the mic on Gboard), say the Metric and the number in the body, for example "Flowers 450", and send.
3. Do not attach a recording: Ziffr does not read it.
4. Say the number as digits where you can, and read the text before you send it. Ziffr answers by email with what it recorded, so you see a mistake at once, with a link to the Metric where you can undo.

More on what Ziffr can read: [Say it instead of typing it](../user-guide/10-metrics.md#say-it-instead-of-typing-it).

## Links in emails

Every email Ziffr sends has an HTML part and a plain-text part. In the HTML part the link Ziffr added is a button, the stop link is a few words at the foot, and no whole address shows as text. A link in words a person wrote (a name, a comment, a message) shows where it leads, as its host and the start of its path, and never becomes a button. In the plain-text part every address Ziffr added stands whole on a line of its own, between angle brackets, so mail apps do not cut it in two; a person's words stay as written. Addresses go straight to your Ziffr (sign-in links to its sign-in service): nothing is shortened, redirected or counted. In code, every send goes through `composed` in `packages/core/src/mail.ts`. A button is never looked for in the words: pass it as `action` to `sendMail` and `brandedParts`, or make a Delivery whose last line is the link Ziffr appends (`Open: <address>`, see `appendedLink` in `mail-links.ts`). Names put into a line of Ziffr's own that says who sent a message go through `unlinked`.

## Opting out

Every Prompt and reminder email has a one-click link, worded at the foot of the email and also in the `List-Unsubscribe` header that mail clients show. Using it stops Prompts and reminders by email for that person in that workspace, and the owners of the Metrics they are asked for are told which of their numbers it concerns. Questions, tasks and replies in their Threads keep coming. Only the person turns them on again, one of three ways:

- Signed in: **Your channels**, the Connections page, or a Metric they send values for.
- **Undo** on the page that has just stopped them (`undoEmailStop`): a secret made by that stop alone, valid 30 minutes and once. A link used again gets none.
- The email the Metric's owner may have sent to them (`email-resume.ts`, `/api/unsubscribe/again/{token}`): a notice Delivery under the usual sending limits and trial, Practice, demo and Blocked rules, at most once in 30 days per person and Workspace, only to the mailbox they unsubscribed from. Its link is made as it is sent (only its hash is kept), has no reply address, works once for seven days and only on the page's button.

## Bounces and spam reports (Amazon SES)

Only for an Installation that sends through Amazon SES; with any other mail server nothing changes. Amazon reviews an account at a bounce rate of 5% and may stop its sending at 10%, so Ziffr should learn which addresses bounce. It receives SES's reports over Amazon SNS at `POST /api/email/ses-feedback`. Without a configured topic that address does not exist.

A **permanent bounce** or a **complaint** (someone reported the mail as spam) blocks the address for all mail Ziffr sends, in every Workspace: a Mail Block. Temporary bounces block nothing. A bounce blocks exactly the address that bounced; a complaint blocks the mailbox, however it is spelled. Ziffr keeps only a one-way fingerprint.

A Workspace is told of a block only where its own mail caused it, so nobody can test other people's addresses. For that Ziffr needs the id Amazon SES gives each mail, which its SMTP server answers with; through another SMTP relay the block holds, but no Workspace is told of it.

Another mail that belongs to no Workspace, such as a welcome mail, is not sent and counts as failed. For every other Workspace a mail to a blocked address looks sent, and is not handed to the mail server, the way Amazon's own suppression list accepts and drops. If someone says a mail that shows as sent never arrived, lift the block for their address; the server log says "A mail was not handed over" each time, without the address.

**Sign-in is not blocked.** A sign-in link or code (a Release List Recipient's link too), a sign-up or recovery mail, the mail about a changed address, the code that confirms deleting an account and the mails that follow about that deletion still go to a blocked address. So nobody is locked out, and the sign-in screen says nothing about an address. Where Supabase Auth sends sign-in mail itself (no Send Email Hook), Ziffr's blocks do not touch it.

### Set up

Use the AWS region your SES sends from.

1. **Create an SNS topic** (type Standard), for example `ziffr-mail-feedback`, and set its signature version to 2: `aws sns set-topic-attributes --topic-arn <topic ARN> --attribute-name SignatureVersion --attribute-value 2`.
2. **Let only SES publish to it.** The topic's access policy allows `sns:Publish` to the service `ses.amazonaws.com` with a condition on `AWS:SourceAccount` being your account, and to nobody else outside your account. Anyone who can publish to the topic can block addresses.
3. **Tell Ziffr the topic**, before you subscribe: set `ZIFFR_SES_SNS_TOPIC_ARN` to the topic's ARN, on the Installation settings page or in the environment.
4. **Subscribe the address**: protocol HTTPS, endpoint `https://ziffr.example.com/api/email/ses-feedback` (your site), raw message delivery off. Ziffr confirms the subscription itself; it shows **Confirmed** within a minute.
5. **Send SES's reports to the topic**, for the identity (domain) you send from: **Notifications**, choose the topic for **Bounce** and **Complaint** feedback. With a configuration set, an SNS event destination for Bounce and Complaint does the same. Use one of the two. Mailed decks with a sender of their own need the same for that identity.
6. **Let SES suppress bounces only**: `aws sesv2 put-account-suppression-attributes --suppressed-reasons BOUNCE`. With `COMPLAINT` in that list, SES itself silently drops every later mail to someone who reported one mail, sign-in links included. Addresses already on SES's list for a complaint are sent again once the setting is bounces only.

To try it, send a mail to `bounce@simulator.amazonses.com` or `complaint@simulator.amazonses.com` (Amazon's simulator, which does not count against your rates), for example by inviting that address, then invite it again: the invitation says that mail to it does not arrive.

An Installation Admin lifts a block on the Installation settings page, under **Mail**, by typing the address. If the address also sits on SES's suppression list, remove it there too: `aws sesv2 delete-suppressed-destination --email-address <address>`.

## Trying it locally

Local Supabase runs Mailpit. Start Ziffr with `ZIFFR_SMTP_URL=smtp://127.0.0.1:55425`, `ZIFFR_MAIL_FROM` and `ZIFFR_SITE_URL=http://localhost:3000`, and every email lands at http://127.0.0.1:55424. The database tests send real mail there.
