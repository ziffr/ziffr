# 0114: The Organisation Admin screens

**Status:** draft. No tracking issue and no tickets yet: they are opened when the owner approves this spec. Builds on spec 0086 (Organisations), spec 0087 (Feature Access, Allowances), spec 0094 (Hand over approval) and the existing Workspace invitations and removal. Written after the owner's decisions of 2026-12-13 (below), which also answered the open questions of the first draft.

## Why

An Organisation exists in the code (spec 0086, steps 1 to 3: the table, Organisation Admins, the Metric Pool, renaming), but an Organisation Admin can do almost nothing with it. A business with several Workspaces cannot see who is in which of them, put a new colleague into the right ones in one go, switch off a leaver or a contractor everywhere at once, or see its own use of the People, Guest and Workspace Allowances. Spec 0086 planned a roster and a one-step offboarding as step 4 and held it until a customer needs it. This spec settles what those screens are, and above all what they never are: a way to read a Workspace.

## Decisions

Decided by the owner on 2026-12-13, final.

1. **An Organisation Admin never reads content.** No Metric, value, note, comment, dashboard or Thread, on any screen, in any count that names one, in the log or in a mail. If an Organisation Admin should read something, a Workspace Owner invites them into that Workspace, as anyone. An Organisation Admin can never add themselves to a Workspace.
   *Future option, recorded and not built:* if the rule is ever changed, the way is an **explicit auto-add** of the Admin as a member of every Workspace of the Organisation: an Organisation setting, the Owners told, the Admin visible in each member list, logged, reversible. Nothing here makes it harder: the Admin has no hidden path into a Workspace that such a setting would have to close, and the log and the member lists already have the lines it would use.
