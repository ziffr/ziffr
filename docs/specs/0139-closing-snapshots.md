# 0139: Interim and Closing Snapshots

**Status:** done (approved by the owner). No tracking issue yet.

## Why

A dashboard had one Snapshot per period. Taking it early for a meeting used up the place of the real one. A Send Snapshot step waited until everything was locked and every task done, and gave up without a word after 60 days, so one late value meant that nobody got the report.

## Decisions

1. **Two kinds.** An Interim Snapshot is taken by hand before the period is closed; there is one at most. A Closing Snapshot is the period's one lasting record. Snapshots that exist already count as Closing.
2. **When a period is closed for a dashboard:** every Metric on it is Locked for the period, or the closing day has passed (the dashboard's days after the period ends, 5 unless set), or a person presses "Close period now". Both kinds are only for periods that are over.
3. **Replacing follows deleting.** The owner may replace any interim one; an Editor only their own draft that nobody was shown or wrote in. An Access Key is held to the Editor's rule whatever the person's role, because a program cannot delete a Snapshot either. Each replacement is in the Audit Log.
4. **When the Closing one appears,** an interim one that was shown stays listed below it. Any other is removed, except that an automatic or Workflow-made one also keeps a draft that someone wrote words in.
5. **The Send Snapshot step** has a time (when all is in, or a weekday and hour) and a rule for gaps (send anyway on working day N, or keep waiting and tell the owner). New steps send anyway on working day 5. Existing steps keep waiting. Turned on later, "send anyway" counts only for periods whose day is still to come; older ones are sent by hand.
6. **Nothing ends silently.** The Runs tab shows every period as waiting, sent complete, sent with gaps or not sent with its reason, and the owner is told when a period cannot be sent.
7. **What was missing** is kept as ids when the Snapshot is taken, and turned into words for each reader. Later values are listed as "arrived since" and change nothing.
8. **Slides** are drawn from the kept numbers for each viewer. No file is sent.

## Who sees what

- A missing value: people who may see that Metric now. Who was asked: people who may see that too.
- A Question: people who may read its Thread, so one limited to a Group stays within it.
- Guests see missing values of their Metrics only. View Links show no box. The API and assistant tools give missing values only, without people, Tasks or Questions.
- The step's state "with gaps" is told from entries the reader may see. How many people it went to is for the Workflow's owner, and so is that it was not sent because a draft was written in or the owner lost the dashboard; others see "Not sent". "Send now" is the owner's.
- Messages name the Workflow, period and dashboard, never values, Metrics or people.
