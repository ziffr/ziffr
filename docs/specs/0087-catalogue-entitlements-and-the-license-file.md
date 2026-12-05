# 0087 The Catalogue, what an Installation may have, and the license file

**Status:** draft, nothing built. **Placeholder issue:** #1953 (the signed license file); the tracking issue and the tickets are opened only when the owner approves this spec. Builds on spec 0081 (Feature Access), spec 0086 (Organisations), spec 0029 and ADR 0013 (Sizes), spec 0040 and ADR 0015 (trials), specs 0030, 0059, 0070 and 0073 (Packs and the Marketplace). Written after the owner's decisions of 2026-12-05, quoted below.

## Owner decisions that shape this spec (2026-12-05, binding)

1. **Offers and Organisations stay free** in the open code. Paid things live in `ee/` or as Packs in the Catalogue.
2. **Without a license: free features ON, `ee/` or paid features OFF.**
3. **A Catalogue limits what an Installation or Organisation may have.** The first limit wanted is the **number of Workspaces** (a free self-hoster gets, for example, 3). **The same mechanism applies to hosted Ziffr**, so a free hosted plan stays possible if the owner ever wants one.
4. **Paid Packs come through the Catalogue too** and are also buyable by self-hosters. How billing works when a Pack comes from a **third party** is **open**.
5. **Needed:** the Catalogue, **Catalogue management**, **license creation and renewal**, and **Stripe as the last mile**: the Catalogue's descriptions are pushed to Stripe, Stripe's product id is mapped back to a set of features and limits kept in OUR Catalogue (never feature meaning in Stripe metadata, the earlier decision), and a Stripe event triggers the generation or renewal of a license for hosted Organisations and for self-hosted Organisations.

Earlier decisions this spec keeps: operators of self-hosted Installations must not see how Ziffr does billing (a signed file, public key in the image; owner, 2026-12-03); the signing key lives in the owner's hosted Infisical with a copy in the password manager, signed automatically by a small signer service on the Cloud box (owner, 2026-12-04); trials only on hosted Ziffr (ADR 0015); Stripe holds only product, price and subscription ids.

## Problem Statement

Feature Access (spec 0081) can say that a feature is off or limited, but only Ziffr Cloud can fill it, and an Installation without Ziffr Cloud has every feature on, with no limit of any kind. That cannot stay once there is anything to sell to a self-hoster: a Workspace cap for free self-hosting, a paid feature such as Release Lists, a paid Pack. Three gaps:

1. **Nothing says what is free.** There is no list in the open code of what every Installation has with no license, so "free on, paid off" cannot be applied, and a limit such as "3 Workspaces" has no home.
2. **A self-hoster has no way to receive what they bought** without Ziffr Cloud pushing to them, and an operator must not be given Ziffr Cloud's shared secret (`ZIFFR_CLOUD_KEY`), whoever holds it can forge any push.
3. **Nobody has said how it is sold**: where the offerings are defined and changed, how a payment becomes a license, how it is renewed, and what happens when a payment fails or a Pack is made by someone else.

## Solution

