# Marketplace drafts

Pack files written for the Marketplace (spec 0072, Packs from the Marketplace) that are **not published and not part of any release**. Nothing here comes with the app: `scripts/generate-included-packs.mjs` and the Pack tests read only `packs/*.pack.json`, never this folder. Publish a file from **My Packs** (spec 0073, Upload a JSON file) once the owner has read its text and the privacy notice says what a health or money Pack holds; its id then takes the publisher's handle in place of `unpublished`.

| File | What it holds |
| --- | --- |
| [`daily-check-in.pack.json`](daily-check-in.pack.json) | Five daily numbers for one person (mood, energy, stress, sleep, exercise) and their five weekly averages (Derived Metrics over a longer period, 10 Metrics: the Free plan), an evening Workflow, a trend dashboard. |
| [`daily-check-in-extras.pack.json`](daily-check-in-extras.pack.json) | Optional, next to the Daily check-in: water, weight and something good that happened, with its own evening Workflow and dashboard. Both together need the Small plan. |
| [`project-budget-wedding.pack.json`](project-budget-wedding.pack.json) | Eight spending categories that add up as costs arrive, Total spent as a Derived Metric, guests confirmed, a dashboard. Rename the categories for a renovation, a trip or a move. |
| [`tokyo-paris-survey-themes.pack.json`](tokyo-paris-survey-themes.pack.json) | The Themes Tokyo, Paris and Survey, which Ziffr no longer ships as Standard Themes, with their exact colours, fonts and slide settings. Publish it under the `ziffr` publisher (its id is already `ziffr/…`). |
| [`spending-month-by-month.pack.json`](spending-month-by-month.pack.json) | Five monthly spending categories that add up as costs arrive, Spent this month as a Derived Metric, and four subscriptions Metrics (per month, how many, per year as a Derived Metric, saved by cancelling), a monthly Workflow and a dashboard. 10 Metrics: the Free plan. The subscriptions can be left out (6 Metrics). Never a bank login. |

Check a file with `pnpm --filter @ziffr/pack build`, then `node packages/pack/dist/cli.js check packs/marketplace-drafts/<file>`.

Draft page texts and the privacy-notice line for the first and third file, and the Spending kit in section 4 of TEXT-DRAFTS.md (the extras page text is still to write): [`TEXT-DRAFTS.md`](TEXT-DRAFTS.md) (drafts, the owner edits).
