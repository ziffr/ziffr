# 0085 Question and approval links that work signed out

**Status:** Draft, awaiting security review. **Tickets:** #1686 (the design, spec 0080 ticket 18), #1844. No build ticket exists; none is opened before a review passes.

## Problem

A message that asks a person a Question or for an Approval ends in "Open Ziffr". A busy approver on a phone then signs in first. The personal form link (`/submit/<code>`, Token) shows people can act without signing in when the thing is small. This spec designs the same for **one Action or one Approval**: an **Action link**. It is a design only.

## What the link proves

It proves **possession of a message that Ziffr sent to one person**, nothing more. It is a bearer credential: whoever holds it acts as that person, for that one thing.

- **Bound to one person.** The recipient (assignee of the Question, or the Approver at the current step), fixed when the link is made. A link is never made for a group, a role or "whoever opens it".
- **Bound to one thing.** One Action id, or one Approval (one value of one Metric and period, at one step). It opens no list, no neighbour, no other Metric. Changing the id in the address finds nothing: the address holds only the code.
- **Bound to the actions that thing allows** (see "What it can change").
- It does **not** prove the person is who they say: the link is the credential. It never creates or reads a session and never signs anyone in.

## How it is made and kept

- 32 random bytes from the system generator, base64url (256 bits). Not derived from any id, email or time. Not guessable and not countable.
- Stored only as a **SHA-256 hash** (plus a short non-secret prefix for support). The code is shown once, inside the message, and cannot be read back. This is stricter than the form code and the View Link, which are stored as read. Lookup hashes the presented code and compares in constant time.
- Row: hash, workspace, person, object (Action id or Approval id), allowed actions, step, `expires_at`, `used_at`, `revoked_at`, created by (the system or the asker).
- **Never logged.** Not in application, proxy, error or analytics logs, not in the Audit Log, not in a Referer. Logs carry the row id, never the code. The path is redacted in request logs.
- **Referrer-Policy `no-referrer`, `Cache-Control: private, no-store`, `X-Robots-Tag: noindex, nofollow`** on the page and its server actions, as `/submit/all` already does, except that a form needs no origin on a same-site post, so the page sends `same-origin` for itself and loads no third-party resource, script, font or image at all.
- The address is a path segment, not a query string, so it does not appear in the "Referer" of anything the page loads.

## How long it works, and when it stops

- **Expiry:** the shorter of 7 days and the Action's or Approval's Due Date plus 3 days. In a Trial Workspace never past the trial's last day. A reminder sends a **new** link; the older one still works until its own expiry.
- **Use:** opening is free and repeatable; **acting is once**. A successful answer, approval or send-back sets `used_at`; the link then shows "Already answered" with no content. It cannot approve twice or answer twice.
- **Revoked at once when:** the Action is closed, answered by another route (signed in, mail reply, Slack), reassigned or deleted; the Approval is decided by anyone, sent back, or moves to another step; the person is removed, made inactive, or loses the right to see the Metric (Share, Group or workspace change); a **Stand-in** takes over or stops (a Stand-in link is a second, separate link bound to the Stand-in, valid only while they stand in, as `tokenValid` does for Tokens); the Workspace is deleted, or a Trial ends.
- The check is made **on every open and every submit**, against the live state, not at send time. A revoked, expired, used or unknown link all show the same page: "This link no longer works. Sign in to see what is waiting." (no hint which, no name).
- A person may ask "Revoke my open links" on their profile; the asker and an Owner can revoke one from the Action.

## What the page shows

Only what that person may see **for that one item**, computed by a core function taking the person as the Actor (rule 2), never from the link row alone:

- the question text or the value under approval, its Metric name, period, the Value Notes the Approval already shows, and who asked (first name only if the person may see it);
- no other values, history, dashboards, comments, people lists, or navigation; no link into the app except "Sign in to see more", which asks to sign in normally.
- Names the person may not see read "Someone", as on a View Link. If the person's access to the Metric was lost, the link is revoked (above), so nothing is shown.
- A **Guest** is never given an Action link; a Guest signs in.

## What it can change

- **Question:** write one answer (length-limited, plain text, the same checks as the app). Not close, reassign or reopen it.
- **Approval:** approve, send back with a comment, nothing else. **Correct** a value is not offered: it changes data, and needs sign-in.
- Not the person's profile, settings, other Actions, Metrics or Workflows. Not self-approval: the core's existing rule (nobody approves their own value) is applied again at submit.
- Each change goes through the same core operation as the signed-in path, with the person as Actor, marked "via link" in the Audit Log.

## Threats and answers

| Threat | Answer |
| --- | --- |
| Mail forwarded to someone else | Accepted risk, as for any magic link; limited by one thing, 7 days, single act, and visible: the Action shows "answered by link" and the person is told by mail who acted. Open question 1: should approvals above a size need sign-in. |
| Scanners and prefetchers open links (mail gateways, chat unfurls) | **Opening never changes anything.** A GET only shows the page. Acting needs a POST from a button with a one-time form token minted by that page load. Scanners that follow GETs cannot approve. No "approve" in the address, no one-click approve in the mail. `Link` unfurl is stopped by `noindex` and no preview text. |
| Shoulder-surfing, a shared screen | The page shows one item, no navigation; after acting it clears. The address bar still shows the code: acceptable on a phone; no session cookie is left behind. |
| Guessing, enumeration | 256-bit codes; lookup by hash; identical response and timing for every failure; per-IP and per-code rate limit (open question 2: numbers); alert on a burst of unknown codes; no sequential ids. |
| Replay | Single act (`used_at` set in the same transaction as the change, so two clicks cannot both win); expiry; revocation by state. |
| Session fixation | No session is created or read. A signed-in visitor is not treated as the link's person: the page acts as the link's person only, and says so. |
| CSRF | The only write is a POST server action carrying a form token bound to link and page load, same-origin check on `Origin`, and `SameSite=Lax` where a cookie exists (none is needed). |
| A person who later loses access | Revoked by state on every call (see above), never by trusting an earlier send. |
| Link in logs, history, backups of mail | Code never logged by Ziffr; the mail itself is the person's. Hash at rest means a database leak yields no usable links. |
| Phishing look-alikes | Message and page say who asked and which Metric; one fixed host; the page never asks for a password or any sign-in secret. |

## Logged and audited

Audit Log entries (no code): `action_link.created`, `.opened` (first open only, to keep volume low), `.acted` (what, which item, "via link"), `.revoked` (and why), `.refused` (count by reason, rate-limited). The answer shows in the Action as the person's own, tagged "via link". Failed opens are counted, not stored per attempt.

## How it differs from the form code

| | Form code (`/submit/<code>`) | Action link |
| --- | --- | --- |
| Binds | A submitter and a Metric, standing | One person and one Action or Approval |
| Lifetime | Standing, until revoked or the Token ends | Days; single act |
| Stored | As read | Hash only |
| Can do | Record values, periods asked | Answer, approve, send back, one item |
| Opens | Form and some extras | One item, no extras |

## Open questions for the owner

1. May a link approve any value, or only below a size or without an Unusual Value flag? Safer default: approving needs sign-in when the value is flagged unusual.
2. Rate limits and the expiry of 7 days: agree the numbers.
3. Should Slack, Telegram and Teams messages carry the link too, or only email? Chat gateways prefetch more.
4. Single act: is "sent back" followed by a new link (my choice) acceptable, or the same link reopened?
5. Is "forwarded mail" acceptable as residual risk, given the form code already carries it?

## Out of scope

Signed-in behaviour, Home's counts (spec 0080) and the form code. Build tickets come after a passed review.
