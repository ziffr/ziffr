# 0081 Release Lists and Feature Access

**Status:** draft. **Tracking issue:** #1707 (tickets #1708 to #1714).

Built from a grilling of the PRD "Number Subscriptions" (v0.3) on 2026-12-01. The PRD stays the product source; this spec holds the decisions that settle how Ziffr builds it, and the gate that only some accounts may use it.

## Problem Statement

A company sends a number (a surcharge, a factor, a key figure) by email, PDF and portal. Recipients copy it into spreadsheets. When it changes, the sender does not know who still uses the old one. This is a hypothesis: no customer interview and no market search yet.

Separately, Ziffr has no way to make a feature depend on what an account pays for. Every Size has every feature (see `GLOSSARY.md`, Size). This feature is the first that must be gated, and others will follow, so the gate comes first and is general.

## Solution

Two parts.

1. **Feature Access:** one gate that answers "may this account use feature X, and how much of it?". Ziffr Cloud sets it per Size and per account and pushes it to every Installation. The first two features it guards are `release_lists` (on or off) and `release_list_recipients` (a number). More follow.
2. **Release Lists:** an Owner puts Metrics in a list, invites Recipients, and publishes a Release when a number changes. Recipients see whether a number is current, confirm a change with a button, and later use an import link in a spreadsheet.

## Decisions

### Feature Access

1. **Account level.** The gate checks the account that owns the Workspace, not the Workspace. Every Workspace that account owns inherits it.
2. **A registry of keys.** Every key has a definition: name, kind (on/off or number), how an override and a Size combine (an override replaces the Size's value), and a description. A key that is read but not defined is an error found by a check, as in Trusted Codes.
3. **Set by Ziffr Cloud only.** Per Size and per account override (with a reason and an end date). No Size includes Release Lists at first; the overrides cover the maintainer and the pilot. Prices and restrictions can be added later without code changes, only data.
4. **Push first.** Cloud pushes through a new `/api/cloud/v1/feature-access` route, signed like the existing limits, and reconciles on a schedule. Installations without Cloud (self-hosted) have every feature on until a licence exists. The signed document that an Installation pulls is for those licences and comes later.
5. **`payerOf(account)`** is the one function that says who pays. It returns the account today. A real organisation, with a shared pool of capacity, is its own spec; the seam must allow that one account belongs to at most one organisation, that the organisation holds the access and the capacity, and that an Owner still sees only their own lists.
6. **Code lives in `ee/`.** The gate and its hook live in the open core; Release Lists, notices and the import link live in `ee/` under their own licence. The recipient side works on any Installation that has the feature.
7. **Lapse.** What is out stays; whatever adds reach, or an update, stops. *Stopped:* creating a list, adding a Metric to a list, adding or inviting a Recipient, publishing a Release. *Never stopped:* reading, withdrawing a number, revoking an invitation, removing a Recipient, erasing Recipient data, downloading the record. A number whose publisher lapsed shows the status `unmaintained` (set by the gate, cleared when access returns); only the "latest" link carries the flag.
8. **Recipients counted** as distinct email addresses across all the Owner's lists: pending invitations count, revoked and erased ones do not.
9. **Notices** have their own budget from `release_list_recipients`: one notice per Recipient per Release is always allowed. The Workspace's ordinary Sending Limit applies to everything else.

### Release Lists

10. **Only the Owner** creates lists, invites, and publishes. Members, Connectors, Feeds and Stand-ins never do. A value that is submitted, imported or changed never reaches a Recipient until the Owner publishes a Release with a reason.
11. **Access levels:** named Recipients only in version 1. No list is public.
12. **Publisher domain** (R13): the Owner proves a domain with a DNS TXT record Ziffr gives them, and their own sign-in address must be on that domain. Until then nobody can be invited. Notices show "from acme.com, verified".
13. **Recipient** is a new kind of reader (`RecipientActor`), separate from Member, Guest, Contact and View Link. It reads only the lists it was invited to, may press confirm, can never write. Sign-in is the existing email link, bound to the requesting browser; no passkeys in version 1.
14. **Cutoff.** A revoked Recipient's view freezes at the moment their access ended: they see every Release up to then and nothing newer. On revoking, the Owner may also choose "hide everything now". Erasing a Recipient's data ends their access entirely.
16. **Erasing an Owner** (decision 2026-12-03). The list and its Releases stay, as the numbers are the Workspace's; the person's id is emptied and the list is marked ended: it publishes and tells nobody more, Recipients keep what they were given and see "This list has ended", another Owner may read it and withdraw a Release. A Workspace that goes with its only member takes its lists with it.
15. **One recipient never sees another** (R12). No email open tracking (R14).

## Out of scope for version 1

Passkeys, first-device approval, machine keys, public lists, a read API, price lists (tables with versions), seals, webhooks, dependency chains, an organisation model, a Stand-in publishing for an Owner, and any Size that includes the feature.

**Built since (owner decision 2026-12-04):** a Release Reminder: an Owner may set a list to remind them every week, month, quarter, half year or year, a chosen number of working days after the period ends (3 to start with), to publish; it goes to the Owner only, publishes nothing and tells no Recipient (decision 10 stands).

## Order of work

1. The gate: the registry, the table, the Cloud route, the check, the Admin screen. Nothing else needs it to be finished first.
2. Release Lists and the Owner-only Release (needs 1).
3. The publisher domain (needs 2).
4. The Recipient reader: email link, confirm button, cutoff (needs 2 and 3).
5. Notices (needs 4).
6. The import link, only after the formula test in Google Sheets and Excel passes (PRD question 8). If it fails, redesign R10; nothing else is lost.
7. The organisation spec, as a spec of its own.

Interviews of publishers and a paid-pilot ask run alongside the build. The feature is switched on only for the maintainer's account until a publisher agrees to pilot it.

## Security and review

Needs a review by risk: the Recipient reader (new outside input, new visibility), the cutoff, the notices (sending messages), and the gate's lapse rules. Layout and text need none.

## Testing

`*.db.test.ts` for every new core operation: the gate (on, off, override, expiry, lapse), each stopped and never-stopped operation, `payerOf`, Recipient reads at and after the cutoff, one Recipient never seeing another, erasure. A check fails when a gated key is used without the gate.
