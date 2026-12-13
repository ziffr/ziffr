# 0114a: Billing at the Organisation (addendum to spec 0114)

**Status:** draft. Owner decision 2026-12-13 on issue #2920 (Billing moves to the Organisation): GO, and it holds for individual accounts too, because every account has an Organisation (an individual's is an Organisation with one Admin). This addendum works out the "Plan and billing" section and ticket 6 of [spec 0114](0114-organisation-admin-screens.md) in detail, for **both repositories**: this one and the private Cloud repository (`ziffr/cloud`). Builds on [0086](0086-organisations.md) (Organisations) and [0087](0087-catalogue-entitlements-and-the-license-file.md) (Feature Access, Allowances). It changes no decision of 0114; where it has to fill a gap it says so (see "Gaps in 0114").

## What exists today (read from the code)

- **App:** the Billing Owner is one Owner **per Workspace** (`workspace_billing`, `packages/core/src/billing-owner.ts`). Only that person gets a handover token (`handover()` in `cloud-api.ts`, route `settings/size/handover`), and a plan bought elsewhere is refused with "managed in <Workspace>" (`planManagedElsewhere`, from `plan_managed_by`, the `managedBy` field of the push).
- **Token** (contract `docs/reference/cloud-api.md`, "The handover"): `v: 1`, `purpose`, `workspace {id, name}`, optional `organisation {id, name}` (left out for the implicit Organisation), `person {id, email}`, `role: "owner"`, `nonce`, `aud`, `iat`, `exp` (5 minutes), HMAC-SHA256 with the handover key, in the address fragment.
- **Push:** Ziffr Cloud already sets the Plan **per Organisation** (`PUT /api/cloud/v2/organisations/{id}/feature-access`: size, overrides, `paidPlan`, `scheduled`, `paymentProblem`, `managedBy`). An Organisation Cloud never set keeps following the Billing Owner's v1 account.
- **Cloud repository:** it holds only the typed client of the Cloud API and the handover-token reader (`src/handover.ts`, `src/client.ts`). It holds **no Stripe code, no customer mapping and no mail sending**; the rest of Cloud runs outside this repository (the Cloud box). The reader requires `v: 1`, `role: "owner"` and a `workspace` object, and its `purpose` list is `size | billing` while the app also issues `cancel`. Both facts are findings for ticket C1 and for the owner (question 1).

## 1. The target model

- **One Billing Owner per Organisation.** The default is its first Organisation Admin; for an individual account that is the person. Words are the glossary's: Billing Owner, Organisation, Plan, Organisation Admin. No new term.
- **Changing the Billing Owner is by consent, as today.** The Billing Owner (or any Organisation Admin while the holder has left) offers it to another person who holds a role in the Organisation; nothing changes until that person accepts. Decline, withdraw and "no answer" leave things as they are. An offer does not expire (as today).
- **Plan changes** (buy, change, cancel, scheduled change) are done by an **Organisation Admin**. Invoices and the payment method (`billing` purpose) are opened by the Billing Owner, or by any Organisation Admin. A Billing Owner who is not an Admin cannot change the Plan, only see and pay.
- **First purchase:** while nobody has been named (the default holds) and the Organisation has no paid Plan, the Admin who buys becomes the Billing Owner (they are the payer; nobody loses anything), and the other Admins are told. After that the Billing Owner changes only by consent. Buying or changing a Plan never moves it again.
- **When the Billing Owner leaves** (loses every role in the Organisation, is blocked, or is erased): the stored value is cleared by the database as today, and the **effective** Billing Owner is the first Organisation Admin, computed on read. Feature Access never goes off because a person left (0114). Every Admin gets a short mail saying who now holds it and that they can name someone else. A blocked person's offers are suspended; unblocking does not give billing back.
- **Mails.** Payment problems and a Plan ending go to the Billing Owner and in copy to every Organisation Admin; receipts and invoices (Stripe) go to the Billing Owner's address only. The app sends the problem and ending mails, because only the app knows the Admins and their addresses; Cloud tells the app by the push it already makes (`paymentProblem`, `scheduled`) and never learns the Admins' addresses. Mails follow the friendliness rule (everyday words, who, what, what to do).
- **Not covered:** the implicit Organisation (the demo, Workspaces without an Owner) never holds a Plan; its Workspaces keep today's rule (Billing Owner of the Workspace), unchanged.

