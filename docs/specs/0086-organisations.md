# 0086 Organisations

**Status:** draft. **Tracking issue:** #1959 (tickets #1960 to #1962 for steps 1 to 3).

Decisions 4 (roster), 5 (one-step offboarding) and 7 (billing held by the Admins together) are replaced by spec 0114 (the Organisation Admin screens, 2026-12-13).

**Step 5 is dropped** (decisions 8 and 9: domain claims and joining by domain), by spec 0114 decision 5: "No domain claims, no e-mail-domain auto-join."

**Step 6, built:** the deletion rule of decision 12, and the Organisation on the Installation Admin pages. **Decided (owner, 2026-12-30):** the free trial stays with the person, as spec 0072 built it (one person's trial may hold up to three Workspaces); it replaces decision 10's one live trial per Organisation. An Admin who is blocked (as a User or by the Organisation) does not count as another Admin. Where the last one cannot name a successor, an Installation Admin does (never naming themselves), audited and only then, meaning the last one is blocked; someone without a Workspace names one on Download my data.

Written after the owner's decisions of 2026-12-03 (listed below). Steps 1 to 3 are approved to build as an invisible foundation; steps 4 to 6 wait for a customer who needs them.

## Owner decisions that shape this spec

- Every Workspace belongs to **exactly one** Organisation. An Organisation with one person is the normal case; there is no separate "personal" type.
- **No free plan on hosted** (free = self-hosting, spec 0040 stands). So hosted makes an Organisation **lazily**, when a person starts a trial
  or makes a Workspace; people who are only invited never get one.
- **Option A: the Organisation holds the plan.** One subscription per Organisation; Feature Access and the Metric pool are the
  Organisation's. A Workspace's own limit becomes an allocation from the pool.
- **No cap on the number of people** (Ziffr prices by Metrics; every Size has any number of members).
- **A Workspace changes Organisation only by a Workspace Transfer** (spec 0114), offered by its Owner and accepted by an Organisation
  Admin of the other one. Otherwise its link to the Organisation is fixed. (Moving the whole Organisation's owner is a different
  thing: Transfer ownership exists.)
- **Cross-Workspace sharing and dashboards spanning Workspaces: now spec 0088 (Offered Metrics), asked for 2026-12-03 (one business, several Workspaces, one source of truth per number). It needs this spec first: "the same Organisation" is its boundary. Not built here.** Visibility across companies already exists:
  an Owner or Admin invites anyone by email into the Workspace with a role (Guest sees only what is shared and never sees other people).
  The Organisation changes none of it.
- **No limit on the number of Workspaces** by default (a Workspace is the visibility boundary; Metrics are the cost driver). The
  Metric pool is counted across the Organisation's Workspaces; counting stays.
- Billing and the commercial design live on the Cloud side (private repo, brief `ziffr-cloud-brief.md`); the open core holds the
  structure and the pushed answers. `payerOf(account)` becomes `payerOf(workspace) -> Organisation`.

## Problem Statement

The Workspace is today the unit of everything: Size, Feature Access (through the Billing Owner), billing. A company with several
Workspaces pays and administers each one separately, has no roster, cannot take a leaver out of all of them at once, and cannot verify
its domain once for all. And the unit of billing is a person, which breaks when that person leaves.

## Solution

An **Organisation** owns Workspaces. It holds the plan (Feature Access and the Metric pool), its own administrators, a roster of who is
in which of its Workspaces, and a verified domain. It is a roster and a rule-setter, **never a reader**: its administrators see no Metric,
value, note, comment, dashboard or Contact in any Workspace (the line Installation Admins already keep).

## Decisions

1. **Words.** New glossary term **Organisation** (its _Avoid_ words are listed with the term in the glossary by ticket 1). The Workspace entry drops
   "organisation" from its _Avoid_ list and keeps "no content is shared across Workspaces" until spec 0088 (Offered Metrics) is built, which then changes that sentence. The org-level role is named
   **Organisation Admin** (recommendation; "Owner" is already a Workspace Role, Billing Owner and more: do not use it a fourth time).
2. **One Organisation per Workspace, fixed.** The link is a required column set at creation. The creator's Organisation (made on the
   spot if they have none) is used, or the one they pick when they administer several.
3. **Organisation Admins are above the Workspaces, not in them.** Being one makes nobody a Member, Admin or Owner of a Workspace and
   shows no content. There can be several; the last cannot leave. Anyone who is a Workspace Owner is not thereby an Organisation Admin.
4. **The roster is derived.** A person is "in" the Organisation when they hold a role in one of its Workspaces; there is no separate
   member list. Per Organisation: Workspaces (name, counts of people and Metrics, never values), people (name, address, role per
   Workspace, last sign-in), pending invitations. A Guest appears as a Guest.
5. **Offboarding in one step.** An Organisation Admin can remove a person from every Workspace of the Organisation. A Workspace where
   the person is the only Owner is listed and blocks the removal for that Workspace until another Owner exists (spec 0071: nobody is
   deleted while owning a Workspace). Their Workspaces outside the Organisation are untouched. Audit line per removal; the Workspace's
   Owners are told.
