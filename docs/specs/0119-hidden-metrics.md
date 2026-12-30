# 0119: Hide a Metric from lists, keep it for calculations

**Status:** done (tickets 1 to 4 built, 2026-12-16; the Starter Kit part, ticket #3220, built 2026-12-30: file format `ziffr.metric/6`, see decision 7). The owner's answers to the five questions are recorded at the end.

## Why

Some Metrics exist only so that another Metric can be calculated from them: a cost line, a headcount, a rate. Today such a Metric looks like any other. It fills the Metrics list, the search, the pickers for widgets, decks and analyses, and the answers of the MCP server, so people who only want the finished numbers have to step around it. We checked the code (2026-12-16): a Metric is either in use or Archived. An Archived Metric takes no values and cannot be a formula input, and there is no other switch.

## The idea

A Metric with the switch **Hide from lists** on is a **hidden Metric**. It is still a Metric, with no new noun: it keeps taking values, keeps its Workflow and its history, and can be an input of a Derived Metric. It is left out of every place where people choose something to look at. The Metric Owner and the Workspace Owners set the switch.

Words: the glossary says _Avoid_ "hidden metric" for an Archived Metric. That stays true (an Archived Metric is set aside and takes no values), but "hidden" now has one meaning of its own, so the glossary entry **Hidden Metric** is written in ticket 1 and the _Avoid_ line of Archived Metric points to it.

## The rule

1. One switch per Metric, off by default, stored on the Metric (`hidden_from_lists`, add-only migration). It works the same for an atomic and a Derived Metric.
2. **Who may set it:** the Metric Owner and the Workspace Owners. Everyone else sees only the effect.
3. **Where a hidden Metric still is:** its own page for people who already may open it; the list of the Metric Owner and of a Workspace Owner, under a block "Hidden"; the formula picker (`formulaChoices`) for people who may share it; Workflow, Prompts and Submitters exactly as before, so its values update as normal; Retention, Audit Log, Workspace Export and Starter Kit (they carry the switch); the Workspace Limit (it still counts).
4. **Where it is left out** (for everyone, except the places above): the main Metrics list, the sidebar Search (⌘K) and `find`, the pickers for widgets, decks, analyses and Alerts, `list_metrics` and the API list (unless asked with `include_hidden`), automatic Heads-ups and Takeaways (they would name it), and the Offer picker.
5. **It is a display setting, not a permission.** It never lets anyone see more or less than Shares and Groups allow (AGENTS.md rule 3). Switching it on is refused, in words naming what is in the way, while the Metric is shared, drawn on a dashboard or deck, or offered, so that "hidden" is true. Switching it off is always allowed.
6. **The result is not hidden.** A Derived Metric over hidden Metrics is listed and shared by its own rules. Its viewers see the result and, as today, not the inputs' names.
7. A hidden Metric may not be offered (rule 5 refuses it). The Derived Metric over it may be offered; only its values leave (code: `carriesInOffer`).

## Surfaces

| Surface | What changes |
|---|---|
| Core | `setMetricHidden(actor, metricId, on)`, Actor first, Metric Owner and Workspace Owners only, refusal naming what is in the way. One shared filter `listable(metrics)` that every list above calls, so no surface forgets it. |
| Metrics list | Hidden Metrics leave the main list; a collapsed block "Hidden (n)" for those who may set the switch. |
| Metric page | A switch in the settings: "Hide from lists. It stays out of lists and pickers and can still be used in calculated Metrics." |
| New Metric form | The same switch under "Calculated from other Metrics", so a hidden input can be made as one. |
| API, MCP | `hidden` as a read-only field on a Metric, never written by a program (decision 6); the lists leave hidden Metrics out and say how many were left out. |
| Phone | Follows `docs/guides/phone-screens.md`. |

## Tests to write

- `*.db.test.ts`: only the Metric Owner and a Workspace Owner may set it (another Member, an Admin who does not own it, a Guest and a Stand-in are refused); refused while shared, on a widget or deck, or offered, naming each; a Derived Metric over a hidden Metric keeps its values; the hidden Metric is absent from list, search, `find`, pickers, Heads-ups and the API list, and present in the formula picker for people who may share it; a Submitter is still asked and the value updates as normal; the switch survives export and import.
- A static test that every list function calls `listable`.

## Order of tickets (to be opened)

1. Migration, core function, glossary entry, the shared filter.
2. Metric page switch, Metrics list block, New Metric form.
3. Pickers, Search, `find`, Heads-ups, Offer picker.
4. API, MCP, export, Starter Kit, user guide chapter, release note.

## Owner decisions, 2026-12-16

1. **Who may set it:** the Metric Owner and the Workspace Owners.
2. **Name:** no new noun. It is a Metric with the switch on; the state is called hidden.
3. **Shared, drawn or offered already:** switching on is refused, in words naming what is in the way.
4. **The Metric Owner still sees it** in the list, under "Hidden".
5. **Submitters:** a person asked for a hidden Metric's value is asked as for any Metric, and it updates as normal.
6. **Programs read, never set:** the API and MCP show `hidden` on a Metric and list hidden ones with `include_hidden`, but there is no `hidden` field on create or update, and `setMetricHidden` refuses a key. This replaces the earlier plan of a write field. `include_hidden` returns only what the key's person may see anyway: hidden is a display setting, never a permission.
7. **Starter Kit:** carrying the switch in a Starter Kit needs a new column on the Kit's Metrics, a change to the install functions and a new Metric file format, so it is a ticket of its own. The Workspace Export carries it. Built as that ticket: a hidden entry is on no Dashboard, Widget or Deck Template, is shared with nobody and is not offered, which keeps rule 5 true from the start.