One list of what exists (the **Catalogue**), one rule that turns it into what a given Installation or Organisation may use now (the **resolver**, which is today's `resolveFeature` with more sources), and one signed file (the **License**) that carries a purchase to a self-hosted Installation. Hosted Ziffr keeps its pushed values; both end in the same resolver.

```
 Stripe event --> Ziffr Cloud (private) --> Catalogue entry (features, limits, Packs)
                      |                           |
                      | signer builds + signs     | hosted: push (existing routes)
                      v                           v
               License file ------------> Installation (public code)
          (renewed online, or uploaded)         |
                                                v
        resolver, per key, first that names it:
        1 master switch (off wins)   2 pushed override   3 pushed Size
        4 verified License           5 free defaults of the Catalogue (public code)
                                                |
                                                v
             core operations refuse what adds reach (Workspace, Recipient ...)
             what exists keeps working
```

Everything in the public repo works without the private one. The public repo holds the registry, the free defaults, the verifier and the enforcement; the private repo holds the paid entries, prices, Stripe and the signer.

## Terms (to go into `GLOSSARY.md` in ticket 1, rule 1)

`GLOSSARY.md` was checked for every word below. It already says **Workspace Limit** (the most Metrics a Workspace may hold; its _Avoid_ list names quota, cap, allowance and plan), **Size** (a hosted Metric bundle; _Avoid_ plan, tier, package, edition), **Feature Access** (what an account may use; _Avoid_ entitlement, plan, tier, licence, permission), **Pack** (no code; _Avoid_ add-on, bundle) and a Metric Catalog and a Calculation Catalogue (not this).

- **Catalogue**: everything Ziffr sells or gives, as **Catalogue Entries**; versioned. Spelled with "ue" like the Calculation Catalogue and never "catalog" (that is the Metric Catalog). The free part is in the open code (the **free defaults**); the paid part is in Ziffr Cloud.
- **Catalogue Entry**: one thing in the Catalogue: a code, a name, who it is for (a hosted Organisation, an Installation, or both), the Feature Access values it gives (flags and numbers by registry key), optional Packs, and its **seller**. A **Size is a Catalogue Entry** that also sets the Workspace Limit: reuse, no new bundle word. We do not coin Plan, Package or Edition (all _Avoid_).
- **License**: a signed file that tells one Installation which Catalogue Entries it has and until when. **Spelling: "license", US**, as in `ee/LICENSE`, the glossary's "license key" and about four times in five in `docs/`. The glossary's old _Avoid_ of "licence" in Feature Access is edited to say "licence" is the same word spelled the other way, not a second term.
- **Installation ID**: a random UUID made once by an Installation (spec 0070 only describes a "random Installation ID" for the Marketplace; no such ID exists in the code or migrations today, so **ticket 3 creates it**, stored in `installation_settings`). It names no person, company or address.
- **Workspace Allowance**: the most Workspaces an Organisation (on a self-hosted Installation: the Installation) may hold. **Workspace Limit keeps meaning Metrics.** The glossary check says "allowance" is on Workspace Limit's _Avoid_ list, so the name is allowed only if ticket 1 moves it: Workspace Limit's _Avoid_ keeps "quota, cap, plan" and gains "(for the number of Workspaces say Workspace Allowance)"; the new entry says "not a Workspace Limit, which counts Metrics". Alternative if the owner dislikes it: "Workspace Count Limit" (clear but heavy). Recommended: Workspace Allowance.
- **No new word for the effective rights of one subject**: "Entitlement" is on Feature Access's _Avoid_ list and Feature Access already is that, extended to say where a value came from. In the License, each line is a "Feature Access value", in code `grants`.
- **Paid Pack = Marketplace Pack.** There is one Pack format and one Marketplace (specs 0030, 0059, 0073). A Pack is free or sold; "sold" is a property of its Marketplace listing and a Catalogue Entry, not a second kind of Pack.

## Decisions

### D1 The one resolver

`resolveFeature` (`packages/core/src/feature-access.ts`) gets more sources and keeps its shape. Per key, the first source that names the key wins:

1. **Master switch** (Installation Setting). `ZIFFR_OFFERS` stays a plain Installation Setting that, when off, turns Offers off for everyone, whatever any license says. A key may name a master switch in the registry; today only Offers has one and it needs no key (D10).
2. **Pushed override** (hosted): a live override replaces everything below, as today.
3. **Pushed Size** (hosted): as today.

**What "hosted" means, and when pushed values count (A1).** The code calls an Installation hosted when `ZIFFR_CLOUD_KEY` is at least 32 bytes (`hostedByCloud` in `installation-days.ts`, `cloudEnabled` in `cloud-api.ts`). A self-hoster can set such a key and push `release_lists: true` with no end date to their own Cloud API, skipping the License; and switch trials on, which would also be excluded from the Workspace Allowance (unlimited Workspaces). **Rule:** pushed values (override, Size) and trials count for `paid` keys and for the Workspace Allowance only when a verified License with `sub.kind: "hosted"` is present; the Cloud key alone never unlocks a paid key. Free keys and the free defaults need no License. Ziffr's own hosted Installations carry such a License (see D3, D4).
4. **Verified License** (self-hosted): its Feature Access value for the key, while the license is live or in grace (D4).
4b. **Grandfather** (proposed, open question 9): a key in use when the free defaults switch on stays on until a fixed date (90 days or more after switch-on), then falls to the next source. Must be decided before ticket 1 fixes this order.
5. **Free defaults** (open code): the registry gives each key a `tier` (`free` or `paid`) and a `default`. A `paid` key's default is off (`false` or `0`); a `free` key's default is on, or its free number (Workspace Allowance 3). The Catalogue's free part is exactly this table plus a `FREE_CATALOGUE_VERSION`.

**How flags and numbers combine.** The most specific source wins; there is no "most generous" across hosted sources (a hosted Size may lower a number below the free default, for example one Workspace for a Small Size, on purpose). Only a **License never takes away what is free**: for a self-hosted Installation the value is the higher of the License's value and the free default (flags: or; numbers: larger, "no limit" being largest). Reason: a license is a purchase, and a mistake in one must not make a free Installation worse than an unlicensed one. A hosted Installation with neither Size nor override gets the free defaults, so a free hosted plan is a Catalogue Entry with a small number and no payment, or simply the defaults. **This is a hosted change:** today the fallback for hosted with no Size is "off" (`source: "none"`); moving it to the free defaults changes what such Organisations get, so it belongs to ticket 8, not ticket 1.

**Change from today, said plainly.** Today an Installation without Ziffr Cloud has every feature on (`featureAccess` returns `source: "installation"`). After ticket 8 it has the free defaults, so Release Lists (`paid`, in `ee/`) are off without a license (owner decision 2). The owner knows of no self-hosted Installation running Release Lists. The switch is its own ticket, with a release note, so it is deliberate. **Until ticket 8, a self-hosted Installation with no License resolves every key to on / no limit exactly as today** (Release Lists do not stop at ticket 1); ticket 8 is the only ticket that changes this.

**Source names** in `FeatureSource` become `override`, `size`, `license`, `default` (replacing `installation` and `none`); the Feature access page in the Installation Admin screens shows them.

### D2 Lapse and lowering

- **Lapse reuses spec 0081 decision 7 unchanged:** what exists keeps working; only what adds reach or updates something is refused. Each gated feature already lists its stopped and never-stopped operations; a new key must do the same in its ticket.
- **A License that ended:** it still counts for a **grace of 14 days** after its end (a notice on the Installation Admin page and the Feature access page names the date), then falls to the free defaults. Monthly licenses are issued about 35 days long (D5), so a missed renewal is visible for about 49 days before anything stops adding reach.
- **Lowering the Workspace Allowance below what exists** (a license ended, a Size lowered, a free hosted plan set to 1): **no Workspace is ever deleted, locked or made read-only.** Creating one more is refused, in plain words: "This Ziffr may hold 3 Workspaces and has 5. Nothing is removed; you can add a Workspace again when it holds fewer than 3 or has a larger allowance." Archiving does not exist for Workspaces, so counting down means deleting one by hand.
- **What counts toward the Workspace Allowance:** the Workspaces of the Organisation except the demo Workspace, Practice Workspaces and Trial Workspaces, the same exclusions as the Metric pool (spec 0086, `20270417100000_organisation_pool.sql`). **Cancelled hosted Workspaces do not count** (recommended; owner may overrule). Cloud `reopen` after payment is exempt: it counts but is never refused.
- **Abuse on hosted:** a per-Organisation cap can be avoided by signing up again with a new Organisation; the cap is a fairness limit, not a wall.

### D3 Who a License belongs to

- **Hosted:** the subject is the **Organisation** (spec 0086). Ziffr Cloud pushes, as today, and the Installation holds a License with `sub.kind: "hosted"` for the pushes to count for paid keys (A1, D1) (Cloud API v1 and v2 routes stay and are the only transport for hosted; `workspaces` becomes one more registry key a Size can set). Ziffr's own hosted Installation does not need a License file. This differs from the placeholder issue's "Ziffr Cloud's own Installations use the same mechanism" on purpose: one **resolver**, two transports, because the pushed path already exists, is tested and needs no key. Ziffr's other hosted Installations (a demo, `next`) get free defaults plus pushes.
- **Self-hosted:** the subject is the **Installation**, by its **Installation ID**. A self-hosted Installation has exactly one implicit Organisation (spec 0086), so "per Installation" and "per Organisation" are the same thing there; the Workspace Allowance is counted per Organisation and nothing more is needed.
- **Binding.** The License names the Installation ID; the verifier refuses a file for another ID ("This license is for another Ziffr"). The ID lives in the database, so a restore or a database move keeps it and the license keeps working.
- **One license on many Installations.** A signature cannot stop it, and we do not pretend it can. What exists: the license terms (`ee/LICENSE`, the reseller clause of the main LICENSE), caps carried in the file that make a breach plain and provable (the Workspace Allowance and Recipient numbers count per Installation), and renewal: an online Installation fetches its renewal with its ID, so two IDs renewing one subscription are visible to Ziffr Cloud, which flags it for a person to read. Offline Installations cannot be seen. Not built: call-home enforcement, obfuscation, hardware binding.
- **A moved Installation** that kept its database keeps its ID and works. One that started fresh has a new ID, runs on the free defaults and the operator asks for a **re-bind** (the license portal, open question 7, or an email): Cloud issues a new file for the new ID with a higher serial and marks the old ID as replaced. Re-binds are limited to a few a year and read by a person.

### D4 The License file

- **Format: a compact JWS** (`base64url(header).base64url(payload).base64url(signature)`), one line of text, file name `*.ziffr-license`, **EdDSA (Ed25519)**. Why: standard, one signature over the exact bytes (no canonical-JSON trap, which "signed JSON" has), verifiable with `node:crypto` without a dependency, and a small file. COSE was rejected (binary and a CBOR dependency for no gain). The verifier accepts **one** algorithm and refuses any other `alg`, `none`, extra headers and unknown critical fields, no JWT library.
- **Header:** `alg` EdDSA, `typ` `ziffr-license`, `kid` (the key id).
- **Claims (payload, version 1):** `v` 1; `iss` `ziffr`; `sub` `{ kind: "installation" | "hosted", id }` (self-hosted Installation, or a hosted deployment, A1); `iat` and `exp` (unix seconds); `serial` (whole number, rises with every license issued for this subject); `catalogue` (the Catalogue version it was built from); `grants`: a list of `{ key, value, entry }` where `key` is a registry key, `value` is a boolean or a whole number from 0 up to the registry maximum or `null` for no limit, `entry` is the Catalogue Entry code and version (for example `bundle-team@3`); `packs`: a list of `{ pack, seller }` (Marketplace Pack id, seller id, D9). **No personal data:** no email, name, company, address or Stripe id; the only identifier is the Installation ID. Unknown keys in `grants` are ignored and shown as "from a newer Ziffr" (so a new feature can be sold before every Installation updated); unknown claim fields are ignored.
- **Parse rules (the whole file is refused on any of these):** `v` is not 1; any `crit` header; `iss` other than `ziffr`; `sub.kind` other than `installation` or `hosted`; duplicate grant keys; a grant value of the wrong kind for its registry key. The same serial again is a no-op (nothing changes, no refusal).
- **One License carries every live subscription (B2).** The serial rises per subject, so a License always carries the grants of every live subscription of the subject (a bundle and a Pack, say), each with its own `until`; a later Pack license must not drop the bundle's grants.
- **Public keys** are compiled into the image as a short list `{ kid, publicKey, notAfter }`. The verifier is offline and never calls anything.
- **Rotation with overlap:** a new key is added in a release; the old key stays in the list until every license it signed has expired (about 14 months, the longest license), then a later release drops it. **Customers who do not upgrade must not break (B3):** the signer picks a `kid` the requesting Ziffr version knows (the version is sent with a renewal, or entered in the portal), and the spec names a minimum supported Ziffr version; an Installation older than that is told to update before renewing. **A leaked key:** a release removes it and names it in `revokedKids`; Installations that never update keep trusting it (stated, D8).
- **Size and shape (untrusted input):** the upload is refused above 8 KB, must be one line of base64url and dots, three parts, header at most 200 bytes, payload at most 6 KB, at most 50 grants and 50 packs, keys and codes at most 60 characters of `[a-z0-9_@.:-]`; everything checked before the signature is looked at and before anything is stored.
- **Outcome of a bad file:** tampered, signed by an unknown or revoked key, for another Installation ID, not yet valid by more than a day, or lower serial than the one installed: **refused with a plain reason and nothing changes**, the Installation keeps its current license or the free defaults. **Never "everything on", never a block of what exists.**
- **Clock rollback and old files.** The high-water mark is **the newest verified `iat` only, never local now** (an NTP jump forward must not pin it in the future and expire a paid license for good); the Installation uses `max(now, highWater)` for rollback only. It also keeps the highest `serial` installed, refusing lower ones (a downgrade by replaying an old file). An operator who edits the database can reset both: stated in D8.
- **Audit events** in the Installation's own log: `license.installed` (serial, entry codes, expiry), `license.renewed`, `license.refused` (reason code, no file content), `license.expired` (when grace starts and ends). The log carries no key or token. Events name the acting Installation Admin; if a person id is stored, it is added to `person_references` (so erasing a person finds it).
- **Screens (Installation Admins only):** a License page next to Feature access: the Installation ID with a copy button; the current license (entries, expiry, grace, serial); **Upload a license**; **Renew online** switch (D5); the last refusal in plain words. Phone rules apply (`docs/guides/phone-screens.md`).

### D5 Creating and renewing a License

- **Issue** happens in Ziffr Cloud when a subscription for an Installation is paid (D7) or a person re-binds. The license names the Catalogue Entries of the subscription and expires at **the end of the paid period plus 35 days**: about 35 to 65 days for a monthly subscription in the plan the owner agreed ("about 35 days"), and the paid year plus 35 days for a yearly one (open question 6). Each renewal is a new file with a higher serial.
- **Online renewal.** With **Renew online** on, a daily job asks `ZIFFR_LICENSE_URL` (Ziffr Cloud's license endpoint) for the newest license when fewer than 10 days remain, sending only the Installation ID, the serial it holds and the Ziffr version. It authenticates with a **renewal token**: a random secret that is **never inside the license file**: the portal shows a one-time activation code, which the Installation exchanges online for the token. It is stored sealed in `installation_settings`, **least privilege: it can fetch the one license of that Installation and nothing else**, revocable in the Cloud, and rotated on each renewal. The reply is a license file that goes through the same verifier as an upload; the job needs no other trust. The switch is off until an Installation Admin turns it on, and says what is sent.
- **Offline.** The operator signs in to the license portal (if the owner wants it, open question 7), or asks, and uploads the new file on the License page. Offline Installations should buy yearly (a monthly renewal by hand is poor service); Cloud says so at checkout.
- **Moving between Entries** (upgrade, downgrade, cancel) is a new license at once on an upgrade; a downgrade or cancel takes effect when the period ends (the file stays valid until then). Proration is Stripe's.

### D6 Signing (the private side; this spec fixes only the interface)

- **Key:** an Ed25519 private key in the owner's **Infisical (hosted)**, a backup copy in the password manager. It is never in a repo, log, env file, image or chat. Project, path and machine identity names are kept where the owner keeps them; this spec names none.
- **Signer service** on the Cloud box: a small separate process under its own user; the web service and the webhook handler can neither read the key nor change the signer. It reads the key at start with a **least-privilege machine identity** (read one secret, one environment, its own identity, separate from other products' identities); 2FA, audit and an alert on that secret.
- **Interface:** `issue(subscriptionId)` only. **The signer reads the subscription state from Stripe itself with its own read-only restricted key, checks the Entry `target` against the subject kind, rate-limits, alerts, and writes every issue to an append-only log; it builds the claims itself and never signs bytes handed to it** (the rule the Marketplace signer already has, spec 0059). A compromised web process therefore cannot choose the entries, the subject, the serial or the expiry. Behind this interface AWS KMS can replace Infisical without changing the file format, the verifier or the request.
- **Trade-off told:** a key in Infisical reaches the signer's memory, so a break-in to the Cloud box could leak it; KMS keeps the key out of memory and is the stronger choice if licensing becomes most of the business. Acceptable at the start because a leaked key is bounded by D4's rotation and by plain terms, and the key signs only licenses.

### D7 The Catalogue, who edits it, and Stripe as the last mile

**What is public and what is private.** The public registry (`FEATURES`) names keys and gives each a `tier` and a `default`; it already names `release_lists`. A "paid key" is therefore just a registry key whose `tier` is `paid`; the public code holds no prices, no Entry names, no Pack contents and no list of what is sold. The private repo holds the Entries.

**Data model (private repo, `catalogue/`).** An Entry is a reviewed file: `code`, `version`, `name`, `target` (`organisation` | `installation` | `both`), `grants` (registry key and value), `packs` (Marketplace Pack id and seller, D9), `prices` (amounts and intervals), `seller`. Rules checked by a test: every `grants` key exists in the public registry and its value fits; a License-target Entry never gives less than the free defaults; **add-only versions**: once any license or push was made from `code@n`, its file is never edited; a change is `code@n+1`, and customers move only by an explicit step (a Stripe subscription update). The Catalogue version is one integer that rises with every merged change.

**Mapping table (private database):** `catalogue_stripe(code, mode, stripe_product_id, price_monthly_id, price_yearly_id)` with a `mode` of `test` or `live` (one `STRIPE_MODE` switch, as Trusted Codes does). **Stripe holds product, price and subscription ids and names and amounts to charge; no feature, limit or Pack meaning, and no metadata the system depends on.** A product code is also the idempotency key for its creation.

**Sync script (idempotent).** `pnpm catalogue:sync` in the private repo reads the Entries and, per mode: creates a Stripe product and prices for a code that has none (idempotency key `catalogue:<code>:<mode>`, ids then written to the mapping), updates a product's name and description in place, and for a changed amount creates a **new price** and archives the old (Stripe prices are immutable; existing subscriptions keep their price until moved). It never deletes a product, prints a plan before changing anything and applies it only with `--apply`, and refuses an unknown mode.

**Catalogue management: options.**

| | Catalogue in reviewed code plus the script | An admin screen in Ziffr Cloud |
| --- | --- | --- |
| Review and history | a pull request per change, a git history, a test that checks every key against the registry | an audit log we must build; changes are not reviewed unless we build that too |
| Safety | no screen that can mint features or prices | a privileged screen to protect (2FA, roles, audit, rate limits): more surface, and it touches money |
| Speed of a change | minutes to hours (a merge and a deploy) | seconds |
| Fits add-only versions | naturally (new file or version) | needs us to build the rule |
| Who can do it | someone who can open a pull request | anyone given the role |

**Recommendation: code plus the script now.** The owner is the only editor, changes are rare, and review is worth more than speed where money and entitlements meet. Revisit when someone who does not write code must change prices weekly (then a screen over the same files, never a second source of truth).

**Stripe events to a License or a push.** Verified with Stripe's signature header and the signing secret (named, never written down here); every event id is stored and processed once, in one transaction with its effect. **Trust rules (B5):** Cloud stores the subject (Installation ID or Organisation) from the signed-in session **before** the Stripe redirect and never reads it from Stripe metadata; every event re-fetches the subscription from Stripe as the source of truth (this settles event order); each subscription item is handled; an unknown price is an alert.

| Event | Effect |
| --- | --- |
| `checkout.session.completed` | links the Stripe customer and subscription to the buyer's account, and to the Installation ID (self-hosted) or the Organisation (hosted); does not grant yet |
| `invoice.paid` | **the one event that grants or renews**: looks up the subscription's product id in the mapping, finds the Entry, then issues a License (self-hosted) or pushes the Size and overrides (hosted). Keyed by (subject, subscription id, period end), so a replay yields the same serial |
| `invoice.payment_failed` | nothing changes at once; Stripe's retries run; no new license until paid. The existing license runs to its end and the 14 days of grace; the Installation Admin sees the date |
| `customer.subscription.updated` | a changed product: new Entry, new license now (upgrade) or at period end (downgrade) |
| `customer.subscription.deleted` and cancel at period end | no further license; the current one ends on its date; hosted follows spec 0029/0040 (the Workspace closes after the grace days, Export first) |
| `charge.refunded`, `charge.dispute.created` | **no revocation list** (offline Installations cannot receive one). For online Installations the renewal returns a superseding License with a higher serial and reduced grants. For offline ones a refund recalls nothing, and a refunded yearly License stays valid up to its end (about 400 days). The subscription is cancelled and no renewal follows; a dispute stops renewals and is flagged for a person |

An unknown product id is refused loudly (an alert, not only a log line). Hosted Organisations follow the same events to the existing Cloud API pushes. **Trials:** none for self-hosters (ADR 0015); hosted trials are Workspace Trials of spec 0040 and are not Stripe trials. **Prices:** monthly and yearly per Entry; self-hosted Entries are priced per Installation with numbers (for example Recipients) as Entry values.

**EU VAT (unsettled; open owner question 2).** Recommendation: Stripe Tax on every price (`automatic_tax`), tax-ID collection for business buyers so reverse charge applies in the EU, prices shown excluding VAT for businesses, Ziffr registered for the One-Stop-Shop; Stripe holds only the tax computation and invoice; the owner's tax adviser confirms before live mode.

### D8 Security: what is and is not prevented

| Threat | Answer |
| --- | --- |
| Forged license | Ed25519 signature checked with a key compiled into the image; one algorithm only; nothing is stored before the check |
| A self-hoster sets `ZIFFR_CLOUD_KEY` and pushes to their own Cloud API | pushed values and trials count for `paid` keys only with a verified `hosted` License (D1); the Cloud key alone unlocks nothing paid. **Still patchable:** an operator who builds their own image can change the check (see the database row) |
| Refund or dispute | no revocation list; online renewal supersedes with a higher serial; an offline License stays valid to its end (D7) |
| License used on another Installation | bound to the Installation ID; the check refuses another ID. A copy on a second Installation with the same ID (a clone) is not prevented; terms, plain caps and renewal visibility only (D3) |
| Key leak | a release drops the key and names it in `revokedKids`; the signer takes a new key with a new `kid`; Installations that do not update keep trusting it, which is why licenses are short and keys live in Infisical with an alert |
| Downgrade by replaying an old file | the serial must be higher than the installed one; the high-water time stops an old unexpired file from being "new" after expiry |
| Clock rollback | high-water time (D4); resets only if the database is edited |
| An admin edits the database to remove the cap or install a value | **Not prevented, said plainly.** The code is open and the operator runs it: a signature stops forging and casual editing, not patching the check out of their own build. The Workspace Allowance is enforced in the core operations (D9) and by a database guard (D9). That stops a second writer or a bug; whoever has the database can also change the stored number. Protection from there is `ee/LICENSE`, the reseller clause and provable caps. No obfuscation work until paying self-hosters exist |
| A Cloud key or token reading data | the renewal token reaches one license; the Cloud API carries counts and ids only (spec 0029); no route reads a Workspace |
| Signer asked to sign something it should not | it takes a request, not bytes, and builds claims from stored subscription state (D6) |
| A webhook replay or forgery | Stripe signature check, stored event ids, idempotent effects (D7) |
| A hostile upload | size and shape limits before the signature (D4) |
| Test signing key | its private half is public, so it is a forgery key if it ever ships: it is injected only by the test setup and is never part of any build (D4 lists the check) |

**Needs an Opus review:** tickets 1 (resolver and creation gate; not Sonnet), 3 (format and verifier, design first), 5 (signer), 6 (webhooks and issuance), 7 (paid Packs) and 8 (the switch-on): they change who may do what, or handle signatures and money. Screens and text need none.

### D9 Where each limit is enforced, and Packs

**Workspace Allowance** is checked in the core, Actor first, at every place a counted Workspace comes into being: `createWorkspace` (`packages/core/src/page-data.ts`), the Workspace import (`workspace-import.ts`), ending a Trial (a Trial Workspace becoming ordinary, `trial_ends_at`) and reopening a closed one. A Practice Workspace never changes into an ordinary one (GLOSSARY.md), so that is no creation path. Note that `createWorkspace` takes a `personId`, not an Actor, so the check resolves the Organisation from the person. The builder lists the paths with a search for `from("workspaces").insert`, `trial_ends_at` and the Cloud `reopen` route, and a core test per path.

**Database guard (A4).** A trigger on `workspaces` that locks the Organisation row (`for update`), or keeps a same-transaction counter modelled on `workspaces_pool_recount` (`20270417100000_organisation_pool.sql`), fires on INSERT and on UPDATE of `trial_ends_at` and `practice_for`, and **skips the demo row** (so the demo seed and the upgrade test pass). It compares the count with a **stored allowance**, rewritten on License install, on a Cloud push and by the daily job. **A stale low stored value must never refuse a create the License allows:** if the guard refuses, the core re-resolves the allowance once and retries before it throws. Cloud `reopen` after payment counts but is never refused. Invitations and ownership hand-over do not create a Workspace (a Workspace never leaves its Organisation, spec 0086), so they need no check; a test says so. One function, `assertWorkspaceRoom(organisationId)`, does the count and throws `FeatureUnavailable`-style words in plain language; the UI shows the same sentence. The Recipient number of Release Lists is enforced by its own existing gate.

**Paid Packs.** A paid Pack is a Marketplace Pack whose listing says it is sold and by whom; the Entry that sells it names the Pack id and the seller. A License carries `packs`; a hosted Organisation gets them pushed. They live in a small table `pack_grants` (subject, pack id, seller, until), not in `FEATURES`, because Packs are many and change faster than releases. The **Marketplace** (private, spec 0059) serves a sold Pack's version file only to a caller that shows a live License (or push proof) naming that Pack; the Installation also checks before installing, but that is a courtesy: **a downloaded Pack is not copy-protected**, and we say so. A lapsed Pack grant follows the lapse rule: what is installed stays; new installs and new versions are refused. Free Packs are unchanged.

**Sold by a third party: options (OPEN, owner decision; question 1).**

| Option | How it works | For | Against |
| --- | --- | --- | --- |
| A. **Ziffr sells, pays the publisher by Stripe Connect** | Ziffr is the seller in checkout; each publisher is a Connect Express account; charges are split with a platform fee and a transfer to the publisher | one checkout, one license, one invoice and VAT treatment; Stripe does payout and KYC; matches "one shop" | Ziffr carries refunds, disputes, VAT and marketplace reporting duties (for example platform seller reporting in the EU); publisher onboarding; Connect fees; needs legal and tax advice |
| B. **Publisher sells by itself, Ziffr only checks a license** | the publisher bills its own customers; Ziffr trusts a publisher-signed or publisher-confirmed grant | no money or tax liability for Ziffr | a second signature scheme and publisher keys to trust (more attack surface), many checkouts, Ziffr cannot make the buying simple or guarantee support; the license must carry a seller key id |
| C. **Ziffr sells, pays out by hand (revenue share)** | as A for buyers; Ziffr pays publishers by bank transfer each quarter from a statement | no Connect build; fine for a few publishers | manual accounting, a trust relationship, not scalable, same liability as A |

**Recommendation:** start with free Packs and paid Packs **made and sold by Ziffr itself** (Entry seller `ziffr`, no third party at all), take **C** for the first outside publisher or two (statement and transfer, no new code), and build **A** when volume shows. Avoid **B**. **Design so any of them can be added without reworking the Catalogue:** an Entry names its `seller` (`ziffr` or a publisher id) and the Marketplace `pack` id; a License line names `{ pack, seller }`; money flows are a Cloud-side concern that never appear in the file. Seller and Pack id are enough for options A and C; under option B the Pack content needs its own publisher signature as well. Decision still the owner's.

### D10 `offers` needs no key

The owner decided Offers is free. A registry key exists for something that is limited, or could become paid. Offers is neither, so **no key**; `ZIFFR_OFFERS` stays what it is today, a plain Installation Setting build gate and master switch (`packages/core/src/accepts-offers.ts`, `offersAreOn`), removed from the switch-on steps of spec 0088 when Offers go live. Recommendation: do nothing in code for Offers in this spec; the master-switch rung of D1 exists only to name that precedence.

## What lives where

**Public repo (this one):** the registry with `tier` and `default`; the free defaults and `FREE_CATALOGUE_VERSION`; the resolver with its sources; the License verifier and the compiled public key list; Installation ID; limit enforcement (`assertWorkspaceRoom`, the database guard); the Installation Admin License page and the extended Feature access page; the renewal client; `pack_grants` and the Marketplace install check; refusal words; Cloud API additions: none for the contract beyond `workspaces` being a valid registry key (a note in `docs/reference/cloud-api.md`).

**Private `ziffr/cloud`:** the Entries and their management; the mapping table and the sync script; the Stripe integration and webhook handler; issuance and the signer; the renewal endpoint and renewal tokens; the optional license portal; payouts if a third-party option is chosen. It depends on the public repo, never the reverse (owner, 2026-12-03).

**Built without the private repo:** tickets 1, 2 (nothing), 3, the client half of 5 and 8, tested with a **test signing key pair kept in the repo for tests only**: its public half is injected **only by the test setup** and is never part of any build (a `NODE_ENV` check alone is not enough, the private half is public); a check fails if production code or the image contains it. **Waits for the private repo:** 4, the signer and endpoint of 5, 6, 7.

## Out of scope

- A call-home that blocks a running Installation, obfuscation, hardware binding, hosting-for-others detection (a legal limit, spec 0086 and the LICENSE).
- Selling storage (price per Metric only; owner).
- A per-seat price. Members stay unlimited (ADR 0013).
- Usage billing and metering beyond the numbers in an Entry.
- A free Size for trials (ADR 0015); a free hosted plan is only made possible.
- Organisation-level Sizes pushed on hosted Ziffr beyond what spec 0086 has built.

## Order of work

Each ticket is one pull request; sizes in builder time (S under an hour, M a few hours, L most of a day). Invisible means no change a person can see.

1. **Resolver sources, free defaults, Workspace Allowance** (L). Registry `tier` and `default`; `FREE_CATALOGUE_VERSION`; new sources and `FeatureSource` names; `workspaces` key; `assertWorkspaceRoom` at every creation path and the database guard (D9, A4); a migration with a **backfill** for the stored allowance; glossary entries of this spec, and **AGENTS.md rule 9 gets one sentence: free-tier limits live in the open code**; the rule that pushed values count for paid keys only with a verified `hosted` License (A1); **a self-hosted Installation with no License keeps every key on / no limit exactly as today, and the free defaults are set to "no limit"**, so nothing is visible (ticket 8 is the only ticket that changes this). `*.db.test.ts` per path, per source, lapse and lowering. **Opus review**, not Sonnet.
2. **None.** `offers` gets no key (D10). Recorded so nobody builds it.
3. **License format, verifier, Installation ID, License page** (L, blocked by 1; **Opus review of the design first**). Test signing key in the repo for tests only. Visible only to Installation Admins, as a page that says "no license". Also: `license.*` audit events (naming the acting Installation Admin, `person_references` if a person id is stored), the `hosted` subject kind, the parse rules and high-water rule of D4, and a check that fails if production code or the image contains the test public key. **Opus review.**
4. **Cloud side: the Catalogue and its management** (M, private repo; blocked by 1). Entries, validation against the registry, mapping table, sync script (test mode).
5. **Signer, renewal endpoint and the renewal client** (L, blocked by 3 and 4; **Opus review**). Signer service and Infisical identity (names the owner provides), renewal token, the daily job and the Renew online switch.
6. **Stripe last mile** (L, private repo; blocked by 4 and 5; **Opus review**). Checkout, webhook handler, events of D7, the first real Entries, test mode first, VAT per the owner's decision.
7. **Paid Packs** (M then L): the table and Marketplace check and Ziffr-sold Packs (blocked by 3, 4 and the Marketplace being live); then the third-party billing option the owner decides (**do not start before the decision**).
8. **Switch on the free defaults** (S, blocked by 3, 5 and a release that announces it): Workspace Allowance 3, paid keys off without a license, the release note and guide text. The only ticket where an existing Installation sees a difference; Installations already above 3 Workspaces keep every Workspace (D2).

Also on the way: the glossary edits of ticket 1, a user guide chapter for the License page in ticket 3 (`docs/user-guide`), and the reference page for the License format in `docs/reference/` (ticket 3).

## Open owner questions (each with a recommendation)

1. **Third-party Pack billing.** Recommended: Ziffr-made Packs first; manual revenue share (C) for the first publisher; Stripe Connect (A) when volume shows; not B. Nothing in the Catalogue changes with the choice.
2. **EU VAT scope.** Recommended: Stripe Tax on, business tax IDs and reverse charge, prices exclusive of VAT for businesses, One-Stop-Shop registration, adviser confirms before live mode.
3. **A free hosted plan?** Recommended: no for now (ADR 0015, "run it yourself" is the free path); the mechanism allows it. If ever: a Catalogue Entry with a Workspace Allowance of 1 and the Metric Workspace Limit of the smallest Size.
4. **The free self-host cap, and its scope.** Recommended: 3 Workspaces, counted per Organisation (identical to per Installation on self-hosted), demo, Practice and Trial Workspaces not counted.
5. **Catalogue management.** Recommended: reviewed code plus the script; a screen only when a non-developer must change prices often.
6. **License length for yearly.** Recommended: the paid year plus 35 days; offline self-hosters buy yearly only; monthly is for online renewal.
7. **A license portal on `cloud.ziffr.net` for offline self-hosters?** Recommended: yes, tiny: sign in, see the Installation ID entered, download the newest file, ask for a re-bind. Built after ticket 6.
8. **What a Pack publisher sees.** Recommended: the number of licensed Installations and sales and payout totals per Pack and period; never an Installation ID, Organisation, person or address.
9. **Breaking change for Release Lists on self-hosters** (all on today, off after ticket 8). Recommended (Opus review): accept, announce one release ahead, **and add a grandfather source between the License and the free defaults**: keys in use at switch-on stay on until a fixed date (90 days or more). This must be decided before ticket 1 fixes the source order (D1 lists it as proposed).

## Security and review

See D8. The License page, the upload and the renewal client take untrusted input (size and shape checks, tested with oversized, truncated, reordered and wrong-algorithm files). The resolver changes what Installations may do, so the existing guard tests for Feature Access (`practice-ways-out`, the gate-use check) are extended, never weakened.

## Testing

`*.db.test.ts` for every new core operation: each resolver source and its order, the license floor on free defaults, lapse and grace (before, inside, after), lowering the Workspace Allowance below the count, each creation path refusing and exempt Workspaces not counting, the database guard. Verifier unit tests: valid, tampered payload, tampered header, wrong `alg`, `none`, unknown `kid`, revoked `kid`, another Installation ID, expired, not yet valid, lower serial, rolled-back clock, oversized, wrong shape. A check fails when the production key list contains the test key. Contract tests of the Stripe handler in the private repo against recorded events (replay, out of order, unknown product).
