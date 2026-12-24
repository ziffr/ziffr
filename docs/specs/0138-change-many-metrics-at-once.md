# 0138: Change many Metrics at once

**Status:** draft. Mock-up shown to the owner. Tickets are made once the spec is accepted.

## Why

Whoever runs more than a handful of Metrics changes the same thing on many of them: a new person takes over, a team starts
submitting, a group of numbers moves to weekly, an Approval is introduced. Today the Metrics list can select rows only to download
values, ask for a note, make a Spreadsheet Link and delete. Everything else is one Metric page after another.

## Decisions

1. **One place.** The Metrics list, with the checkboxes and bar it has, gains **Change…**. No new page and no new way to select.
2. **The same forms.** Each change opens the fields the single Metric page uses, with the same words and the same checks.
3. **The same rules.** Each Metric is changed by the core operation the single page calls. Bulk gives nobody a right they lack on one
   Metric, and writes the same Audit Log line, with a shared batch number.
4. **Look before saving.** The sheet says how many will change, how many already have the value, and which cannot change, each with
   its reason. **Apply** changes the rest; a Metric that cannot change never stops the others.
5. **Add and remove, never replace.** People, access and Tags are added or removed. A single-value field that differs between the
   chosen Metrics reads **Mixed** and is left alone unless set.
6. **Undo and Redo, once.** As in any app: the message after Apply offers **Undo**, and after it **Redo**. Only the last batch,
   and only until your next change or until you leave the list. Nothing is kept for later.
7. **All plans.** It is convenience over what every plan can do one at a time, so it is not a paid feature.

## What can be changed

| Menu entry | Change | Who may, per Metric | Cannot, for example |
|---|---|---|---|
| Owner | hand over to a Member | the owner, an Owner or Admin | a number of a Hierarchy |
| Submitters | add, remove | the owner or an Editor | a calculated Metric |
| Access | add or remove a person or Group as Viewer or Editor | the owner | a number of a Hierarchy |
| Workflow | assign, remove (its Approvers come with it) | the owner | a calculated Metric; an Approver who may not see it |
| Frequency | the period | the owner or an Editor | values or targets by period exist; a Total or Retention that would break |
| Numbers | unit and its position, format, decimals, direction, Aggregation | the owner or an Editor | a Rating, a Total that would break |
| Targets and limits | Target Range; Allowed range | the owner or an Editor; Allowed range: the owner | targets outside the new range |
| Collecting | Submission Rule, ask for a note, accept future periods | the owner or an Editor | a calculated Metric |
| Tags | add, remove | as on the Metric page | |
| Visibility in lists | hide, show | as on the Metric page | |
| History | Retention | as on the Metric page | an Aggregation that cannot be condensed |
| Archive | archive, restore | as on the Metric page | something still uses it |

**Delete…** stays as it is. **Not in bulk:** name, other names, description, Calculation Note, formula, Total parts, Target Series
and Projections. They differ from Metric to Metric; a file (spec 0115) is the way to bring many.

## How it behaves

### Selecting
The box at the head of the table ticks every Metric the list shows after search and filters, so "all with this Tag" is two presses.
Under **Archived**, **Change…** offers only **Restore**. One batch takes at most 200 Metrics.

### The sheet
It opens on the right on a computer and fills the screen on a phone, over the list, so the selection is not lost. Top: what is being
changed and for how many. Then the fields. Then **What happens**: "14 will change", "3 already have it", "2 cannot" with names and
reasons under it. Where a change needs a yes on the single page (a unit or direction change on a Metric with values, showing
something to more people), the sheet asks once and names the Metrics concerned. **Apply to 14 Metrics** saves.

### Messages
A bulk change never sends one message per Metric. Adding a Submitter asks nothing at once; the next scheduled ask includes the new
Metrics. The sheet has an unticked **Ask them now**, which sends one message listing all of them. Handing over sends the new owner one
message.

### Undo and Redo
The message after Apply stays until it is closed or replaced, with **Undo**; ⌘Z or Ctrl+Z does the same. After Undo it offers
**Redo** (⇧⌘Z or Ctrl+Y). There is one step: the next batch, leaving the Metrics list or reloading the page ends it, and there is
no list of earlier batches. Undo puts back, per Metric, what the batch changed, if it is unchanged since; the others are listed. It
never sends a message and never takes back one already sent. Values are never touched, and a frequency is not undone once values
exist in the new one. Undo and Redo check each Metric again, like any change.

### Elsewhere
- **API:** one call taking Metric ids and one change, answering per Metric. A key stays within its Scopes; handing over stays with
  a person. There is no Undo call: send the opposite change.
- **MCP and Ask Ziffr:** propose the change with the same "What happens" list, apply after the person's yes.
- **Demo:** off. **Guests:** no **Change…**.

## Build order

1. The core: one batch, per-Metric outcome, batch number in the Audit Log, Undo and Redo. The sheet with **Tags** and **Archive**.
2. People: Owner, Submitters, Access.
3. Process: Workflow, Frequency, Collecting.
4. Settings: Numbers, Targets and limits, visibility, Retention.
5. API, MCP, Ask Ziffr, user guide, release note.

Slices 1 to 4 change who can see or change things and each gets a security review.

## Open

- Dashboards, Decks and Workflows have lists too. They keep what the Content page does today; a later spec may give them **Change…**.
