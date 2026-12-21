# 0085 Question and approval links that work signed out

**Status:** Draft, revised after security review (go with conditions). **Tickets:** #1686 (the design, spec 0080 ticket 18), #1844. No build ticket exists; none is opened before a review passes.

## Problem

A message that asks a person a Question or for an Approval ends in "Open Ziffr". A busy approver on a phone then signs in first. Acting without signing in already exists: Slack buttons (`slack-inbound.ts`) and "approve" replies by email, Slack or WhatsApp (`postReply` in `threads.ts`) approve as an identified person, and the personal form link (`/submit/<code>`, Token) records values. This spec adds **one more path** for **one Action or one Approval**: an **Action link**. It is a **bearer** path, weaker than Slack's identity-bound buttons, so it follows the same Unusual Value rule as those paths (open question 1). It is a design only.

## What the link proves

It proves **possession of a message that Ziffr sent to one person**, nothing more. It is a bearer credential: whoever holds it acts as that person, for that one thing.

- **Bound to one person.** The recipient (assignee of the Question, or the Approver at the current step), fixed when the link is made. A link is never made for a group, a role or "whoever opens it".
- **Bound to one thing.** One Action id, or one Approval (one value of one Metric and period, at one step). It opens no list, no neighbour, no other Metric. Changing the id in the address finds nothing: the address holds only the code.
- **Bound to the actions that thing allows** (see "What it can change").
- It does **not** prove the person is who they say: the link is the credential. It never creates or reads a session and never signs anyone in.

## How it is made and kept

- 32 random bytes from the system generator, base64url (256 bits). Not derived from any id, email or time. Not guessable and not countable.
- Stored only as a **SHA-256 hash** (plus a short non-secret prefix for support). The code is shown once, inside the message, and cannot be read back. This is stricter than the form code and the View Link, which are stored as read. Lookup hashes the presented code and finds the row by **hash equality in SQL**; the code is 256 random bits, so no timing claim is made or needed.
- Row: hash, workspace, person, object (Action id or Approval id), allowed actions, step, `expires_at`, `used_at`, `revoked_at`, created by (the system or the asker).
- **Never logged.** Not in application, proxy, error or analytics logs, not in the Audit Log, not in a Referer. Logs carry the row id, never the code. The path is redacted in **Nginx and Vercel** request logs as well as app logs.
- **Rows go with their owners:** `on delete cascade` from Workspace, person and Action; included in erase-person; classified for the interactive demo (a new table must be, spec 0051).
- **Not for every Workspace.** A Workspace that enforces two-factor or SAML (`ee/`, ADR 0003; none is built yet) never gets Action links, because a bearer link would bypass that factor. Turning such a policy on revokes all open links.
- **The code sits after `#`: the link is `/act#<code>`.** A browser never sends the fragment, so the code is in no request address and no Referer, and so in no Nginx, Vercel, proxy or app log. The page at `/act` is the same for everyone and holds no code; its script reads the fragment and calls a server action to **open** the link (a POST, so a scanner that only fetches the page changes nothing), then a server action to **act**. Both carry the code in the body only; the POST address and the Referer of every request the page makes stay `/act`. A path segment was the first design; it put the code in the address the page posts back to and in the Referer of our own script requests, which Nginx logs.
- **`Cache-Control: private, no-store`, `X-Robots-Tag: noindex, nofollow` and `Referrer-Policy: same-origin`** on the Action link page and its server actions, modelled on the `/submit/all` entry in `next.config.ts` (the Origin check on the actions is that of `settings/size/handover/route.ts`, strict: a post without our own Origin is refused). The site default is `strict-origin-when-cross-origin`, so the page overrides it. It is `same-origin` and not `no-referrer`, because `no-referrer` can make a browser send a post with `Origin: null`; the page's links out (to sign-in) carry `rel="noreferrer"` and `referrerPolicy="no-referrer"` themselves. The decided policy of the build is `next.config.ts`. The page loads no third-party resource, script, font or image.
- **Rate limits need a network address.** Without `ZIFFR_PROXY_HOPS` Ziffr has no trusted address, and one counter shared by everyone would let one client lock every link out. Then only the per-link counters hold (10 acts in all, 20 opens a minute); with it, the per-address counters hold too. Counters of a minute are pruned after five minutes, those of a link after eight days.

## How long it works, and when it stops

