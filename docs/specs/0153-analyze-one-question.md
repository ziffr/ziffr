# 0153: Analyze asks one question at a time

Status: accepted (owner, 2027-01-01).

## Why

Analyze had two layouts, a canvas with a drawer of all questions and a sentence bar. Both showed everything at once. People who are not statisticians need one thing on screen.

## Flow

1. **Which number are you curious about?** A search and a few recently used numbers. Heads-ups and Offered Metrics stay reachable under them.
2. The picked numbers as chips, **+ Add another number** (up to the most any question takes) and question buttons in plain words. Only questions that fit the selection and that the plan includes are listed; there are no locked rows on this page. Less common ones, the Workspace's Analysis Recipes and, for Owners and Admins, writing one sit behind **More questions**.
3. Inputs a question requires are asked on one small screen, with a default where one exists. Optional inputs sit on the answer.
4. The answer: Takeaway headline, strength where the result has one (otherwise what history it is from), the chart, **Keep on a Dashboard**, **Show the numbers** in a side panel, and a menu with Full screen, Open the Metric and, for people with Developer tools on, Download as Analysis Recipe.

## Earlier answers

Per person and Workspace: question, Metric ids, inputs. Never a result. Opening one runs the same checks again; one naming a Metric the person no longer sees is not listed. Nothing is kept or listed for an Actor made from a key. Removed when the person leaves the Workspace or erases their account. The demo keeps them in the page only.

## Gone

Both former layouts and the Installation Setting `ZIFFR_ANALYZE_LAYOUT`. `/analyze` moves from Desktop-first to Phone-OK.

## Unchanged

The Methods, plan limits, what each person may see, and the links `?metric=`, `?add=`, `?headsup=`, `?panel=`.