### Gaps in 0114 (decided here, say if you disagree)

1. 0114 says "the one who changes the Plan becomes the Billing Owner unless another is named" and also "Admin by default". Read together: the default holder stands until the first purchase; the first buyer takes it; later buyers do not (rule above).
2. 0114 does not say who opens invoices when the Billing Owner is not an Admin. Rule above: Billing Owner or any Admin.

## 2. The contract between the repositories

**Principle:** only add; each side reads both versions for at least one release, and the app switch (section 4) decides which token the app issues.

| | Today (v1) | After (v2) |
|---|---|---|
| Buyer named by | `organisation.id` (optional), plus `workspace` | `organisation {id, name}`, **required** |
| `workspace` | required, the one the Owner clicked in | optional `from {id, name}` only so Cloud can say "booked from"; never a key |
| `role` | `"owner"` | `"organisation_admin"` or `"billing_owner"` (what let this person in) |
| `purpose` | `size`, `billing`, (`cancel` in the app only) | the same three, all in the contract |
| `v` | 1 | 2 (Cloud's reader takes 1 and 2) |
| `managedBy` in the push | sent by Cloud | no longer sent by Cloud, ignored if sent; the column stays, unused (add-only) |

- **Cloud stores the customer as the Organisation:** Stripe customer and subscription are keyed by `organisation.id` (a v1 token already carries it for every non-implicit Organisation, so existing customers map without a move). The customer's email is the Billing Owner's.
- **The app tells Cloud who the Billing Owner is** by a new signed read route, `GET /api/cloud/v2/organisations/{id}/billing` giving `{ organisation, billingOwner: { person, email } | null, effective: { person, email } }`, and the reconcile list (`GET /api/cloud/v2/feature-access`) gains `billingOwner` per item. Cloud reads it before an invoice mail and in its nightly reconcile, and updates the Stripe customer's email. Cloud never gets the Admins' or other members' addresses. Only for an Organisation that exists and may hold a Plan (404 otherwise, as the other routes).
- **Cloud tells the app** nothing new: the push per Organisation stays as is. The app ignores `managedBy`.
- **Old tokens in flight** (5-minute life) and an old app against a new Cloud work because Cloud accepts v1 and v2 and keys by `organisation.id` in both. A new app with the switch off still issues v1. A v1 token without `organisation` (implicit Organisation) is refused for a purchase, as today. A new app against an old Cloud is why the switch stays off until Cloud has shipped (section 4).
- **Where the contract is tested:** one fixture (a v2 token payload and the billing-route answer) is written into the reference doc `docs/reference/cloud-api.md` and **copied** into each repository's tests (no imports across: the Cloud repository's rule 1). App: `packages/core/src/cloud-api.db.test.ts` checks the payload we sign against the fixture's shape; the billing route gets a route test. Cloud: `test/handover.test.ts` reads the same fixture; `test/contract.test.ts` (against a real Installation, skipped in CI) calls the new route. A change to either side starts as a pull request in this repository (doc first), then Cloud follows.

## 3. Migrating today's Billing Owners

Add-only migration: new table `organisation_billing(organisation_id pk, billing_owner_id null, pending_billing_owner_id null, updated_at)`, with the same row rules as `workspace_billing`. `workspace_billing` and `plan_managed_by` are **left in place, untouched**. The backfill runs once, per non-implicit Organisation, over the Billing Owners of its Workspaces who still hold a role in the Organisation (a stale or departed one is ignored):

