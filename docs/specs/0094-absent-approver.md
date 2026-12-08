# 0094: When the Approver is not there

**Status:** built (tickets 1 to 4). **Tracking issue:** #2270.

## Why

Only the Approver an Approval was given to can decide it. If they are Away, ill or have forgotten, the value stays not approved and the period cannot be locked. Changing the Workflow's Approvers does not move a pending Approval. The only way out today is to send the value again.

## What changes

### 1. The Approver is Away

- An Approve step may name a **Stand-in** for each Approver. Optional, chosen by the Workflow's owner.
- When an Approval is due to someone who is Away, it goes to the first of these who may take it: their Stand-in, the Metric's owner, the Workflow's owner.
- An Approval that is already open moves the same way on the next Workflow run after the Approver's Away began.
- If nobody may take it, it stays with the Approver and the period's page says why. Being Away never leads to a Self-check or to counting a value without Approval.
- When the Approver comes back, a moved Approval stays where it is.
- Away counts as it does for filling in (spec 0046): set by the person, or by an Owner or Admin of the Workspace.

### 2. Handing an Approval over

- On a waiting value, the Workflow's owner and the Workspace's Owners and Admins get **Hand over approval**, and choose who decides instead.
- The step's own Approver can hand over their own.
- Nobody is passed over in secret: the previous Approver is told who has it now and who moved it.

## Who may take an Approval

The same rules for both ways, checked in the core when it moves and again when it is decided:

- Never the person the value is from, nor who entered it.
- Never someone who is already an Approver of this value, before or after this step: each step is a different person.
- Never a Guest, a Feed or a person who is blocked or has left.
- A Metric's owner, a Workflow's owner or a person chosen at hand-over must already see the Metric: moving an Approval never shows a number to someone new. The same holds for a Stand-in (#2308): only someone who sees every Metric the Workflow is on is offered or newly saved as one, and one who does not see the Metric when its Approval moves is passed over, for that Metric only. A saved one is never removed because they stopped seeing one (a Metric attached since, access taken away): they stay through later saves, and the editor tells the Workflow's owner, naming only Metrics the owner sees. Only the step's own Approver needs no other sight of it.
- Stand-ins never chain (#2308): an Approval moved or handed to someone else goes, if they are Away too, to the Metric's owner or the Workflow's owner, else it stays. The Stand-in for filling in (spec 0046) plays no part.
- Someone an Approval was moved to cannot hand it on as its holder (#2308). The Workflow's owner, Owners and Admins can, through their role.
- **Nobody hands an Approval to themselves.** An Owner or Admin who could would be able to approve anything.

## What happens to the old task

It is closed as handed over. Its buttons, replies and sign-in-free links decide nothing from then on, on every Connector. The new Approver gets an ordinary Approval task, and it appears in their daily list.

## Record

Each move is in the Audit Log and on the period's timeline: from whom, to whom, why (Away, or handed over by whom). Never the value.

## Not included

- Moving an Approval automatically after a number of days without an answer.
- Letting an Owner or Admin approve in someone's place.
- Checklist Tasks and Self-checks: a Checklist Task already has a Stand-in, and a Self-check is the submitter's alone.

## Tickets

1. Move an Approval (core): one operation with the rules above, the old task closed, record and notice, database tests for every refusal.
2. Away: Stand-in in the Approve step and in Workflow Templates, new and open Approvals move, editor field.
3. Hand over approval: button on the waiting value, the list of people who may take it.
4. Guide, glossary (Stand-in, Approval) and threat model.

Each of tickets 1 to 3 gets a security review: they change who can approve.

## Done when

- An Away Approver's pending and new Approvals reach someone who may decide them, without anyone doing anything.
- An Owner or Admin can unblock a period in under a minute, and cannot approve it themselves that way.
