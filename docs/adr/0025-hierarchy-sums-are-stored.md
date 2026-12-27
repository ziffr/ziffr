# Hierarchy sums are stored, and shown only to someone who may see every part

An upper item of a Hierarchy (spec 0131) shows the added-up figure of up to 1,000 items on 12 levels, per number and period. **Ziffr stores that figure and works it out again when something below changes, instead of adding up on each view.** One row per upper item, number and period (`hierarchy_sums`), with how many are in. It is replaced, never versioned.

The database marks what a value, a Correction, an Approver's decision or a move touched; a job works the marks off, each item from the items directly below it in that month's Hierarchy. A stored figure can be the same for everyone who may see it because Item Access flows down only: whoever may see an item may see all below it. Where a person lacks one part, they get no figure.

## Considered Options

- **Add up on each view:** nothing to keep in step, but opening a high item reads every cell below it, and gets slower with every level.
- **Sums as Derived Metrics:** reuses formulas, but a formula reads no other Derived Metric, has no count of what is missing, and does not follow an item that moves from a month on.
- **Keep every past sum:** the history of the values already says what happened; a second history would grow with every Correction.

## Consequences

- A sum lags a change by a moment and reads as updating until the job has run. Self-hosters without Docker Compose call `POST /api/jobs/hierarchy-sums`.
- Every new way of changing a value, a decision or a Hierarchy has to mark what it touched, or a stored sum stays wrong. This belongs in the database, so a new caller cannot forget it.
- There is no "what did this sum say last week". A sum over values already condensed cannot be worked out again.
- Storage grows with values, not with views.
