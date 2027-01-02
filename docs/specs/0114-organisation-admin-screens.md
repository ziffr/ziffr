# 0114: The Organisation Admin screens

**Status:** in progress. Tickets 1 to 5 and 7 are built (#2915 to #2919, #2921); ticket 6, billing at the Organisation, is held (#2920). Builds on spec 0086 (Organisations), spec 0087 (Feature Access, Allowances), spec 0094 (Hand over approval) and the existing Workspace invitations and removal. Written after the owner's decisions of 2026-12-13 (below), which also answered the open questions of the first draft.

## Why

An Organisation exists in the code (spec 0086, steps 1 to 3: the table, Organisation Admins, the Metric Pool, renaming), but an Organisation Admin can do almost nothing with it. A business with several Workspaces cannot see who is in which of them, put a new colleague into the right ones in one go, switch off a leaver or a contractor everywhere at once, or see its own use of the People, Guest and Workspace Allowances. Spec 0086 planned a roster and a one-step offboarding as step 4 and held it until a customer needs it. This spec settles what those screens are, and above all what they never are: a way to read a Workspace.

## Decisions

Decided by the owner on 2026-12-13, final.

1. **An Organisation Admin never reads content.** No Metric, value, note, comment, dashboard or Thread, on any screen, in any count that names one, in the log or in a mail. If an Organisation Admin should read something, a Workspace Owner invites them into that Workspace, as anyone. An Organisation Admin can never add themselves to a Workspace.
   *Future option, recorded and not built:* if the rule is ever changed, the way is an **explicit auto-add** of the Admin as a member of every Workspace of the Organisation: an Organisation setting, the Owners told, the Admin visible in each member list, logged, reversible. Nothing here makes it harder: the Admin has no hidden path into a Workspace that such a setting would have to close, and the log and the member lists already have the lines it would use.
2. **Screens:** an Organisation people list (derived); add people to chosen Workspaces; block and unblock a person for this Organisation; remove **now** (the Admin's own choice when filing a removal request: runs at once, logged, the Owners told) or as a plain request the Owners answer; and **add never alone**: adding is always the Owners' decision. Details below.
3. **Billing:** the Organisation Admin can change the Plan and is its Plan owner and Billing Owner by default; the Organisation page shows "Billing Owner: <name>, change..." to name another person who holds a role in the Organisation, **by that person's consent**. Billing moves to the Organisation as a **separate, later ticket with its own review** (ticket 6).
4. **Hosted Team or Business Plan only.** Self-hosted Installations keep the Installation's Users page.
5. **No domain claims, no e-mail-domain auto-join.** Two companies that both call themselves ACME are deliberately not solved here.
6. **An Organisation log** of every add request, block, unblock, removal request, Plan change and Billing Owner change, visible to Organisation Admins only: who, what, when, never content.
7. **Adding people is a request, approved in the Workspace** (unless the Owners switch on "add people without asking", decision 14) (owner's answer to the first open question, and a change of design, 2026-12-13). An Invitation by an Organisation Admin into a Workspace where they hold no role waits for that Workspace's Owner or Admin to approve. The design below is the **Organisation Request**, one mechanism for adding and removing.
8. **A block is final** (second open question). The Organisation's block cannot be lifted by a Workspace Owner. The blocked person can ask the Organisation Admins to look again.
9. **One Billing Owner per Organisation** (third question): an Admin by default, anyone with a role by consent. Payment problems and a plan ending go to the Billing Owner and in copy to every Organisation Admin.
10. **A Workspace always keeps one unblocked Owner** (fourth question). An Admin cannot block the last one; the way round is a Removal Request and the Owner's choice.
11. **The people list shows how many Metrics a person owns, per Workspace** (fifth question): a number, never a name or a value.
12. **Proper administration for Team and Business (owner, 2026-12-13):** "we must have proper org administration for our plans, in particular for Team and Business where there is more than one Workspace." It adds five things, below: **appoint and step down** Organisation Admins from the people list (decision 13), the **Billing Owner on the Organisation page** by consent (decision 3, ticket 6), **remove now** and one Owner switch for adding (decision 14), and the answer **why block stays direct** (decision 15). Summed up: **block is the Admin alone; remove is the Admin alone with "remove now", otherwise a request; add is never the Admin alone.**
13. **Appoint and step down.** The people list has **Make Organisation Admin** and **Step down** buttons. They call the existing core functions `addOrganisationAdmin` and `leaveOrganisation` (`packages/core/src/organisations.ts`) with no change of core logic, so their guards stay and are the rules of this spec: the person must already hold a non-Guest role (Owner, Admin or Member) in one of the Organisation's Workspaces, so an Admin never pulls an arbitrary person in; the last Organisation Admin cannot step down; an Organisation Admin cannot be blocked; an Admin appoints only for their own Organisation. Both are written to the Organisation Log. A **pure administrator** (no Workspace role) is reached this way: invited as a Member, approved (decision 7), appointed, then removed from that Workspace by the Owners if wanted. The role goes only to someone a Workspace's Owners already let in, never to an outsider.
14. **Remove now, and one Owner switch for adding (owner, 2026-12-13).** **Removal** gets a **remove now** option that the Organisation Admin sets when filing a Removal Request: the request is logged as always (Organisation Log and a line in the Workspace's Audit Log) but runs at once, without the Owners approving; the Owners are told right away. It is lower risk because removing a person can never give the Admin access. **Adding people has no override, ever:** an Organisation Admin cannot force an add. The only ways are the Workspace Owner's approval of each add request (decision 7) or the Owners' **own advance switch** "add people without asking" (Member and Guest only, per Workspace, off by default; section "Auto-approval"). The reason: an override would be a sneaky backdoor. The Admin makes another account for themselves, adds it, and reads the Workspace without any Owner deciding. There is therefore exactly **one removal path** (the Admin's remove now, always available, always logged and told) and **one Owner switch** (add without asking). The switch is the same idea as the future auto-add of Admins in decision 1: explicit, visible, logged, per Workspace.
15. **Why block is not a request** (section "Block and unblock"): block stays direct. **Deleting a person's account is not an Organisation Admin action** at all.
16. **No default "admin Workspace".** The owner asked whether a default Workspace that gives the Admin a role would let the existing invitation code be reused unchanged. It does not: an Invitation into Workspace X needs a role **in X**, and a role in some other Workspace does not give one. It would also cost a Workspace Allowance slot (a Free plan may allow only one Workspace), add a thing to explain to every customer, and change "an Organisation goes with its last Workspace". So it is not built. It stays a possible **later** option for Organisation-level Metrics and a Dashboard fed by Cloud, and is no part of this spec. The request design below needs no change to `inviteByEmail` either, which is what the idea was for.

## New words (to go into `GLOSSARY.md` with ticket 1, and added to it in this pull request)

- **Organisation Block**: an Organisation Admin's block of a person for one Organisation. _Avoid_: ban, suspend, deactivate, disable. Not a **Blocked User**, which an Installation Admin sets for a whole account. The Blocked User entry gets one sentence saying so.
- **Organisation Request**: what an Organisation Admin files for a Workspace's Owners and Admins to answer: either to **add people** (e-mail addresses, one Workspace, a role) or to **remove** a person. It changes nothing until one of them approves. _Avoid_: ticket, order. Not an Approval, which is something else.
- **Removal Request**: the kind of Organisation Request that asks the Owners of each Workspace where a person has a role to remove them. _Avoid_: offboarding order, kick. The add kind is simply an "add request" in plain text, not a term of its own.
- **Organisation Log**: the record of what Organisation Admins did, seen by them only. _Avoid_: audit trail. The Audit Log stays the Workspace's.

Everything else is the existing words: Organisation, Organisation Admin, Workspace Owner, Member, Guest, Invitation, Plan, Billing Owner, Feature Access, Workspace Allowance, People Allowance, Guest Allowance, Stand-in, Handover.

## Who sees and does what

| Who | Sees | Does |
| --- | --- | --- |
| Organisation Admin | The people list, the allowances, the Workspaces' names and each person's role there, how many Metrics each person owns per Workspace (a number), the Organisation Log, the state of their own requests | Asks for adding (never alone), blocks and unblocks, removes now or asks for removal, appoints another Organisation Admin or steps down, (ticket 6) changes the Plan and names the Billing Owner |
| Workspace Owner | In their Workspace: who was added, blocked, removed or asked to be removed, and by whom | Approves or declines an add request (decision 7), answers a removal request that is not "remove now" (existing removal and hand-over), makes another Owner, switches "add people without asking" on or off for their Workspace |
| Blocked person | That their access to this Organisation's Workspaces is paused, and who to ask | Signs in; uses every other Organisation |
| Anyone else | Nothing of this | Nothing |

- **Only an Organisation Admin** of that Organisation reaches these operations. The core checks it on every call (`organisationActor`), never the screen alone, and a person who is an Admin of one Organisation has nothing in another.
- **The last Admin cannot leave** (exists: `leaveOrganisation`, the **Step down** button). A Workspace Owner is not thereby an Organisation Admin.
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

### Appoint and step down

- On a person's row, **Make Organisation Admin** (shown for a person who holds a non-Guest role in a Workspace of the Organisation and is not yet an Admin) and, on the Admin's own row, **Step down**. A thin web action calls `addOrganisationAdmin` or `leaveOrganisation` with the Organisation Actor; **no core logic changes** and the web action holds none.
- The guards are those of the core functions (decision 13). A Guest is not offered the button; the core refuses one anyway. The last Admin sees "You are the last Admin. Make someone else an Admin first." An Admin appointing for another Organisation, or someone who is no Admin, is refused by `organisationActor`.
- Both are lines in the Organisation Log (kinds **Admin added** and **Admin left**).
- Who is told: the appointed person gets one friendly mail ("Ben has made you an Organisation Admin of Acme on Ziffr. You can see who works in Acme's Workspaces and ask for people to be added or removed. You cannot read what is in them."); the other Admins are told by name.
- A pure administrator with no Workspace role is reached by: invited as a Member, approved by the Workspace's Owners, appointed, then removed from that Workspace by the Owners if wanted. Nothing here gives a shortcut round the Owners.

## Add people

An Organisation Admin enters one or more addresses, picks one Workspace of the Organisation (the screen lets them pick several and files one request each) and a **role** there (Guest, Member or Admin; never Owner: only a Workspace Owner makes an Owner, as `transferOwnership` today, and a request for the Owner role is refused).

- **It is an Organisation Request, not an invitation by the Admin.** The Admin files an **add request**: addresses, one Workspace, a role, as a row like the Removal Request (same table, same inbox). Nothing about Invitations changes: `inviteByEmail` stays as it is and needs no lift-out.
- **Where the Workspace's Owners have switched on "add people without asking"** (see "Auto-approval"), the request is also approved at once, as that Workspace's own setting allows. **There is no other override and never will be**: the Admin cannot force an add (decision 14).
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

**The block outlives the account** (owner decision, follow-up to #2944). When a blocked person's account is deleted, by anyone, the block row keeps a keyed hash (HMAC-SHA256 under a random key of its own, stored sealed with the Installation's secrets key and sealed again when that changes; in clear on an Installation without one) of the profile's address and of the proven sign-in address, lower-cased and trimmed as sign-in does it, and the name the person had. Neither address is kept. A later account that proves one of them takes the block over before it can read or join anything, so every row of the table above applies to it, accepting an Invitation and add requests included. The block also keeps a hash of each provider's own id of the account, so a way of signing in that does not prove the address (Microsoft's sign-in for any directory) is matched by the same provider account. When there is nothing to match, the entry still stays for the Admins. Every hash stays on the block. A block whose holder is living is not moved to another account: a further matching account holds it too, the Admins still see one entry, and lifting it frees every account that holds it. An address only counts when proven, and another spelling that sign-in treats as another account (`+tag`, dots) is not either. Blocks of accounts deleted before this was built cannot be remembered. Every path that deletes an account stamps the block first, and the database refuses to delete or erase an account whose block has not been remembered. The Admins are given an id of the block, never of the person.

The Organisation Admins see such a block under "Blocked, account deleted" and can lift it. It is shown by the name the person had then, the date and the Admins' own note: the name is the only thing they can recognise, they saw it when they blocked, and they never typed an address. The entry does not change when someone signs up again, so it says nothing about whether the address has an account. Nothing takes an address as input, so nobody can ask whether one is blocked. Hash and name go when the block is lifted or the Organisation is deleted.

### Why block is not a request

A block is the **emergency tool**: a leaver, a compromised account, a contractor whose contract ended an hour ago. It reads nothing, it is reversible, and it cannot be made to wait for someone's approval, because the point is that it works now. The Organisation's rule is final (decision 8). So block stays direct, unlike adding and removing, which change who is in a Workspace or hand over what a person owns. **A Workspace Owner is told** when a person of their Workspace is blocked: the name, who blocked, when, and the Admin's reason if the Admin gave one (the note is optional and, when given, is shown to the Owners too). **Deleting a person's account (erasure) is not an Organisation Admin action at all.** It stays with the person and the Installation's erase flow; no Organisation screen offers it.

Mail wording (to the blocked person, friendly, no blame): *"Acme has paused your access to its Workspaces on Ziffr. Your Ziffr account is fine and your other places are as they were. What you made at Acme stays where it is. If you think this is a mistake, ask Ben or Cara, who look after Acme on Ziffr."* On unblock: *"Your access to Acme's Workspaces is back."*

## Remove: now, or ask the Owners

Block, remove and add differ on purpose: **block is the Admin alone; remove is the Admin alone with "remove now", otherwise a request; add is never the Admin alone.** Removal can never give the Admin access, so it may run without the Owners (this replaces spec 0086 decision 5 in part: the one-step removal is back, but logged, told and handed over, never silent).

- The Admin chooses a person and one or more Workspaces (or "every Workspace they are in") and files a **Removal Request**: the same table and the same **Organisation Requests** inbox as the add request (see Add people). One tick, **Remove now**, is the Admin's to set per request.
- **Without "Remove now"** it appears to **each Workspace's Owners** with the counts the Handover already shows (Metrics, Dashboards, Decks, Workflows the person owns; waiting Approvals, open Prompts, open Tasks). The Owner chooses **Remove** (the existing removal with its Handover: they pick the successor, `removeMember`) or **Not now**. Nothing is removed by the request itself. It does not expire; an Owner who has not answered after 14 days is reminded once.
- **With "Remove now"** the request is logged as always (a line in the Organisation Log and one in each Workspace's Audit Log: who, whom, when, "removed now by the Organisation") and **runs at once**, through the existing removal flow (`removeMember`), without any Owner approving. **Hand-over target:** nothing is orphaned. The person's owned Metrics, Dashboards, Decks and Workflows, their Submitter duties, waiting Approvals and open Tasks go to the **Workspace's Owners**: to the Owner who has held the role longest (other than the person), who may pass them on afterwards; where the existing flow already offers a default successor, that default is used. **All the Owners are told right away**, with the person's name, who asked, and what was handed over (counts and the name of the Owner who received them; nothing about content).
- A person who is the only Owner of a Workspace cannot be removed, now or by request, until another Owner exists (`removeMember` refuses; the Admin and the Owner are told so).
- The Admin sees the state per Workspace (waiting, removed, declined), never what an Owner chose to hand over to whom beyond the Owner's name. A request that waits can be withdrawn; a "Remove now" cannot be (it is done).
- Block and removal are independent: an Admin may block now and remove after, or the other way round. A block keeps everything in place; removal moves it.
- Mail to Owners, waiting kind: *"Ben, who looks after Acme on Ziffr, asks you to remove Anna from Sales. She owns 12 Metrics there, so you choose who takes them over. Nothing changes until you do."* Remove-now kind: *"Ben, who looks after Acme on Ziffr, has removed Anna from Sales. Her 12 Metrics and her open Tasks are now with Cara. You can pass them on."*

## The Organisation Log

Every Organisation Admin action is one line: **who, what, when**, with the person it was about and the Workspaces, never content. Kinds: person added (the request, and each Invitation's outcome), person blocked, person unblocked, Removal Request made, removed now, Removal Request answered (per Workspace: removed or declined), add switch changed, Admin added, Admin left, Plan changed, Billing Owner offered, accepted or changed. Visible to **Organisation Admins only**; not to Owners, who see their own Workspace's Audit Log line for what concerns them. Kept like the Audit Log, with the same rule when a person's account is erased (the name goes, the id stays). Counts and ids only; the table stores no text the Admin typed except a short optional note on a block (the Admins and the Owners of the person's Workspaces see it, the blocked person does not). A change of the add switch is a line too, and so is each "remove now", and also goes into the Audit Log of the Workspace it belongs to.

## Plan and billing

**What exists today:** the Billing Owner is recorded **per Workspace** and is the one Owner who pays for its Feature Access. The Plan page is `settings/plan` of the Workspace, and the handover token is the one of `settings/size/handover` (a signed token of the Owner, Workspace and purpose that Ziffr Cloud takes). A Billing Owner is changed by consent: `offerBillingTo`, `acceptBillingOffer`, `declineBillingOffer` and `withdrawBillingOffer`, or `takeOverBilling` (all in `apps/web/src/app/settings/workspace/billing-actions.ts`). The rest of this section says what moving it to the Organisation changes. Today **Billing Owner is recorded per Workspace** and is the one Owner who pays for its Feature Access; a plan is changed, cancelled and billed only by the Billing Owner of the Workspace that bought it (`managedBy`, `/settings/size/handover`, a signed token of the Owner, Workspace and purpose that Ziffr Cloud takes). The Organisation Admin cannot do any of it unless they also own that Workspace.

**The change (ticket 6, separate, its own review):**

- **The Organisation page shows "Billing Owner: <name>, change...".** The Organisation Admin can change the Plan and is Plan owner and Billing Owner by default. "Change..." names another person who holds a role in the Organisation, and **that person must accept**: the same consent step as today's offer (`offerBillingTo`, then `acceptBillingOffer` or `declineBillingOffer`, `withdrawBillingOffer` by the offerer), now at Organisation level. Until the person accepts, nothing changes; a decline or no answer leaves the Billing Owner as is. The offer, the acceptance and a decline are lines in the Organisation Log.
- **Plan owner and Billing Owner.** An Organisation Admin may change the Plan from the Organisation screens. The one who does becomes the Organisation's Billing Owner unless another person is named. The Billing Owner is one person per Organisation (an Organisation Admin by default; any person with a role in a Workspace of it by consent, offered and accepted as today). The words are the glossary's: Plan and Billing Owner; no new term.
- **Existing Billing Owners per Workspace.** Migrated, not dropped: the Organisation's Billing Owner is that of the Workspace named in `managedBy` if there is one, else the first Organisation Admin. Other Workspaces' Billing Owners lose the role at the move; each is told by mail what changed and who holds it now. Spec 0086 decision 7 ("no separate billing role", Admins hold billing together) is replaced by this: there is one named Billing Owner, as the glossary says.
- **What a Billing Owner who leaves does.** Today features are off until an Owner takes billing over. At Organisation level the Billing Owner falls back to the first Organisation Admin, so Feature Access never goes off because a person left.
- **The Plan page.** The Plan and billing page (`/settings/size`) becomes a page of the Organisation, shown to Organisation Admins and the Billing Owner: name, limits, use of the Metric Pool and Allowances. It shows no Workspace content. The Workspace's own page keeps showing the Plan to Owners and Admins, read only.
- **The contract between the app and Ziffr Cloud (words only; Cloud is a private repository).** The signed handover token names the **Organisation** as the buyer and the person as its Organisation Admin or Billing Owner, not an Owner of one Workspace; `managedBy` goes (the Plan is the Organisation's); Cloud takes the Stripe customer as the Organisation's, stored against the Organisation id before the redirect as spec 0087 says; the person who pays is the Billing Owner. **Who is the payer:** the Billing Owner's account is the Stripe customer. **Who gets the mails:** receipts and invoices go to the Billing Owner; a payment problem or a plan ending goes to the Billing Owner and, in copy, to every Organisation Admin, so a missed payment never sits with one inbox. Cloud's push of a plan or a payment problem is unchanged in shape (it is already per Organisation). Cloud and the app change together behind a version of the contract; until then the Workspace route works as today.
- The Organisation Log records Plan change and Billing Owner change.

## Auto-approval

By default every add request waits for the Workspace's Owners (decision 7). A Workspace's Owners may change that, **for their Workspace only**, with **one switch** in the Workspace's settings, visible and changeable by **Owners only**, **off by default**. Nobody else can pre-set it: not an Organisation Admin, not Ziffr Cloud, not an Installation setting. (Removal has no switch: the Admin's "remove now" is the one removal path, decision 14.)

**"Organisation Admins may add people here without asking."** An add request for this Workspace is approved at once. **This is the higher-risk setting**, and its text says so in everyday words: *"The people added can read everything in this Workspace. An Organisation Admin could add a second address of their own. Only switch this on if you trust everyone who administers the Organisation."* Only the roles **Member and Guest**, never Owner or Admin; a request for either stays waiting for an Owner. The existing invitation function runs as the Owner who switched it on (recorded as "approved by the Workspace's setting"), so every ordinary rule holds: address checks, mail limits, Allowances, the one-time accept. The per-Admin and per-Workspace rate limits of Organisation Requests still apply. The Owners are told each add, by name and role, at once or in a digest.

An Owner may switch it off at any time and it stops at once (an add already approved stays done; one waiting waits again). A switch change is a line in the **Workspace's Audit Log** and the **Organisation Log**, naming who switched it. An Admin of another Organisation cannot use it (the request is checked against the Workspace's own Organisation). It is the same idea as the future auto-add of Admins (decision 1): explicit, visible, logged, per Workspace.

**Why there is no override for adding.** An Admin who could force an add could make another account for themselves, add it, and read the Workspace without any Owner deciding. So the only paths are the Owner's approval of each request and the Owners' own advance switch, both the Owners' consent.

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

## Threat model rows (to add to `docs/security/threat-model.md` with tickets 3 and 7)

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
| A removal request used to spam Owners | One open request per person and Workspace; the Owner's list shows it once; the same rate limits as above; "remove now" sends one notice per Workspace. |
| An Admin creates another account and adds it, to read the Workspace | Refused by design: there is no override for adding, ever. The only paths are an Owner's approval of each request or the Owners' own advance switch "add people without asking", which is off by default, Owners only, Member and Guest only, and says plainly in its text that the people added can read the Workspace and an Admin could add a second address. Where the Owners chose it, that is accepted by their choice; every add is told to the Owners by name and role and is in both logs; rate limits apply; switching off stops it. |
| "Remove now" is used to disrupt a Workspace or to avoid the Owners | Removal can never give the Admin access. It is logged in both logs and told to all the Owners at once with what was handed over; the hand-over goes to the Owners, nothing is orphaned; the sole Owner cannot be removed; per-Admin and per-Workspace rate limits apply; the Owners can re-invite the person. |
| An attacker toggles the add switch | Only an Owner of that Workspace can; checked in the core, not the screen; every change is in the Workspace's Audit Log and the Organisation Log, and the other Owners see it. No Organisation Admin, Cloud setting or Installation setting can set it. |
| An Admin appoints an outsider as Organisation Admin | `addOrganisationAdmin` needs a non-Guest role in a Workspace of this Organisation, so the person was let in by Owners first; Guests and outsiders are refused; logged and the other Admins told. |
| A block is used to avoid answering to anyone | A block reads nothing and is reversible; each Workspace's Owners are told the name, who and when and see the optional reason; one unblocked Owner always remains. |
| Billing Owner change takes billing away from an Owner | By consent: the named person must accept, as today's offer does; the previous holder is told; every change in the Organisation Log (ticket 6). |

## Demo, Showcase and tables

Three new tables, all **service role only** (row security on, privileges revoked, like `organisation_admins`): `organisation_blocks` (Organisation, person, by, at, optional short note), `organisation_requests` with `organisation_request_workspaces` (the per-Workspace state), one table for the add and the removal kind, and `organisation_log`, and (ticket 7) the one add-without-asking switch as a column of the Workspace's settings, closed to the demo like the rest. Spec 0051's guard needs every table classified: all are **closed** to the demo (`demo_closed_tables`), and the demo Workspace belongs to the implicit Organisation, which has no Organisation screens, so a visitor cannot reach them. The operations refuse a Showcase's made-up people (`assertNotMadeUp`, as the existing Organisation functions do) and the demo. Each migration is add-only and, if it touches demo rows, sets `ziffr.demo_seed`.

## Workspace Transfer (ticket #3969)

A person who tried Ziffr on their own can bring the Workspace into their company's Organisation.

- **Offer.** The Workspace's Owner, signed in (never a key or assistant), names an e-mail address of an Organisation Admin in Workspace settings. The answer is the same for every address. One offer waits per Workspace, for 30 days, at most 5 a day per Workspace and per person (one address gets at most 3 offer mails a day); the Owner can withdraw it. The other Owners and the old Organisation's Admins are mailed about the offer. It also ends when the Owner stops being an Owner or is blocked.
- **Answer.** Only the person whose address was named, as an Organisation Admin, sees it under Organisation > Workspace moves: name, people and roles, number of Metrics. They accept or decline. Both sides are mailed, and after a move the old Organisation's Admins too; both Organisation Logs and the Workspace's Audit Log record offer, withdrawal, decline and move.
- **What moves.** The Workspace with everything in it, and its own chat connections. Plan, trial and Billing Owner stay as they are. Offers to and from it end, waiting Organisation Requests for it are withdrawn and "add without asking" is switched off. The old Organisation stays, even with no Workspace. Moving back is the same two steps.
- **Refused** when the new Organisation's Workspace, People, Guest or Metric allowance would be broken, the Owner or a member is blocked there or in the old Organisation (without saying which side), a chat connection is shared with other Workspaces or already there, or for demo, Nordwind and Showcase Workspaces, or while the Workspace is the only one holding its Organisation's running plan. In a paying Organisation, Trial Workspaces count as ordinary ones in that check. The database moves it in one function; nothing else may change the link.
- **Screens.** Offering needs only the installation's Organisation screens switched on, since a person's own Organisation does not have the feature; answering needs the whole gate of the accepting Organisation. The Admin reaches the page from a Workspace of that Organisation.

## Not included

- Domains, claiming a domain, joining by domain, anything about two companies both called ACME. **Deliberately not solved here.**
- A direct add by an Organisation Admin, ever, except through the Owners' own switch (decision 14); an override of the Owners' approval for adding; deleting a person's account; a default "admin Workspace" (decision 12; a possible later option for Organisation-level Metrics and a Dashboard fed by Cloud); the auto-add of Admins into Workspaces (a recorded future option only).
- Single sign-on, SCIM, nested Organisations, moving a Workspace between Organisations.
- Blocking an Organisation Admin, or an Installation Admin's block of an account (exists, unchanged).
- Seeing any Workspace's content, including from the Plan page.

## Open questions for the owner

None. The five questions of the first draft were answered on 2026-12-13 and are decisions 7 to 11.

## Tickets

Each ticket is behind the switch and needs the previous ones as stated. Database tests are in `packages/core` (`*.db.test.ts`). Tickets 2, 3, 4, 6 and 7 get an Opus security review (who may see and do what, outside input); 1 and 5 a Sonnet pass.

1. **The people list, with appoint and step down.** Includes the glossary terms, the Feature Access flag `organisation_admin` and the Installation Setting, the Route Tier entries, the `organisation_log` table with its writer (so tickets 2 to 4 and 7 can log), and the guide chapter.
   - `listOrganisationPeople(actor)`: people with roles, per-Workspace roles, Metric counts, blocked flag, pending Invitations, Allowance use; paged and searchable. Refuses a non-Admin, a self-hosted Installation, an Organisation without the flag, and the demo. Returns no Metric names or values, no last sign-in, nothing from another Organisation.
   - **Make Organisation Admin** and **Step down** buttons: a thin web action over the existing `addOrganisationAdmin` and `leaveOrganisation`, no core logic change; both logged (Admin added, Admin left); the appointed person and the other Admins told.
   - Screen at `/organisation/people`, phone-ok, 390 and 320.
   - Tests: `organisation-people.db.test.ts` (shape, exclusions, two-Organisation person, flag off, non-Admin), `organisation-tables-demo.db.test.ts` (classified closed), `organisation-admins-action.db.test.ts` for the action: a Member is appointed; a Guest is refused; a person with no role is refused; an Admin of another Organisation cannot appoint; a non-Admin cannot; the last Admin cannot step down, another can; an Organisation Admin cannot be blocked (checked again in ticket 3); both log lines exist; a Showcase's made-up person is refused; a pure administrator is reached by invite, approval, appointment and removal from the Workspace.
   - Needs: nothing.
2. **Organisation Request: add people and the shared inbox.** Holds the table and the inbox that removal reuses.
   - Tables `organisation_requests` and `organisation_request_workspaces`; the **Organisation Requests** inbox in each Workspace's settings for Owners and Admins (add and removal requests together, with the counts for removal); rate limits per Admin and per Workspace; reminder after 14 days.
   - `requestAddPeople(actor, { emails, workspace, role })`: roles Guest, Member, Admin only (Owner refused); approved at once where the Admin is already Owner or Admin there; otherwise `approveOrganisationRequest` / `declineOrganisationRequest` by an Owner or Admin of that Workspace, which runs the **existing invitation function as the approver**. `inviteByEmail` is not changed.
   - Same answer for known and unknown addresses; the Admin sees counts and Workspace names only; one log line each; threat model rows added.
   - Tests: `organisation-add-request.db.test.ts` (rules, approval as the approver, decline sends nothing, at-once case, limits, Allowances through the approver, no Owner role, not the Admin themselves, same answer, rate limits), `invitations.db.test.ts` stays green.
   - Needs: 1.
3. **Block and unblock.**
   - Table `organisation_blocks`; `personBlockedIn` and every caller switched; the guard test that lists callers. Block stays direct (section "Why block is not a request").
   - `blockPerson`, `unblockPerson`: refused for an Admin, for oneself, and for the last unblocked Owner of a Workspace; optional reason shown to the Owners; notices to the person and the Owners (name, who, when); Audit Log line per Workspace; the "paused" page and the Outbox hold; the blocked person can ask the Admins to look again (an Owner cannot lift a block).
   - Not counted in the People and Guest Allowances; unblock refused when there is no room. No Organisation screen deletes an account.
   - Threat model rows added.
   - Tests: `organisation-block.db.test.ts` (each row of the table above, other Organisations untouched, keys and webhooks resume on unblock, Owners told with the reason), `organisation-block-callers.test.ts` (the guard).
   - Needs: 1.
4. **Removal as a request, and remove now.** Reuses the table and the inbox of ticket 2.
   - `requestRemoval`, `withdrawRemoval`; the Owner's choices Remove (the existing `removeMember` and Handover) and Not now; per-Workspace state shown to the Admin.
   - **Remove now**: an option the Admin sets when filing; runs at once through `removeMember`, logged in the Organisation Log and each Workspace's Audit Log; owned Metrics, Submitter duties and open Tasks go to the Workspace's Owners (longest-serving Owner, other than the person); all the Owners told at once with name, who and what was handed over, nothing about content.
   - A sole Owner is refused with the reason, now or by request; one open request per person and Workspace; rate limits.
   - Tests: `organisation-removal-request.db.test.ts` (waiting kind: only Owners answer, hand-over runs, counts, sole Owner, state), `organisation-remove-now.db.test.ts` (runs at once; both log lines; nothing orphaned: Metrics, Submitter duties and Tasks all land with an Owner; Owners told; another Organisation's Admin refused; a non-Admin refused; the sole Owner refused; the Admin gains no access; rate limits), `handover.db.test.ts` stays green.
   - Needs: 2 (3 is independent).
5. **The Organisation Log screen.**
   - `organisationLog(actor, filter)`: Admins only, paged, filter by kind, person and day; shows who, what, when, never content; the erase rule for a person's name.
   - Every kind from tickets 1 to 4 and 7 is written (a test lists the kinds and fails for one that has no writer).
   - Screen at `/organisation/log`, phone-ok.
   - Tests: `organisation-log.db.test.ts` (Admins only, a Workspace Owner refused, kinds complete, erased person).
   - Needs: 2, 3 and 4 for the kinds; the screen can start after 1.
6. **Later, separate, last: billing moves to the Organisation.** Own review (Opus), its own switch, built with a Cloud change that is tracked in the private repository.
   - The Organisation page shows "Billing Owner: <name>, change..."; the Plan page for Organisation Admins; change Plan from the Organisation; Billing Owner at Organisation level, offered and **accepted by the named person** as today (`offerBillingTo`, `acceptBillingOffer`), with the migration from per-Workspace Billing Owners and the told mails.
   - Handover token names the Organisation, `managedBy` goes, Cloud takes the Organisation as customer; mails to the Billing Owner and copies to Admins; Feature Access no longer goes off when a Billing Owner leaves.
   - Log lines for Plan change and Billing Owner change; the existing Workspace route stays until Cloud has changed.
   - Tests: `organisation-billing.db.test.ts` (migration cases: one Billing Owner, several, none, one who left; consent: only the named person accepts, a decline changes nothing; fallback to the first Admin), `billing-owner.db.test.ts` and `paid-plan.db.test.ts` updated, a contract test with Cloud's version.
   - Needs: 1; and Cloud's change, decided with the owner first.
7. **Add people without asking (the Owners' switch).**
   - One setting per Workspace in the Workspace's settings, Owners only, off by default: add without asking (Member and Guest only), with the plain-words text of section "Auto-approval". An approved-at-once add runs the existing invitation function as under ticket 2; the Owners are told each time (name, role); rate limits still apply. There is no removal switch (ticket 4's remove now) and no override for adding.
   - A switch change is logged in the Workspace's Audit Log and the Organisation Log.
   - Tests: `organisation-auto-approval.db.test.ts`: off by default; only an Owner can switch (not an Admin or Member of the Workspace, not an Organisation Admin); an add as Owner or Admin is refused even with the switch on and stays waiting; the notice is sent; switching off stops it; an Admin of another Organisation cannot use it; with the switch off no Admin call can add (no override); per-Admin and per-Workspace rate limits hold; both log lines exist.
   - Needs: 2.

## What this contradicts in earlier specs and code

- Spec 0086 decision 4 (roster with last sign-in) and decision 7 (Admins hold billing together, no separate role) are replaced by decisions 2 and 3 above. Decision 5 (one-step removal by an Admin) comes back as "remove now", with the Organisation Log, the Audit Log line, the Owners told and the hand-over to the Owners. A one-line pointer is added to spec 0086.
- The Installation block (`person_blocked`) is account-wide and permanent; it cannot be reused, only joined by `personBlockedIn`.
- Nothing in `inviteByEmail` changes: it needs a Workspace Actor and a role, which an Admin has not, so the Invitation is made by the approving Owner or Admin (the earlier idea of lifting the shared part out is gone).
- `INVITATION_EMAILS_PER_ADDRESS` (3) counts per approver, as today; no combined mail is needed.
