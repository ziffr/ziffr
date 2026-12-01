# 0077 Quick add: send any value, whenever it suits you

**Status:** in progress. **Tracking issue:** #1517. Every ticket is merged (2026-12-01); #1550 stays open until it was tried on a phone.

## Problem Statement

Ziffr is good at asking for a value and taking the answer. Someone who wants to send one on their own has a harder time. Telegram and Slack answer with a hint to reply to a message, email needs a reply address from an earlier Delivery, the web wants the person to open a page, and an assistant on the MCP Server needs the exact Metric, one value per call and a confirmation. The ways that do take a value nobody asked for can record it in the wrong period, treat a running total as finished, and offer no way to take it back.

## Solution

Two steps.

1. **Six fixes** to how any value is accepted: the Workspace's day, the intended period, running totals, undo, locks and late additions.
2. **Quick add:** a person sends `1233 kcal` on any way they have connected. Ziffr finds the Metric, settles the period, records the value and answers with what it recorded, the new total and **Undo**. Where it is unsure it asks. It never guesses.

One capture operation in the core does this for every way in. A Connector only says who wrote, proven as it is today, and carries the words and buttons.

## User Stories

1. As a Submitter, I want to send a value to the bot, Slack, Teams or an email address without waiting to be asked, so that I record it when I know it.
2. As a Submitter, I want to use my own words for a Metric ("kcal", "Kalorien"), so that I need not remember its exact name.
3. As a Submitter, I want to send several values in one message ("weight 81.2, steps 9000").
4. As a Submitter, I want to be asked with buttons when two Metrics fit, and to have my choice remembered.
5. As a Submitter, I want the answer to name the Metric, period, value and new total, so that I see a misreading at once.
6. As a Submitter, I want to undo what I just sent.
7. As a Submitter, I want words Ziffr cannot place to be kept for me, so that nothing I send is lost.
8. As someone who sends a value for a Metric that does not exist, and who may create one, I want to be offered it and say yes.
9. As someone who talks to an assistant, I want "my calories today are 1233" to be recorded in one turn.
10. As a Submitter far from the server, I want "today" to be my Workspace's day.
11. As a Metric Owner, I want a running total shown as "so far" and not approved, published or locked until it is final after its Due Date.
12. As an Owner or Admin, I want to switch off sending without being asked.
13. As anyone, I want nobody to be able to record a value in my name.
14. As a Submitter, I want no period locked before it has ended, so that I can still fix an early figure.
15. As a Metric Owner, I want a late value on a locked running total added to it, not put in its place.

## Part 1: the fixes

| Ticket | What | Needs |
|---|---|---|
| #1518 | A period is chosen by the Workspace's day | |
| #1519 | A value with no period asks which one is meant while the last one is missing | #1518 |
| #1520 | A running total becomes final after its Due Date, or sooner by Close the period once the period has ended | #1518, #1523 |
| #1521 | A sender can undo their latest value | |
| #1523 | No period locks before it has ended | #1518 |
| #1524 | A late value on a locked running total is added, not put in its place | |

The tickets hold the details and the decisions.

## Part 2: Quick add

### Capture

For each value in a message, in this order:

1. **Who.** The person, proven by the Connector. Only Metrics they submit to are considered, so an answer never names another.
2. **Which Metric.** The name or one of its other names, matched in any script and also when short ("ARR"). A choice remembered for these words counts. One match: go on. Several: ask. None: keep the message, and offer a new Metric, private to its creator, to who may create one.
3. **Which period.** The one named; else the rule of ticket #1519.
4. **Which value.** The one reader of values (spec 0022), in the Workspace's Number Style.
5. **Record** through `submitValue`, so the Submission Rule, Locks, Workflow, limits and logs apply unchanged.
6. **Answer** with the result and Undo.

Rules read the message. No model guesses what is meant. Words that cannot be split into Metric and value with certainty are asked about.

### Other names

A Metric Description gains a short list of other names, edited by its Metric Owner and Editors. Names a person taught by choosing belong to that person only. The glossary term is chosen in the ticket.

### Ways in, in order

1. **MCP Server:** several values in one call, a Value Note with a value, a Metric found by the person's words, and no separate confirmation for a clear value on an existing Metric, since it can be undone.
2. **Telegram,** then **Slack** and **Teams:** a message in the person's own chat that replies to nothing. Never from a group or channel.
3. **Email:** a secret address per person, which they can replace.
4. **Home screen:** one signed-in page, installable, with one field and the person's recent Metrics.

Replies to a Prompt or any other Delivery work as today.

### Kept messages

A message that records nothing for lack of a match waits for its sender, sealed with the Workspace Key, for 7 days. Only they see it. They finish or discard it.

## Security

- Sending without being asked gives no new right: a value needs the sender's own Token, as today.
- Email needs both the secret address and a sender the receiving provider vouched for; an unvouched one is held (GLOSSARY: Held Reply). A secret address alone records nothing.
- An answer never says anything about a Metric the sender may not see, and gives a total only to who may read it.
- Limits per person and per way, as for replies. Messages are untrusted input.
- Letting a person's own assistant send to a Metric whose API Source is off widens what a key can do. It is **not** part of this spec (decision 5); deciding for it needs a security review.

## Testing

Database tests of the capture operation (every outcome, each refusal, another person's Metric never named); pure tests of the matching with names in several languages; the Connectors against their fake services; MCP eval scenarios for a spontaneous value.

## Out of Scope

Allowed ranges and checks against typical history; new kinds of value (duration, yes or no, rating); "nothing to report"; photos, voice and receipts; health and device sync; phone shortcuts and watch apps; WhatsApp (spec 0075); a model that reads messages. The first two deserve specs of their own next.

## Decisions

Agreed on 30 November 2026. The decisions on Part 1 are in the tickets.

1. A value sent unasked follows the Metric's Submission Rule. Where it replaces a value, the answer shows the replaced one and offers Undo.
2. Quick add is on by default. A Workspace switch turns it off.
3. A kept message is kept for 7 days.
4. A new Metric may be created from a message, after "yes", private to its creator.
5. Whether a person's own assistant needs the API Source is decided after the first release. Until then the refusal offers to turn it on, as now.
6. The ways in are built in the order listed above.

## Further Notes

Teams (spec 0076) needs nothing extra now. It should hand incoming messages to the shared routing and keep no reading rules of its own, so that Quick add reaches it later.

Part 1 comes from reading the code on 30 November 2026; none of it was reproduced, so each ticket starts with a failing test.