6. **Plan and pool (Option A), as simple as possible (owner, 2026-12-03).** The Organisation has one plan (a Size-like product on the
   Cloud side) giving Feature Access keys and a Metric pool. **Every Workspace draws from the pool until it is out; there are no
   allocations and no per-Workspace caps** (allocation can come later, on request). Counting across the Workspaces is kept, as a counter
   updated in the same transaction as the Metric it counts, so two Workspaces creating the last Metric at once cannot both succeed. The
   message that refuses a Metric names the pool ("your Organisation has used all N Metrics"), and the roster shows the Metric count per
   Workspace so an Organisation Admin can see who uses it. Known trade-off, accepted: one busy Workspace (a bulk import) can use the
   whole pool and block the others; the remedy is a bigger plan, or a per-Workspace cap added later. The existing per-Workspace limit
   (`PUT /workspaces/{id}/limit`) stays as the Cloud API of today for a Workspace without a pool until a v2 route set by Organisation
   exists.
7. **Billing Owner goes; the Organisation Admin is the billing owner (owner, 2026-12-03: "very likely the org admin is also the
   billing owner").** Its job (who pays, consent to move it) passes to the Organisation, whose Admins hold it together: the creator is
   the first Admin and the default billing contact, any Admin may be named the contact, and the contact changes only by another
   Admin's consent as today. No separate billing role is added. Until
   billing is specified in the Cloud repo, the shipped Billing Owner stays as is and is migrated, not removed in this spec.
8. **Domain.** The Organisation verifies its domain with the DNS record already used for the Publisher Domain; one verification serves
   all its Workspaces (Release Lists included: the Owner's sign-in address must still be on it). A free mail domain cannot be claimed; a
   domain belongs to one Organisation at a time.
9. **Joining by domain is an invitation, never a pull.** A person signing in on the claimed domain may be offered Workspaces that opted
   in; their Owners or Admins approve. Nobody is put into a Workspace, and no Workspace is taken, because of an email address.
   Optional rule: an Organisation Admin may require addresses on the domain for new Members (existing Guests are listed and kept).
10. **Trials** (replaced by the owner 2026-12-30): the free trial belongs to the person, as spec 0072 has it (up to three Workspaces), not to the Organisation; the Trial Limits are unchanged.
11. **Self-hosted Installations** have one implicit Organisation for everything; the operator is its Admin. There is no hosted-style
    billing hierarchy to carry. The licence (spec 0087, #1953) caps Workspaces or Metrics as it needs to, never the number of people.
12. **Account deletion (spec 0071)** keeps its rule in the new words: nobody is deleted while the last Admin of an Organisation that
    still has Workspaces, or while the only Owner of a Workspace. An Organisation with no Workspaces left is deleted with its last person.
13. **Where it lives.** Tables, operations (Actor first, an `OrganisationActor`) and screens in the core; plan, pool, payer and Stripe on
    the Cloud side. Open core for the structure (recommendation); `ee/` only for later SSO and forced claiming.

## Open points for the owner

- **Pool split: decided** (draw until out, no allocation, no cap; allocation later on request).
- **Role name: decided** (owner, 2026-12-03): Organisation Admin.
- **Migration:** one Organisation per existing Billing Owner, all their Workspaces in it; Workspaces with no recorded Billing Owner go to
  their earliest Owner. People never mass-created: only those who own a Workspace get an Organisation.
- **Order against the Cloud repo:** this spec should be settled before its Stripe phase, because Option A fixes subscription granularity
  (one per Organisation) and the Cloud API v2 is keyed by Organisation id.

## Out of scope

Billing details and prices (Cloud repo); a free plan; moving Workspaces between Organisations; sharing or dashboards across Workspaces (spec 0088, after this);
single sign-on and SCIM; forced claiming of shadow Workspaces; nested Organisations; an Organisation across Installations; any cap on
the number of people.

## Order of work (proposed, invisible foundation first)

1. Glossary; `organisations` table, required `workspaces.organisation_id`, backfill, Organisation Admins; no UI, no behaviour change.
2. `payerOf` returns the Organisation; Feature Access keyed by Organisation; Cloud API v2 routes (contract and doc first).
3. The pool: counting across Workspaces, optional cap per Workspace, limit checks.
4. The Organisation screen: roster and invitations (desktop-first); offboarding in one step (Opus review).
5. Domain: generalise the Publisher Domain proof; join-by-domain invitation; optional domain rule. (Dropped, see the top.)
6. Deletion rule update (trials stay per person, decision 10); Installation Admin pages show the Organisation.
Steps 1 to 3 shape the Cloud repo and ship invisibly; 4 to 6 wait for a customer who needs them.

## Security and review

Opus review for steps 2 to 5: they decide who may remove people, who sees memberships across Workspaces, what is billed, and they handle
outside input (DNS proof, sign-in addresses). The line to test: an Organisation Admin can never read any Workspace content, never sign
in as someone, and never see a person's Workspaces outside the Organisation.