- **Expiry:** the shorter of 7 days (approval links: 3, open question 2) and the Action's or Approval's Due Date plus 3 days. In a Trial Workspace never past the trial's last day. A reminder sends a **new** link; the older one still works until its own expiry.
- **Use:** opening is free and repeatable; **acting is once**. A successful answer, approval or send-back sets `used_at`; the link then shows "Already answered" with no content. It cannot approve twice or answer twice. A send-back is followed by a **new** link, never a reopened one (open question 4).
- **Revoked at once when:** the Action is closed, answered by another route (signed in, mail reply, Slack), reassigned or deleted; the Approval is decided by anyone, sent back, or moves to another step; the person is removed, made inactive, or loses the right to see the Metric (Share, Group or workspace change); a **Stand-in** takes over (the stricter rule, decided: setting a Stand-in, or the first day of the person's Away dates, in the Workspace's time zone, ends the person's open links (dates still ahead end nothing yet, and clearing them before then leaves the links as they are), and while they are Away none opens; no link is made for a Stand-in); the Workspace is deleted, or a Trial ends.
- The check is made **on every open and every submit**, against the live state, not at send time, by **one new core function** (below). A revoked, expired, used or unknown link all show the same page: "This link no longer works. Sign in to see what is waiting." (no hint which, no name).
- A person may ask "Revoke my open links" on their profile; the asker and an Owner can revoke one from the Action.

### One core function, and its tests

`approve` and `sendBack` check assignee, status, `approval_action_id` and self-approval, but **not** visibility, membership or Workspace Role. So the link layer calls **one new core function, Actor first** (rule 2), that checks in one place: the link row (hash, not expired, not used, not revoked), the person is active, the Workspace is live (not deleted, trial not ended, policy allows links), and the person may see the Metric. Only then does it call the existing operation. A `*.db.test.ts` covers **each revocation trigger** listed above: closed or answered elsewhere, reassigned, deleted, decided or sent back, moved step, person removed or inactive, Metric access lost, Stand-in start and stop, Workspace deleted, trial ended, two-factor or SAML turned on, expiry, and reuse.

## What the page shows

Only what that person may see **for that one item**, computed by a core function taking the person as the Actor (rule 2), never from the link row alone:

- the question text or the value under approval, its Metric name, period, the Value Notes the Approval already shows, and who asked (first name only if the person may see it);
- no other values, history, dashboards, comments, people lists, or navigation; no link into the app except "Sign in to see more", which asks to sign in normally.
- Names the person may not see read "Someone", as on a View Link. If the person's access to the Metric was lost, the link is revoked (above), so nothing is shown.
- A **Guest** is never given an Action link; a Guest signs in.

## What it can change

- **Question:** write one answer (plain text, same checks as the app, plus a **core length limit** on the answer). Not close, reassign or reopen it.
- **Approval:** approve, send back with a comment, nothing else. Approving is a **deliberate second step** (below). The send-back comment has a **core length limit**: `sendBack` has none today, and its comment is delivered to the asker. **Correct** a value is not offered: it changes data, and needs sign-in.
- Not the person's profile, settings, other Actions, Metrics or Workflows. Not self-approval: the core's existing rule (nobody approves their own value) is applied again at submit.
- Each change goes through the same core operation as the signed-in path, with the person as Actor, marked "via link" in the Audit Log.

## The second step, the form token and the notice

- **Approve needs a confirm sheet** after the page loads. Approve and Send back are chosen with **no default**. **Send back needs a typed comment.** Scanners that run pages or press buttons (for example Microsoft Safe Links) cannot get past this.
- **Form token:** a one-time token, either an HMAC of link id and a nonce, or a server-stored nonce, minted by the page load. It is checked together with `used_at` in one atomic claim (`use_action_link`) **before** the change. Single use is **not** in the same transaction as the change: the atomic claim and `changeActionState`'s conditional update (the one writer of the state) together give the same guarantee, that two presses at once make one change. A refusal we know of (nobody approves their own value) gives the link back; any other failure leaves it used and the person is told. A POST whose `Origin` does not match the site is refused.
- **The person is told at once** by mail: "your link was used", not "who acted" (Ziffr cannot know who held the link). The notice points to the Action in Ziffr, where a signed-in person whose link was used presses **"This wasn't me"**: their links end and the Owners are told. An Owner can then **reopen a Question** that was answered through a link (a decided Approval is looked at and corrected in Ziffr, not reopened). Both are signed-in operations of the core that no link reaches.

## Threats and answers

| Threat | Answer |
| --- | --- |
| Mail forwarded to someone else | Residual risk, as for any magic link (open question 5); limited by one thing, a short life, single act, the confirm step and the Unusual Value rule. Visible: the Action shows "answered by link" and the person is told at once that the link was used, with a reopen path. |
| Scanners and prefetchers open links (mail gateways, chat unfurls) | A GET only shows the page, but some scanners also run pages and press buttons, so that alone is not enough. Acting needs the confirm sheet, a typed comment for Send back, and a POST with the one-time form token. No "approve" in the address, no one-click approve in the mail. Unfurls are stopped by `noindex` and no preview text. |
| Shoulder-surfing, a shared screen | The page shows one item, no navigation; after acting it clears. The address bar still shows the code: acceptable on a phone; no session cookie is left behind. |
| Guessing, enumeration | 256-bit codes; lookup by hash; the same page for every failure; per-IP and per-link rate limit (open question 2); alert on a burst of unknown codes; no sequential ids. |
| Replay | Single act (`used_at` claimed atomically before the change, so two clicks cannot both win); expiry; revocation by state. |
| Session fixation | No session is created or read. A signed-in visitor is not treated as the link's person: the page acts as the link's person only, and says so. |
| CSRF | The only write is a POST server action carrying the form token above, refused when `Origin` does not match, and `SameSite=Lax` where a cookie exists (none is needed). |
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

## Open questions for the owner (all answered as recommended; built in #1845)

1. May a link approve any value, or only one without an Unusual Value flag? **Recommended, owner to confirm:** a flagged Unusual Value needs sign-in; no size threshold in v1. This matches the Slack and reply paths.
2. Rate limits and expiry. **Recommended, owner to confirm:** per IP about 20 opens a minute and 5 POSTs a minute; per link 10 POSTs; there is no shared `rate_limit` helper: the counter is the SQL function `action_link_hit` (modelled on `fetch_calendar_link` in `calendar-links.ts`), keyed by a hash of `networkAddress` from `sign-in-limits.ts`, with a shared, larger bucket when no trusted address is known; approval links expire in 3 days.
3. Should Slack, Telegram and Teams messages carry the link too, or only email? **Recommended, owner to confirm:** email only at first; Slack and Teams already have identity-bound buttons.
4. Single act: a new link after a send-back, or the same link reopened? **Recommended, owner to confirm:** a new link; never reopen a used link.
5. Is "forwarded mail" acceptable as residual risk? **Recommended, owner to confirm:** accept it, but only together with the confirm step, the use notice with its reopen path, and the Unusual Value rule.

## Out of scope

Signed-in behaviour, Home's counts (spec 0080) and the form code. Build tickets come after a passed review.
