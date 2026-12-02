# 0083 Replies by email through a mailbox

**Status:** draft. **Tracking issue:** #1750 (tickets #1751 to #1756).

Builds on [spec 0004](0004-real-email.md), which takes replies to a Prompt, a question or a task by email, but only through a provider that forwards each message, signed, to Ziffr. This spec adds the way an operator can actually set up.

## Problem Statement

Replies by email are one of the most important ways a person answers. Setting them up on a self-hosted Installation takes five steps: a domain only for replies, MX records at a provider, a forwarder that signs each message, a signing secret in both places, and the name of the provider for the sender check. Most operators give up at the forwarder. Without it nobody can answer by email, and no screen says why.

## Solution

An operator makes one ordinary mailbox for Ziffr, such as `ziffr@company.com`, and enters its address, IMAP host, user and password on the Installation settings page. Ziffr checks it every minute, handles each reply with the same rules as today, and removes what it handled. The signed forward from spec 0004 stays for hosted Ziffr and for operators who prefer it.

## Decisions

### The mailbox

1. **One mailbox only for Ziffr.** Settings: its address, the IMAP host, port (993, TLS only), user and password. Set on the Installation settings page, or in the environment, where the environment wins as with the SMTP address. The password is sealed with `ZIFFR_SECRETS_KEY` like the SMTP password and never shown again; options in the host are refused; a host inside the server's network needs the same exception as the SMTP host.
2. **Reply addresses** become `<mailbox name>+<token>@<mailbox domain>`. The token is the one spec 0004 already makes.
3. **Both directions are tested from the mail settings, in one section.** The settings page has two buttons, side by side, each answering in plain words what worked and what did not.
   - **Send a test email** (it exists today; it stays and gets the same plain words): it sends a message to the person pressing it through the SMTP server and says what failed: wrong host or port, the server needs a different kind of connection (TLS), wrong user or password, the sender address refused, the message not accepted.
   - **Receive a test email** (new; replaces **Test replies by email** for the mailbox): Ziffr sends itself a message to the mailbox with a plus address through the SMTP server, reads it from the mailbox over IMAP, and says what failed: wrong host, port closed, wrong user or password, the mailbox refuses `+` addresses, the mail did not arrive in time. It also shows the name of the mail server for the sender check (decision 6) for the operator to confirm.
   - Neither test records or posts anything in a Workspace, and both are limited to a few a minute so they cannot be used to send mail.
4. **Sign-in:** version 1 takes a password (an app password where the provider requires one). Signing in through Google or Microsoft (OAuth) is a later spec.

### Handling a reply

5. **Same pipeline.** A message from the mailbox goes into the same core operation that the signed forward calls, so every rule is the same: the token, the 1 MB size cap, the hourly limit per sender, the Submission Rule, Locks, Approvals, held replies.
6. **Sender check without a setting.** The operator does not enter a provider name. Ziffr learns it from the test message: the server that holds the mailbox writes its own `Authentication-Results` header, and the name in it is shown on the settings page to confirm and then stored. Without a confirmed name, replies are held as today.
7. **A message with no valid token is not read further, not kept, and not touched.** The mailbox is Ziffr's, but anything else in it stays where it is.

### What happens to a handled reply

8. **Deleted once it is dealt with.** A reply contains a person's words and numbers, so the mailbox is not an archive. After a reply was recorded, posted, proposed or refused with an answer to the sender, Ziffr deletes it from the mailbox (marks it deleted and expunges it). Providers that move deleted mail to a Trash folder, such as Gmail, keep it there for their own period; the guide says so.
9. **Held replies stay until they are settled.** A held reply is kept in the mailbox, flagged, until the person confirms it or 14 days pass, then it is deleted and the person is told.
10. **No double recording.** Ziffr notes the `Message-ID` of every message it took, and a message seen twice (a crash between recording and deleting) is deleted without recording again.
11. **Nothing is lost.** If the mailbox cannot be reached, nothing is deleted and nothing is skipped; the next run takes it up. A message too large or malformed is answered with a short refusal, then deleted.

### Running it

12. **A scheduled job** (`jobs/replies`, every minute) takes at most 50 messages a run, and stops cleanly on a timeout. Instant delivery (IMAP IDLE) is out of scope.
13. **Health** shows the last successful check and the last failure with its reason. After 3 failed runs in a row the Installation Admins are told once, and again when it recovers. No password or message text is logged.

## Documentation

The behaviour above is part of the product, so it is written down for the operator in plain words, in `docs/guides/email.md`, `docs/guides/self-hosting.md` and the Installation settings chapter of the user guide, and the pull request that builds it is not done until it is. Each statement is checked against the code and against the end-to-end test.

- **Setting it up:** make one mailbox only for Ziffr, enter its address, IMAP host, user and password, use **Send a test email** and **Receive a test email**, confirm the name of the mail server shown. Where a provider needs an app password (Gmail, Microsoft 365), say so and how to make one. Say that the mailbox must accept addresses with a plus (`name+anything@domain`), and what each test says when something fails.
- **What Ziffr does to the mailbox:** it checks every minute, takes at most 50 messages a run, reads only messages whose address holds a valid token, and touches nothing else.
- **What it deletes, and when:** a reply is deleted once it was recorded, posted, proposed or refused with an answer; a held reply stays flagged until the person settles it or 14 days pass; a message with no valid token is left alone; a message seen twice is deleted without recording again; nothing is deleted when the mailbox cannot be reached.
- **What the operator should know:** replies hold people's words and numbers, so use a mailbox only for Ziffr and limit who can open it; a provider that moves deleted mail to Trash (Gmail) keeps it there for its own period; the password is sealed and never shown again.
- **When it goes wrong:** what Health and the settings page show, what the Installation Admins are told after three failed runs, and what each plain-word error means.
- **The other way:** the signed forward remains for hosted Ziffr and operators who want it, described as the advanced option.

## Out of scope

Signing in with Google or Microsoft (OAuth), POP3, several mailboxes, instant delivery, keeping handled replies in a folder instead of deleting them, a receiver of mail built into the Docker image, and anything for hosted Ziffr, which keeps the signed forward.

## Order of work

1. The settings: catalogue entries, sealing, validation, the settings page and Health.
2. The poller job, the hand-off to the existing pipeline, `Message-ID` notes, the sender check from the test message, and the deletion rules.
3. The two tests in the mail settings, **Send a test email** and **Receive a test email**, each with plain-word errors.
4. Documentation: `docs/guides/email.md`, `docs/guides/self-hosting.md`, the Installation settings chapter of the user guide.
5. The fresh-install test (#1748) extended to replying through an IMAP server and to checking that the mailbox is empty afterwards.
6. Later, as its own spec: OAuth for Google and Microsoft.

## Security and review

Needs a review by risk: a stored mailbox password, a host entered by an admin, untrusted message content, and deletion of mail. Layout and wording need none.

## Testing

Database tests for each new core operation (the settings sealed and never returned, the hand-off, the duplicate `Message-ID`, held replies kept and later deleted, a message with no token left alone). An end-to-end test against a real IMAP server in the fresh-install test: a reply is recorded, the mailbox is empty afterwards, a held reply stays until it is settled, a wrong password is explained in plain words.