2. **Screens:** an Organisation people list (derived); add people to chosen Workspaces; block and unblock a person for this Organisation; and remove only as "ask the Workspace Owners to remove them". Details below.
3. **Billing:** the Organisation Admin can change the Plan and then holds it and is the Billing Owner, unless another person is assigned. Billing moves to the Organisation as a **separate, later ticket with its own review** (ticket 6).
4. **Hosted Team or Business Plan only.** Self-hosted Installations keep the Installation's Users page.
5. **No domain claims, no e-mail-domain auto-join.** Two companies that both call themselves ACME are deliberately not solved here.
6. **An Organisation log** of every add request, block, unblock, removal request, Plan change and Billing Owner change, visible to Organisation Admins only: who, what, when, never content.
7. **Adding people is a request, approved in the Workspace** (owner's answer to the first open question, and a change of design, 2026-12-13). An Invitation by an Organisation Admin into a Workspace where they hold no role waits for that Workspace's Owner or Admin to approve. The design below is the **Organisation Request**, one mechanism for adding and removing.
8. **A block is final** (second open question). The Organisation's block cannot be lifted by a Workspace Owner. The blocked person can ask the Organisation Admins to look again.
9. **One Billing Owner per Organisation** (third question): an Admin by default, anyone with a role by consent. Payment problems and a plan ending go to the Billing Owner and in copy to every Organisation Admin.
10. **A Workspace always keeps one unblocked Owner** (fourth question). An Admin cannot block the last one; the way round is a Removal Request and the Owner's choice.
11. **The people list shows how many Metrics a person owns, per Workspace** (fifth question): a number, never a name or a value.
12. **No default "admin Workspace".** The owner asked whether a default Workspace that gives the Admin a role would let the existing invitation code be reused unchanged. It does not: an Invitation into Workspace X needs a role **in X**, and a role in some other Workspace does not give one. It would also cost a Workspace Allowance slot (a Free plan may allow only one Workspace), add a thing to explain to every customer, and change "an Organisation goes with its last Workspace". So it is not built. It stays a possible **later** option for Organisation-level Metrics and a Dashboard fed by Cloud, and is no part of this spec. The request design below needs no change to `inviteByEmail` either, which is what the idea was for.

## New words (to go into `GLOSSARY.md` with ticket 1, and added to it in this pull request)

- **Organisation Block**: an Organisation Admin's block of a person for one Organisation. _Avoid_: ban, suspend, deactivate, disable. Not a **Blocked User**, which an Installation Admin sets for a whole account. The Blocked User entry gets one sentence saying so.
- **Organisation Request**: what an Organisation Admin files for a Workspace's Owners and Admins to answer: either to **add people** (e-mail addresses, one Workspace, a role) or to **remove** a person. It changes nothing until one of them approves. _Avoid_: ticket, order. Not an Approval, which is something else.
- **Removal Request**: the kind of Organisation Request that asks the Owners of each Workspace where a person has a role to remove them. _Avoid_: offboarding order, kick. The add kind is simply an "add request" in plain text, not a term of its own.
- **Organisation Log**: the record of what Organisation Admins did, seen by them only. _Avoid_: audit trail. The Audit Log stays the Workspace's.

Everything else is the existing words: Organisation, Organisation Admin, Workspace Owner, Member, Guest, Invitation, Plan, Billing Owner, Feature Access, Workspace Allowance, People Allowance, Guest Allowance, Stand-in, Handover.

## Who sees and does what

| Who | Sees | Does |
| --- | --- | --- |
| Organisation Admin | The people list, the allowances, the Workspaces' names and each person's role there, how many Metrics each person owns per Workspace (a number), the Organisation Log, the state of their own requests | Adds people, blocks and unblocks, asks for removal, (ticket 6) changes the Plan and names the Billing Owner |
| Workspace Owner | In their Workspace: who was added, blocked, or asked to be removed, and by whom | Approves or declines an add request (decision 7), removes a person through the existing removal and hand-over, makes another Owner |
| Blocked person | That their access to this Organisation's Workspaces is paused, and who to ask | Signs in; uses every other Organisation |
| Anyone else | Nothing of this | Nothing |

- **Only an Organisation Admin** of that Organisation reaches these operations. The core checks it on every call (`organisationActor`), never the screen alone, and a person who is an Admin of one Organisation has nothing in another.
- **The last Admin cannot leave** (exists: `leaveOrganisation`). A Workspace Owner is not thereby an Organisation Admin.
- **An Organisation Admin cannot be blocked.** To block one, make them an ordinary person first (an Admin steps down, or another Admin removes the role, which exists or is added with ticket 3). Same line as "nobody blocks an Installation Admin" today. An Admin may be added to Workspaces by Owners and then is a person like any other there; the list shows them as such.
- **Nobody blocks themselves.**
- **An Admin cannot reach any Workspace through these screens.** Nothing on them takes a Workspace id from the page and returns anything but names, roles and counts.
- **The people never leak across Organisations.** The list and every operation read only the memberships of this Organisation's Workspaces. They never show or reveal which other Organisations a person belongs to, whether an address already has an account, or an account-wide fact (so no "last sign-in", which spec 0086 decision 4 listed: it would tell an Admin where the person is active).

## The Organisation people list

Everyone with a role (Owner, Admin, Member or Guest) in any Workspace of the Organisation, once, derived (no member list of its own). The demo, Practice and Trial Workspaces follow the same exclusions as the Allowances.

- Per person: name, address, per Workspace its name and their role there, and per Workspace **how many Metrics they own** (a number, archived ones left out). Never a Metric's name, never anything of its values. A number is the only thing about content an Admin may see; it is the same count the handover already shows an Owner, and it is needed so the Admin can tell a leaver with 40 Metrics from one with none. Accepted: it tells the Admin a person owns Metrics the Admin could not see.
- Per person: **blocked** or not, and any open Removal Request with where it stands per Workspace.
- At the top: the use of the **People Allowance**, **Guest Allowance** and **Workspace Allowance** ("23 of 25 people, 4 of 10 Guests, 3 of 5 Workspaces", or "no limit"), counted as spec 0087 defines them. A blocked person is not counted in the People Allowance or the Guest Allowance (decision 2).
- Pending Invitations in a list of their own (address, Workspace, role, by whom), as an Owner already sees them in the Workspace.
- Search by name or address, filter Blocked, and filter by Workspace and role. Paged like the Installation's Users page.
- Not included: Contacts without a login, Made-up People, Access Keys, Feeds.

## Add people

An Organisation Admin enters one or more addresses, picks one Workspace of the Organisation (the screen lets them pick several and files one request each) and a **role** there (Guest, Member or Admin; never Owner: only a Workspace Owner makes an Owner, as `transferOwnership` today, and a request for the Owner role is refused).

- **It is an Organisation Request, not an invitation by the Admin.** The Admin files an **add request**: addresses, one Workspace, a role, as a row like the Removal Request (same table, same inbox). Nothing about Invitations changes: `inviteByEmail` stays as it is and needs no lift-out.
- **Where the Admin already holds Owner or Admin in that Workspace**, the request is approved at once and the normal Invitation is made as today, by them.
- **Otherwise** it appears to that Workspace's Owners and Admins in the **Organisation Requests** inbox in the Workspace's settings (add and removal requests together), with the addresses, the role and who asked. When **one of them approves**, the existing invitation function runs **as that approver**, so every rule holds unchanged: roles, the address checks, the per-Workspace and per-sender mail limits, "Do not invite me again", Guest Allowance and People Allowance ("No room for another person"), Trial Workspace wording, the one-time accept. A **decline, or no answer, sends nothing.**
- **Why this answers the attack:** an Admin who may not read content could otherwise invite a second address of their own as a Member and read through it. Now a person who is already inside the Workspace always decides, and sees the address first.
- **What the Admin sees:** only counts (waiting, approved, declined) and the names of Workspaces, never content, and not whether an approver's decision led to a mail or an accepted Invitation.
- An address without an account gets one at sign-up, as for any Invitation. A person can be in many Organisations. The answer to the Admin is the same for an address with an account and one without, and never says whether they are in another Organisation.
- A request names **only e-mail addresses, one Workspace and a role**. It can be withdrawn while it waits. It does not expire; an approver who has not answered after 14 days is reminded once (as for removal).
- **No combined mail.** `INVITATION_EMAILS_PER_ADDRESS` is 3 per address, and adding one person to five Workspaces used to look like a problem. It no longer is: each approver makes their own Invitation, so the rule counts per approver and Workspace as today.
- Mail to the Owners and Admins: *"Ben, who looks after Acme on Ziffr, asks to add Anna to Sales as a Member. Nothing happens until you say yes."* The person gets the ordinary Invitation mail, as today.

## Block and unblock

An **Organisation Block** pauses one person for one Organisation, and nothing else. It is reversible and it never touches their login, their other Organisations, their history or their Workspaces outside this Organisation.

**What "cannot use" means, in the code as it is.** Today the only block is the Installation's: `person_blocked(person)` reads the account (`banned_until`), auth refuses its sign-in, and the callers listed in `user-block.ts` (about 25 files: keys and assistants, Personal Webhooks, replies by mail and chat, personal form links, Calendar Links, Deliveries, digests) ask it. It is **account-wide and permanent**: what the person made is revoked for good. An Organisation Block must be per Organisation and reversible, so it cannot reuse that function, and it must not touch the account.

One new answer, `personBlockedIn(personId, workspaceId)`, true when the account is blocked **or** the person has an Organisation Block for the Organisation that owns that Workspace (the Workspace's Organisation never changes, spec 0086). Every caller of `personBlocked` that has a Workspace in hand switches to it; those without one (the opt-out mail, the welcome mail) stay on the account question. A guard test lists the callers and fails for one that is on neither (as the "every reader" tests do), so a new way in cannot forget it.

| Way in or out | While blocked in the Organisation |
| --- | --- |
| Signing in | Works. The account is untouched. |
| The Workspace switcher and the role lookup (`viewer.ts`) | The Organisation's Workspaces are not offered and the role is none, so no page, action or route of that Workspace answers. A page says "Your access to Acme's Workspaces is paused" and names the Organisation's Admins. Other Organisations' Workspaces work as before. |
| The core `Actor` for a person | Not built for a blocked person in that Workspace: every operation refuses. |
| Access Keys, connected assistants and Access Keys used on the API or MCP | Refused for that Workspace's data while blocked. Not revoked: unblocking brings them back. |
| Personal Webhooks of that Workspace | Stop sending while blocked; resume on unblock. |
| Replies and answers by email, Slack, Teams, Telegram, WhatsApp | Refused with the existing "not accepted" words; nothing is recorded as theirs. |
| Prompt links, personal form links, Calendar Links, Spreadsheet Links, Combined Prompts | Refused while blocked; work again on unblock. |
| Deliveries and mail *to* them from that Workspace (`sendingHeldBack`) | Kept in the Outbox ("Kept in the Outbox: this person is blocked in this Organisation"), as for a Blocked User. Nothing is sent to them about it except the one mail below. |
| Workflows that name them | Steps that send to them hold; Approvals and Checklist Tasks waiting on them stay with them and show as waiting on a blocked person. |
| Stand-in, Approver and hand-over choices | They are not offered as a Stand-in or successor, and an Approval is never moved to them (spec 0094 already excludes a blocked person; it now means this too). |
| View Links and shares *they* made | Not acting as them, so they stay; the Workspace's Owners see who made them and can revoke. (Different from the Installation block, which revokes them for good.) |
| Their Metrics, Dashboards and duties | Stay in place, owned by them, marked "owner is blocked". Nothing is handed over by blocking. |
| People Allowance, Guest Allowance | Not counted while blocked. Unblocking is an addition: if there is no room it is refused with the plain words, nobody is removed. |
| Accepting an open Invitation | Refused while blocked. |
| Another Organisation's Workspaces | Untouched in every row above. |

**Guards.** A Workspace always keeps one Owner who is not blocked: blocking the person who is the last unblocked Owner of any Workspace is refused, naming that Workspace, until another Owner exists (the Owners make one). This means an Organisation Admin cannot leave a Workspace with nobody in charge, and cannot block every Owner to disrupt it.

**Who is told.** The person gets one mail (below). Each Workspace's Owners and Admins are told with the person's name and the count of what they own there (Metrics, open Prompts, waiting Approvals), and each Workspace's Audit Log gets a line ("Anna was blocked by the Organisation, by Ben") so a Workspace sees it. Unblocking is told the same way.

**Appeal.** The Organisation's rule is final for a Workspace Owner: an Owner cannot lift an Organisation Block on their own Workspace (the Organisation, not the Workspace, decides who works in it), but sees every block and its reason-free line. A blocked person gets a button "Ask the Admins to look again" that sends one message to the Organisation's Admins (once a day, no content). That is the whole appeal. See open question 2.

Mail wording (to the blocked person, friendly, no blame): *"Acme has paused your access to its Workspaces on Ziffr. Your Ziffr account is fine and your other places are as they were. What you made at Acme stays where it is. If you think this is a mistake, ask Ben or Cara, who look after Acme on Ziffr."* On unblock: *"Your access to Acme's Workspaces is back."*

## Remove: ask the Owners

An Organisation Admin cannot remove anyone from a Workspace directly (this replaces spec 0086 decision 5, which allowed one-step removal: the owner's decision keeps the Workspace's Owners in charge of who leaves a Workspace and what happens to what they own).

- The Admin chooses a person and one or more Workspaces (or "every Workspace they are in") and files a **Removal Request**: the same table and the same **Organisation Requests** inbox as the add request (see Add people). It appears to **each Workspace's Owners** with the counts the Handover already shows (Metrics, Dashboards, Decks, Workflows the person owns; waiting Approvals, open Prompts).
- The Owner chooses **Remove** (the existing removal with its Handover: they pick the successor, `removeMember`) or **Not now**. Nothing is removed by the request itself. The request records per Workspace: waiting, removed (by whom, when) or declined.
- A person who is the only Owner of a Workspace cannot be removed until another Owner exists (`removeMember` refuses; the request says so to the Owner).
- The Admin sees the state per Workspace, never what the Owner chose to hand over to whom beyond the Owner's name. A request can be withdrawn. It does not expire; an Owner who has not answered after 14 days is reminded once.
- Block and removal are independent: an Admin may block now and ask for removal after, or the other way round. A block keeps everything in place; removal moves it.
- Mail to Owners: *"Ben, who looks after Acme on Ziffr, asks you to remove Anna from Sales. She owns 12 Metrics there, so you choose who takes them over. Nothing changes until you do."*

## The Organisation Log

Every Organisation Admin action is one line: **who, what, when**, with the person it was about and the Workspaces, never content. Kinds: person added (the request, and each Invitation's outcome), person blocked, person unblocked, Removal Request made, Removal Request answered (per Workspace: removed or declined), Admin added, Admin left, Plan changed, Billing Owner offered, accepted or changed. Visible to **Organisation Admins only**; not to Owners, who see their own Workspace's Audit Log line for what concerns them. Kept like the Audit Log, with the same rule when a person's account is erased (the name goes, the id stays). Counts and ids only; the table stores no text the Admin typed except a short optional note on a block (the Admin sees it, the blocked person does not).

## Plan and billing

Today **Billing Owner is recorded per Workspace** and is the one Owner who pays for its Feature Access; a plan is changed, cancelled and billed only by the Billing Owner of the Workspace that bought it (`managedBy`, `/settings/size/handover`, a signed token of the Owner, Workspace and purpose that Ziffr Cloud takes). The Organisation Admin cannot do any of it unless they also own that Workspace.

**The change (ticket 6, separate, its own review):**

- **Plan owner and Billing Owner.** An Organisation Admin may change the Plan from the Organisation screens. The one who does becomes the Organisation's Billing Owner unless another person is named. The Billing Owner is one person per Organisation (an Organisation Admin by default; any person with a role in a Workspace of it by consent, offered and accepted as today). The words are the glossary's: Plan and Billing Owner; no new term.
- **Existing Billing Owners per Workspace.** Migrated, not dropped: the Organisation's Billing Owner is that of the Workspace named in `managedBy` if there is one, else the first Organisation Admin. Other Workspaces' Billing Owners lose the role at the move; each is told by mail what changed and who holds it now. Spec 0086 decision 7 ("no separate billing role", Admins hold billing together) is replaced by this: there is one named Billing Owner, as the glossary says.
- **What a Billing Owner who leaves does.** Today features are off until an Owner takes billing over. At Organisation level the Billing Owner falls back to the first Organisation Admin, so Feature Access never goes off because a person left.
- **The Plan page.** The Plan and billing page (`/settings/size`) becomes a page of the Organisation, shown to Organisation Admins and the Billing Owner: name, limits, use of the Metric Pool and Allowances. It shows no Workspace content. The Workspace's own page keeps showing the Plan to Owners and Admins, read only.
- **The contract between the app and Ziffr Cloud (words only; Cloud is a private repository).** The signed handover token names the **Organisation** as the buyer and the person as its Organisation Admin or Billing Owner, not an Owner of one Workspace; `managedBy` goes (the Plan is the Organisation's); Cloud takes the Stripe customer as the Organisation's, stored against the Organisation id before the redirect as spec 0087 says; the person who pays is the Billing Owner. **Who is the payer:** the Billing Owner's account is the Stripe customer. **Who gets the mails:** receipts and invoices go to the Billing Owner; a payment problem or a plan ending goes to the Billing Owner and, in copy, to every Organisation Admin, so a missed payment never sits with one inbox. Cloud's push of a plan or a payment problem is unchanged in shape (it is already per Organisation). Cloud and the app change together behind a version of the contract; until then the Workspace route works as today.
- The Organisation Log records Plan change and Billing Owner change.

## Which Installations get it

Only **hosted Ziffr on a Team or Business Plan**. Two things must both be true: the Installation is hosted (`installationIsHosted()`) and the Organisation holds the new Feature Access flag **`organisation_admin`** (kind flag, tier paid, default off, combine `override_replaces_size`; Cloud turns it on in its Team and Business Plan definitions and an override can add it). A License on a self-hosted Installation cannot grant it: the screens do not exist there.

What exists today (`organisations.ts`: rename, Admins, leave) stays free and unchanged; the key gates only the new screens and operations, so nothing already free is taken away.

**Self-hosted:** the implicit Organisation has no screens. Its operator's people list is the **Installation's Users page**, which is not duplicated. How they relate on hosted: the Users page is Ziffr's operators' view of every account at the Installation, never what is in a Workspace, and its block is the account-wide, permanent **Blocked User**. The Organisation screens are the customer's own view of its own people, and its block is the reversible **Organisation Block**. Neither reads the other's table, an Organisation Admin never sees the Users page, and an Installation Admin has no extra power inside an Organisation's log.

## Release plan

- Ships dark: an Installation Setting `ZIFFR_ORGANISATION_ADMIN`, off, and the Feature Access flag; both are needed. The owner switches it on app.ziffr.net when satisfied, after ticket 5, and not before; ticket 6 has its own switch and waits for the Cloud change.
- Each ticket ships behind it with its database tests; nothing is visible to any customer until the switch.
- Guide chapter for the Organisation screens, written with ticket 1 and extended per ticket. Release note when switched on.

## Phone

A new Route Tier entry per page (`apps/web/src/lib/route-tiers.ts`): the Organisation screens are **phone-ok** (an administrator's tool, but blocking a person from a phone at night must work). Checked at 390 and 320 wide, light and dark, no sideways page scroll (the list is rows, not a wide table), tap targets of 44 px, fields of 16 px, and plain words. The block and unblock buttons are reachable from the person's row without opening a desktop-only editor; Add people works on a phone as a short form (addresses, then Workspaces with a role chip each). No intro text on a phone unless it is state or instruction (`keepOnPhone` for the blocked-state line).

## Threat model rows (to add to `docs/security/threat-model.md` with ticket 3)

| Threat | Answer |
| --- | --- |
| An Organisation Admin reads content | No operation or screen returns a Metric, value, note, comment, dashboard or Thread; a test asserts every Organisation function's return shape; the Admin has no role, so every visibility rule sees them as nobody. |
| An Admin adds themselves, or a second address, to read | An Admin cannot add themselves; an add request into a Workspace where the Admin holds no role waits until an Owner or Admin of that Workspace approves, and the approver sees the addresses and who asked. |
| An Admin invites an attacker | The approver's own Invitation, under every ordinary rule (address checks, limits, Allowances, one-time accept), plus the log line. A request for the Owner role is refused. |
| A flood of requests | Per-Admin and per-Workspace rate limits on open Organisation Requests; one open request per address and Workspace; the inbox shows each once. |
| An Admin learns what an approver decided or did | The Admin sees only waiting, approved or declined counts and Workspace names, not whether a mail followed or was accepted. |
| A request carries more than it should | A request names only e-mail addresses, one Workspace and a role; nothing else reaches the approver. |
| An Admin blocks everyone to disrupt a Workspace | A Workspace keeps one unblocked Owner (the block is refused for the last one); every block is told to the Owners and written to the Workspace's Audit Log and the Organisation Log; the Organisation's rule is final, which is the point of an Organisation. A Workspace Owner who does not trust their Organisation's Admins has no way to stop a block, and that is accepted. |
| A blocked person acts through a path nobody listed | One function, `personBlockedIn`, and a guard test that lists every caller of the account question and fails for a way that asks neither. |
| An Admin learns where a person belongs | Reads only this Organisation's memberships; no last sign-in; the same answer for a known and an unknown address; a test creates a person in two Organisations and checks neither Admin sees the other. |
| Blocking is used to push the People Allowance down | Blocked people are not counted; unblocking is an addition and may be refused; nothing is removed. |
| A removal request used to spam Owners | One open request per person and Workspace; the Owner's list shows it once; the same rate limits as above. |
| Billing Owner change takes billing away from an Owner | By consent as today; the previous holder is told; every change in the Organisation Log (ticket 6). |

## Demo, Showcase and tables

Three new tables, all **service role only** (row security on, privileges revoked, like `organisation_admins`): `organisation_blocks` (Organisation, person, by, at, optional short note), `organisation_requests` with `organisation_request_workspaces` (the per-Workspace state), one table for the add and the removal kind, and `organisation_log`. Spec 0051's guard needs every table classified: all are **closed** to the demo (`demo_closed_tables`), and the demo Workspace belongs to the implicit Organisation, which has no Organisation screens, so a visitor cannot reach them. The operations refuse a Showcase's made-up people (`assertNotMadeUp`, as the existing Organisation functions do) and the demo. Each migration is add-only and, if it touches demo rows, sets `ziffr.demo_seed`.

## Not included

- Domains, claiming a domain, joining by domain, anything about two companies both called ACME. **Deliberately not solved here.**
- Direct removal by an Organisation Admin, and a direct add by one; a default "admin Workspace" (decision 12; a possible later option for Organisation-level Metrics and a Dashboard fed by Cloud); the auto-add of Admins into Workspaces (a recorded future option only).
- Single sign-on, SCIM, nested Organisations, moving a Workspace between Organisations.
- Blocking an Organisation Admin, or an Installation Admin's block of an account (exists, unchanged).
- Seeing any Workspace's content, including from the Plan page.

## Open questions for the owner

None. The five questions of the first draft were answered on 2026-12-13 and are decisions 7 to 11.

## Tickets

Each ticket is behind the switch and needs the previous ones as stated. Database tests are in `packages/core` (`*.db.test.ts`). Tickets 2, 3, 4 and 6 get an Opus security review (who may see and do what, outside input); 1 and 5 a Sonnet pass.

1. **The people list.** Includes the glossary terms, the Feature Access flag `organisation_admin` and the Installation Setting, the Route Tier entries, the `organisation_log` table with its writer (so tickets 2 to 4 can log), and the guide chapter.
   - `listOrganisationPeople(actor)`: people with roles, per-Workspace roles, Metric counts, blocked flag, pending Invitations, Allowance use; paged and searchable.
   - Refuses a non-Admin, a self-hosted Installation, an Organisation without the flag, and the demo.
   - Returns no Metric names or values, no last sign-in, nothing from another Organisation.
   - Screen at `/organisation/people`, phone-ok, 390 and 320.
   - Tests: `organisation-people.db.test.ts` (shape, exclusions, two-Organisation person, flag off, non-Admin), `organisation-tables-demo.db.test.ts` (classified closed).
   - Needs: nothing.
2. **Organisation Request: add people, approval in the Workspace.** Holds the table and the inbox that removal reuses.
   - Tables `organisation_requests` and `organisation_request_workspaces`; the **Organisation Requests** inbox in each Workspace's settings for Owners and Admins (add and removal requests together, with the counts for removal); rate limits per Admin and per Workspace; reminder after 14 days.
   - `requestAddPeople(actor, { emails, workspace, role })`: roles Guest, Member, Admin only (Owner refused); approved at once where the Admin is already Owner or Admin there; otherwise `approveOrganisationRequest` / `declineOrganisationRequest` by an Owner or Admin of that Workspace, which runs the **existing invitation function as the approver**. `inviteByEmail` is not changed.
   - Same answer for known and unknown addresses; the Admin sees counts and Workspace names only; one log line each; threat model rows added.
   - Tests: `organisation-add-request.db.test.ts` (rules, approval as the approver, decline sends nothing, at-once case, limits, Allowances through the approver, no Owner role, not the Admin themselves, same answer, rate limits), `invitations.db.test.ts` stays green.
   - Needs: 1.
3. **Block and unblock.**
   - Table `organisation_blocks`; `personBlockedIn` and every caller switched; the guard test that lists callers.
   - `blockPerson`, `unblockPerson`: refused for an Admin, for oneself, and for the last unblocked Owner of a Workspace; notices to the person and the Owners; Audit Log line per Workspace; the "paused" page and the Outbox hold; the blocked person can ask the Admins to look again (an Owner cannot lift a block).
   - Not counted in the People and Guest Allowances; unblock refused when there is no room.
   - Threat model rows added.
   - Tests: `organisation-block.db.test.ts` (each row of the table above, other Organisations untouched, keys and webhooks resume on unblock), `organisation-block-callers.test.ts` (the guard).
   - Needs: 1.
4. **Removal as a request.** Reuses the table and the inbox of ticket 2.
   - `requestRemoval`, `withdrawRemoval`; the Owner's choices Remove (the existing `removeMember` and Handover) and Not now; per-Workspace state shown to the Admin.
   - The Admin never removes directly; a sole Owner is refused with the reason; one open request per person and Workspace.
   - Tests: `organisation-removal-request.db.test.ts` (no direct removal, only Owners answer, hand-over runs, counts, sole Owner, state), `handover.db.test.ts` stays green.
   - Needs: 2 (3 is independent).
5. **The Organisation Log screen.**
   - `organisationLog(actor, filter)`: Admins only, paged, filter by kind, person and day; shows who, what, when, never content; the erase rule for a person's name.
   - Every kind from tickets 2 to 4 is written (a test lists the kinds and fails for one that has no writer).
   - Screen at `/organisation/log`, phone-ok.
   - Tests: `organisation-log.db.test.ts` (Admins only, a Workspace Owner refused, kinds complete, erased person).
   - Needs: 2, 3 and 4 for the kinds; the screen can start after 1.
6. **Later, separate: billing moves to the Organisation.** Own review (Opus), its own switch, built with a Cloud change that is tracked in the private repository.
   - Plan page for Organisation Admins; change Plan from the Organisation; Billing Owner at Organisation level (offer and accept as today), with the migration from per-Workspace Billing Owners and the told mails.
   - Handover token names the Organisation, `managedBy` goes, Cloud takes the Organisation as customer; mails to the Billing Owner and copies to Admins; Feature Access no longer goes off when a Billing Owner leaves.
   - Log lines for Plan change and Billing Owner change; the existing Workspace route stays until Cloud has changed.
   - Tests: `organisation-billing.db.test.ts` (migration cases: one Billing Owner, several, none, one who left; consent; fallback to the first Admin), `billing-owner.db.test.ts` and `paid-plan.db.test.ts` updated, a contract test with Cloud's version.
   - Needs: 1; and Cloud's change, decided with the owner first.

## What this contradicts in earlier specs and code

- Spec 0086 decision 4 (roster with last sign-in) and decision 5 (one-step removal by an Admin) and decision 7 (Admins hold billing together, no separate role) are replaced by decisions 2 and 3 above. A one-line pointer is added to spec 0086.
- The Installation block (`person_blocked`) is account-wide and permanent; it cannot be reused, only joined by `personBlockedIn`.
- Nothing in `inviteByEmail` changes: it needs a Workspace Actor and a role, which an Admin has not, so the Invitation is made by the approving Owner or Admin (the earlier idea of lifting the shared part out is gone).
- `INVITATION_EMAILS_PER_ADDRESS` (3) counts per approver, as today; no combined mail is needed.