| Case | Result | Who is told |
|---|---|---|
| One Workspace | its Billing Owner; none valid: nothing stored (the first Admin is effective) | nobody |
| Several Workspaces, all the same person | that person | nobody |
| Several different people, Plan managed in one (`plan_managed_by`) | the Billing Owner of that Workspace | each other valid holder, by mail: what changed and who holds it now |
| Several different people, no managing Workspace (nobody pays yet) | nothing stored: the first Admin is effective | each valid holder, same mail |
| None, or only people who left | nothing stored: the first Admin | nobody |
| Individual account | the person (their one Workspace's Billing Owner, or the first Admin, who is the same person) | nobody |
| Demo, Practice, Showcase Workspaces; implicit Organisation | skipped | nobody |

The mails are sent by a job when the switch goes on, not by the migration, so nothing is announced that has not happened. The migration skips demo rows, so it needs no `ziffr.demo_seed`; the upgrade test proves it. Erasing a person (spec 0104) clears their `organisation_billing` rows as it does today's; nothing of other people is touched.

**Reversible?** Yes while the switch has not been on: switching off reads `workspace_billing` again, which was never changed. After changes were made at Organisation level, a rollback function writes the Organisation's current Billing Owner into `workspace_billing` of every Workspace of it where that person is an Owner, and clears it elsewhere (those then have "none", as today when nobody holds it); it is best-effort, documented in ticket A5, not automatic.

## 4. Rollout order that never breaks a paying customer

All of this is an Installation switch, off by default (as the phone block was).

1. **App release A (switch off).** Migration and backfill table, core functions, the new billing route, v2 token code, all dormant; the app still issues v1 tokens and still follows `workspace_billing`. Nothing changes for anyone. *A release of the app only.*
2. **Cloud release C (a deployment to the Cloud box: only on the owner's explicit go).** Reader accepts v1 and v2, customer keyed by Organisation, Stripe email follows the billing route, no `managedBy`. It works with the old app (v1 tokens; where the billing route answers 404 it keeps today's behaviour) and with the new one.
3. **Switch on at next.ziffr.net** (main) and try buy, change, cancel, offer and accept, leave, payment problem, with a test Stripe customer. Then **switch on at app.ziffr.net** (the owner's go; a setting, not a deployment). The mails of section 3 go out now.
4. **Cleanup release (later):** stop reading `workspace_billing` and `plan_managed_by`; drop nothing in the same release.

**Side by side:** with the switch off an Organisation behaves exactly as today. With it on, `organisation_billing` rules; v1 tokens issued before are still accepted by Cloud for their 5 minutes. **Rollback:** switch off (data as in section 3); Cloud needs no rollback because it takes both versions. Only step 2 (C2 and C3 below) needs a deployment to the Cloud box; everything else is a release of the app or a switch.

## 5. Screens

- **Organisation page:** a card "Billing Owner: <name>, change..." (0114). "Change..." opens the side panel with the people who hold a role in the Organisation; naming one makes an offer. The named person sees the offer on the Organisation page and on Home ("Anna asks you to take over billing for <Organisation>": Accept or Decline). The offerer sees "Waiting for <name>, withdraw". An individual account shows "Billing Owner: you" and no change link until there is a second person.
- **Plan page for Organisation Admins and the Billing Owner:** the Plan page of the Organisation (name, Plan, Allowances, Metric Pool use, and the buttons Change plan, Billing and invoices, Cancel plan according to the rules above). No Workspace content.
- **Meanwhile:** with the switch off the Workspace's own Plan page (`settings/plan`) stays as is. With it on, it shows the Plan read-only to Owners and Admins, with "Billing Owner: <name>" and a link for Organisation Admins to the Organisation's Plan page; its handover buttons go away (`settings/size/handover` keeps answering v1 for a Workspace of the implicit Organisation).
- **Phone:** the shared blocks and rules of `docs/guides/phone-screens.md`: the offer is a stacked card with full-width 44 px buttons, the change panel a bottom sheet, fields 16 px, no sideways scroll, checked at 390 and 320, light and dark. A new route gets its Route Tier.

## 6. Security

- **Who may do what.** Change Plan, cancel: Organisation Admin. Invoices: Billing Owner or Admin. Offer: the effective Billing Owner, or any Admin while the stored holder has left. Accept or decline: only the person named, and only while they hold a role in the Organisation. Never a key, a Stand-in, a Guest or the demo. Checked in the core, against the database, not from the role an Actor carries.
- **Consent and audit.** Every offer, acceptance, decline, withdrawal, default change (a leave), first-buyer take-over and Plan change is a line in the Organisation Log (who, what, when; no content). The old holder is told by mail when they lose it. An Admin cannot take billing from a Billing Owner who is still there.
- **Enumeration.** The offer panel lists only people the Admin already sees on the Organisation page. The billing route answers 404 for an Organisation Ziffr Cloud may not hold a Plan for, with one answer for "unknown" and "implicit".
- **What Cloud trusts.** Only the signature (handover key for tokens, API key for calls), `aud` (this Installation), the nonce once, and the expiry. The Organisation id and the email come from the token or the signed route, never from a browser field. Cloud sends no `managedBy` and the app ignores it, so a wrong Cloud cannot redirect a Plan to another Workspace. The token stays in the fragment.
- **Threat model rows** (added to `docs/security/threat-model.md` by A3): "An Admin takes billing from the Billing Owner" (consent, log, mail); "A person who left keeps paying or blocks billing" (database clears, first Admin effective); "A token for one Organisation is used for another" (id in the signed payload, `aud`, nonce once); "Cloud reads more than it needs" (one address, the Billing Owner's, nothing about members).
- **Review level:** Opus for every ticket that changes who may change a Plan or the Billing Owner, the token, or the billing route (A1, A3, C1, C2); Sonnet or none for the rest.

## 7. Ticket split (build order; one builder each)

**ziffr/ziffr (this repository)**

- **A1. Organisation Billing Owner in the core** (M). Migration (`organisation_billing`, backfill per section 3, leave and erase handling), `organisation-billing.ts` (read, effective holder, offer, accept, decline, withdraw, first-buyer take-over), Organisation Log kinds. Needs: the Organisation Log (spec 0114, already in `organisation_log`). Tests: `organisation-billing.db.test.ts` (every case of section 3, consent, fallback, left, blocked, erased), upgrade test. Review: Opus.
- **A2. The gate and the mails** (S). Feature Access reads the Organisation's effective Billing Owner behind the switch; the v1 fallback follows it; payment-problem, Plan-ending and "billing moved" mails to the Billing Owner with copies to Admins; the job for the migration mails. Needs A1. Tests: `paid-plan.db.test.ts` and `billing-owner.db.test.ts` extended, mail recipients. Review: Sonnet.
- **A3. Token v2 and the billing route** (M). `handover()` for Organisation Admins and Billing Owners (v2 payload, purpose rules, `managedBy` no longer asked), `GET /api/cloud/v2/organisations/{id}/billing`, `billingOwner` in the reconcile list, reference doc and fixture, threat-model rows. Needs A1. Tests: `cloud-api.db.test.ts`, route test with the signed-call helper. Review: Opus.
- **A4. Organisation page card and offer flows** (S). The "Billing Owner: <name>, change..." card, panel, offer, accept, decline, withdraw (server actions call the core only), Home entry for the person offered. Needs A1. Tests: action tests, page test, demo read-only list entries; look at 390 and 320. Review: none beyond A1's (no new rule).
- **A5. Organisation Plan page and the switch** (M). Plan page of the Organisation, Workspace Plan page read-only with the switch on, the Installation switch itself, the rollback function, user-guide chapter, release note. Needs A2, A3, A4. Tests: page tests, switch on and off both behave. Review: none.
- **A6. Cleanup** (S, after rollout). Stop reading `workspace_billing` and `plan_managed_by`; remove `managedBy` from the contract text. Needs the owner's word that step 4 may run.

**ziffr/cloud (private)**

- **C1. Reader takes v2** (S). `verifyHandoverToken` accepts v1 and v2 (roles, `from`, the `cancel` purpose), fixtures from the reference doc. Needs the A3 doc merged. Tests: `test/handover.test.ts`. Review: Opus (signature code).
- **C2. Customer is the Organisation** (M). Keying of Stripe customer and subscription by `organisation.id`, email from the billing route, nightly reconcile; client method `getBilling`. Needs C1, A3 released, and question 1 below answered. A deployment to the Cloud box only with the owner's explicit go. Tests: client tests, `test/contract.test.ts` against a real Installation. Review: Opus (billing).
- **C3. Stop sending `managedBy`** (S). Needs C2 live and A5 on. Review: Sonnet.

## 8. Open questions only the owner can decide

1. **Where is the rest of Cloud?** The `ziffr/cloud` repository holds only the client and the token reader; Stripe customers, checkout and Stripe mails live elsewhere (the Cloud box). C2 and C3 cannot be sized or reviewed until that code is in a repository the builders can read. Recommendation: move it into `ziffr/cloud` first, or name the tree that is the source.
2. **The first buyer becomes Billing Owner** (rule in section 1)? Recommendation: yes. The alternative (the buying Admin must first be named by consent) adds a step for the multi-Admin customer and protects nobody.
3. **A Billing Owner who is not an Admin opens invoices and the payment method but cannot change the Plan.** Recommendation: yes, as written.
4. **Migration where Billing Owners differ** (section 3) keeps the person if all agree and otherwise falls to the first Admin, instead of always the first Admin as 0114 says. Recommendation: accept; it changes nobody who pays today.
