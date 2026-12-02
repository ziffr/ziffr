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

A send that fails is tried again after 1, 2, 4 and 8 minutes, then marked as not sent. Something has to run the retries: have a scheduler call the job every few minutes ([scheduled jobs](jobs.md)).

```sh skip="a cron recipe with the job secret, which the test app does not set"
ZIFFR_JOB_SECRET=$(openssl rand -hex 32)
# every 5 minutes, from cron or your platform's scheduler:
curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://ziffr.example.com/api/jobs/deliveries
```

The Outbox on the Connectors page shows each email as **Emailed**, **Waiting to send** or **Not sent**, with the reason.

**Limits.** A workspace sends at most 500 emails a day. One inbox gets at most 20 an hour from all workspaces together, however its address is written (a `+tag` or Gmail's dots make no other inbox). One person causes at most 300 a day from all their workspaces. Emails over a limit wait in the queue and go out with a later run of the job; they hold up nobody else's. Invitations have limits of their own: 50 a day per workspace and per person, and three a day to one inbox.

## Taking replies

Each email gets a reply address of its own, `reply+<token>@<your inbound domain>`. Your mail provider receives replies there and forwards each one to Ziffr.

1. Pick a domain only for replies, such as `in.ziffr.example.com`, and point its MX records at a provider that can hand you incoming mail.
2. Set:

   ```sh skip="settings for inbound mail"
   ZIFFR_INBOUND_DOMAIN=in.ziffr.example.com
   ZIFFR_INBOUND_SECRET=$(openssl rand -hex 32)
   ZIFFR_INBOUND_AUTHSERV_ID=<see below>
   ```

   Or set them on the Installation settings page, where **Make a signing secret** makes the secret and shows it once to copy into your forwarder, and **Test replies by email** emails you and shows when your reply came back, from your address and whether your provider vouched for it.

3. Forward each incoming message, unchanged, to `POST https://ziffr.example.com/api/inbound/email`, signed:
   - `X-Ziffr-Timestamp`: the time in Unix seconds;
   - `X-Ziffr-Signature`: `sha256=` and the hex HMAC-SHA256 of `<timestamp>.<raw message>` with the secret.

   Ziffr takes nothing unsigned, older than five minutes or larger than 1 MB. It also takes at most 30 messages an hour from one sender, counted apart for mail the provider vouched for, so a flood forged in someone's name never holds back their own replies; and 1,000 an hour in all of those that name a real reply address for their own recipient, so junk cannot use up what real replies need. A ceiling of 10,000 messages an hour, kept apart for mail the provider vouched for and mail it did not, bounds the work a flood can cause, and mail without a sender is not counted at all.

**Checking senders.** Anyone can write any `From` address. `ZIFFR_INBOUND_AUTHSERV_ID` names the provider that received the message. Ziffr then takes a reply at once when that provider's own `Authentication-Results` header, the topmost one, says DMARC or DKIM passed for the sender's domain. To find the name, look at a message your provider received: it is the first word of its topmost `Authentication-Results` header.

**Held replies.** Without that setting, or when the provider's header does not say pass, nobody vouches for the sender, so Ziffr holds the reply instead of taking it: nothing is recorded, posted or proposed yet. It emails the person the reply went to, at the address the Workspace keeps for them (never the address the reply came from), with a one-time link. The link opens a small page that shows the reply and what it would do; its **Confirm** button (a POST, so mail scanners that open links change nothing) then takes the reply as a vouched-for one would have been. The link works once and for 48 hours; an unknown, expired or used link shows the same "Link not known" page. At most three replies per email wait at once. Holding and confirming are in the Audit Log as *email_reply.held* and *email_reply.confirmed*. Replies that would record nothing anyway (no number in them) are answered at once and not held. Approvals are never taken by email without a vouching provider.

**What a reply does.**
- **To a Prompt:** the number is recorded, or a Breakdown with one row per line ("Shop 30"). The Metric's Submission Rule, Locks and Approvals apply, and the person gets a short email saying what became of it. If the Metric does not take values by email, they get their form link instead.
- **To a question or task:** the reply lands in the Thread. A line `Correction: 1234` proposes a Correction.
- **What is ignored:** quoted text and signatures are left out. Ziffr also ignores:
  - replies from another address than the one the email went to;
  - auto-replies;
  - a message it has already taken;
  - replies after 30 days.

**Values sent without being asked.** A Member can make an address of their own, `add+<secret>@<your inbound domain>`, under Your Deliveries ([spec 0077](../specs/0077-quick-add.md)). It needs nothing more than the setup above: route every address of the inbound domain to the same endpoint. A message counts only from the address the Workspace keeps for that person. With `ZIFFR_INBOUND_AUTHSERV_ID` set and the sender vouched for, it is taken at once; unvouched, it is held until the person confirms it. Ziffr keeps only a hash of the secret; your mail provider sees the full address, so treat its logs as private.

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

## Replies by mailbox

With a Mailbox saved under Installation settings (`ZIFFR_MAILBOX_*`), reply addresses are `name+code@domain` and the job `replies` (every minute) reads the mailbox over IMAP instead of a provider forwarding each reply ([spec 0083](../specs/0083-replies-by-mailbox.md)). The code is the text after the last plus; the rest must be the mailbox's name and domain exactly, and a reply must have that code, or the message is not read, kept or touched (it is not even downloaded). Ziffr keeps its place in the mailbox (the last message number it handled), so mail it leaves alone never hides a new reply; if the server numbers the mailbox again, Ziffr starts from the newest message and touches nothing. Every other message goes to `receiveEmail`, the step the signed forward uses, so the sender check, the hourly limit and held replies are the same; a second copy of a reply already taken or held is deleted first, so it uses up nobody's limit. A message is deleted only after its outcome is saved; a reply over the hourly limit waits in the mailbox for up to 24 hours and is then deleted without an answer, with at most 5 waiting per sender and at most 80 percent of the waiting room, and past that it is left untouched and Ziffr moves on (Health says how many, never who); a message that only shares another reply's Message-ID is left untouched too, and Health says how many ("their message ID was seen before"); a held reply stays flagged until it is confirmed (by its own link) or 14 days pass; a message too large or malformed gets a short refusal to the person it belongs to and is deleted; an unreachable mailbox deletes nothing. The host is checked again on every connection and the certificate is always checked. Health keeps the last good check and the last failure (plain words, never the password or any message text); three failed runs in a row tell the Installation Admins once, and recovery once. The signed forward stays as the advanced option for providers that can forward.

## Links in emails

Every email Ziffr sends has an HTML part and a plain-text part. In the HTML part the link Ziffr added is a button, the stop link is a few words at the foot, and no whole address shows as text. A link in words a person wrote (a name, a comment, a message) shows where it leads, as its host and the start of its path, and never becomes a button. In the plain-text part every address Ziffr added stands whole on a line of its own, between angle brackets, so mail apps do not cut it in two; a person's words stay as written. Addresses go straight to your Ziffr (sign-in links to its sign-in service): nothing is shortened, redirected or counted. In code, every send goes through `composed` in `packages/core/src/mail.ts`. A button is never looked for in the words: pass it as `action` to `sendMail` and `brandedParts`, or make a Delivery whose last line is the link Ziffr appends (`Open: <address>`, see `appendedLink` in `mail-links.ts`). Names put into a line of Ziffr's own that says who sent a message go through `unlinked`.

## Opting out

Every Prompt and reminder email has a one-click link, worded at the foot of the email and also in the `List-Unsubscribe` header that mail clients show. Using it stops Prompts and reminders by email for that person in that workspace, and the owners of the Metrics they are asked for are told which of their numbers it concerns. Questions, tasks and replies in their Threads keep coming. Only the person turns them on again, one of three ways:

- Signed in: **Your Deliveries**, the Connectors page, or a Metric they send values for.
- **Undo** on the page that has just stopped them (`undoEmailStop`): a secret made by that stop alone, valid 30 minutes and once. A link used again gets none.
- The email the Metric's owner may have sent to them (`email-resume.ts`, `/api/unsubscribe/again/{token}`): a notice Delivery under the usual sending limits and trial, Practice, demo and Blocked rules, at most once in 30 days per person and Workspace, only to the mailbox they unsubscribed from. Its link is made as it is sent (only its hash is kept), has no reply address, works once for seven days and only on the page's button.

## Trying it locally

Local Supabase runs Mailpit. Start Ziffr with `ZIFFR_SMTP_URL=smtp://127.0.0.1:55425`, `ZIFFR_MAIL_FROM` and `ZIFFR_SITE_URL=http://localhost:3000`, and every email lands at http://127.0.0.1:55424. The database tests send real mail there.
