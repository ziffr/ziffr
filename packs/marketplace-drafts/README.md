# Marketplace drafts

Pack files written for the Marketplace (spec 0072, Packs from the Marketplace) that are **not published and not part of any release**. Nothing here comes with the app: `scripts/generate-included-packs.mjs` and the Pack tests read only `packs/*.pack.json`, never this folder. Publish a file from **My Packs** (spec 0073, Upload a JSON file) once the owner has read its text and the privacy notice says what a health or money Pack holds; its id then takes the publisher's handle in place of `unpublished`.

| File | What it holds |
| --- | --- |
| [`daily-check-in.pack.json`](daily-check-in.pack.json) | Eight daily numbers for one person (mood, energy, stress, sleep, exercise, water, weight, something good), an evening Workflow, a trend dashboard. |
| [`project-budget-wedding.pack.json`](project-budget-wedding.pack.json) | Eight spending categories that add up as costs arrive, Total spent as a Derived Metric, guests confirmed, a dashboard. Rename the categories for a renovation, a trip or a move. |
| [`home-energy.pack.json`](home-energy.pack.json) | The Home energy starter kit: ten numbers about a home's solar, grid, battery and car, sent once a day by Home Assistant (see the [guide](../../docs/guides/home-assistant.md)), three of them calculated. |

Check a file with `pnpm --filter @ziffr/pack build`, then `node packages/pack/dist/cli.js check packs/marketplace-drafts/<file>`.

Draft page texts and the privacy-notice line for both files: [`TEXT-DRAFTS.md`](TEXT-DRAFTS.md) (drafts, the owner edits).
