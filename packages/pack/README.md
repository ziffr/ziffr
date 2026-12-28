# @ziffr/pack

Write and check a [Ziffr](https://github.com/ziffr/ziffr) Starter Kit: Metric Catalog entries, Dashboard and Deck Templates, View Designs, Analysis Recipes, Workflow Templates and Themes, as one file with no code. MIT licensed, Node 20 or later. Ziffr runs exactly these checks on every Starter Kit it is given, so a Starter Kit this kit accepts is one Ziffr accepts.

## Check a Starter Kit

The kit is not on npm, so run it in a copy of [Ziffr's code](https://github.com/ziffr/ziffr):

```sh skip="needs a copy of Ziffr's code and a Pack file of your own"
pnpm install
pnpm --filter @ziffr/pack build
node packages/pack/dist/cli.js check saas.pack.json
```

```text
saas.pack.json: SaaS metrics 1.2.0 is a valid Pack, 9 items. It holds Themes: an Owner installs it.
```

A file with problems names each one with its line, and the command ends with 1:

```text
saas.pack.json:10: license must be one of “CC-BY-4.0”, “MIT”, “Ziffr-Pack-1.0”.
saas.pack.json:64: contents.dashboards[0].template.slots[1].suggests names “customers”, which is not a Metric Catalog entry of this Pack.
```

- `--ziffr 0.12.0` also checks that the Starter Kit can be installed on that Ziffr (its `ziffr` field).
- A Starter Kit's `logo` (one PNG, JPEG or plain SVG, at most 128,000 bytes and 512 pixels a side) is checked with the same code Ziffr uses for a Theme's logo, and a problem names the line of `logo`. An SVG is parsed strictly, held to lists of elements and attributes, and written out again; that written-out form is the only one Ziffr stores or serves. `logoOk`, `logoProblem`, `cleanLogo` and `svgClean` are exported for programs.
- A Starter Kit may carry 1 to 5 **Starter Kit Tags** in `tags`, words people can find it by (2 to 24 letters, digits, spaces or hyphens, each once); it states a `ziffr` minimum of 0.22 or later. See [Tags](../../docs/guides/packs.md#tags).
- A version may say in `whatsNew` what changed in it: plain text of at most 500 characters. It states a `ziffr` minimum of 0.56 or later. See [What's new](../../docs/guides/packs.md#whats-new).
- A Starter Kit may say in `madeFor` which sizes of screen its publisher made it for and checked: `desktop`, `phone` or both. It states a `ziffr` minimum of 0.22 or later. `knownMadeFor` reads the field from a source you do not trust. See [Made for](../../docs/guides/packs.md#made-for).
- A Starter Kit may say whom it is for in `audience` (industries, segments, Business Functions, employee bands, revenue bands, countries, each from a fixed list that `@ziffr/pack` exports: `INDUSTRIES`, `SEGMENTS`, `BUSINESS_FUNCTIONS`, `EMPLOYEE_BANDS`, `REVENUE_BANDS`, `COUNTRIES`). Unknown keys, repeats, empty parts and an audience without a `ziffr` minimum are refused, and a problem names the part.
- A Starter Kit in the format `ziffr.pack/2` may name **Positions** and **Repeats** (who does what when it is set up), add a Repeat up in a **Total**, credit other Starter Kits in `basedOn`, say where each number **comes from** (`comesFrom`; `packOverview`, `comesFromGroups` and `includedAndNeeded` work out what a page shows) and carry a **Starter Kit Guide**: plain headings, paragraphs and lists with bold words, which `guideRuns` splits for drawing. `/1` files are read as ever, and a `/2` Workflow Template belongs in a `/2` or `/3` Starter Kit.
- A Starter Kit in the format `ziffr.pack/3` holds everything `/2` holds and may declare what its set-up shows and asks: `setUp` (the words of its preview), a `question` for each Position and Repeat, a `hint` for a Position, and `ask` on a Metric Catalog entry, a number written as that Metric's target. Short plain text only, held to the limits in `PACK_SET_UP_LIMITS`; see [What the set-up asks](../../docs/guides/packs.md#what-the-set-up-asks-ziffrpack3). An older `@ziffr/pack` refuses a `/3` file, saying which formats it reads.
- A Starter Kit in the format `ziffr.pack/7` holds everything `/6` holds, a Total may list the entries it adds up (`total.parts`), and the kit may bring `hierarchies` (names and settings only). It states a `ziffr` minimum of `>=0.52`.
- A Starter Kit in the format `ziffr.pack/8` may also name a price and trial (`price`, `price_description`, `trial_days`), list `partner_links`, and hold several `workspaces` with the `offers` between them. It states a `ziffr` minimum of `>=0.53`. Ziffr checks such a file but does not install one with several Workspaces yet.
- A Starter Kit in the format `ziffr.pack/4` holds everything `/3` holds and may list single widgets in `contents.widgets`, each a Widget Template (`ziffr.widget-template/1`: Slots, words and one widget with its size). It states a `ziffr` minimum of 0.22 or later; see [Widgets](../../docs/guides/packs.md#widgets-ziffrpack4). An older `@ziffr/pack` refuses a `/4` file, saying which formats it reads.
- Texts that read like instructions to an AI assistant are listed, without failing the check: Ziffr shows them to whoever installs the Starter Kit.

## Check a Kit Folder

A Starter Kit is a folder: `pack.json`, and beside it, if wanted, `demo.json`, `guide.md`, `README.md` and `flows/*.json` (n8n workflows). `check-kit` runs the Starter Kit's checks, holds `demo.json` to its schema, and refuses in every file secrets, real email addresses, phone numbers, bank accounts, IP and street addresses and web addresses; in flows also credentials, pinned data and remembered state. What it takes and refuses: [Starter Kits](../../docs/guides/packs.md#kit-folders).

```sh skip="needs a copy of Ziffr's code and a kit folder of your own"
node packages/pack/dist/cli.js check-kit kits/agency-kpis --ziffr 0.52.0
```

It ends with 1 when something is refused, so a repository's check can run it. A program calls `checkKit` with each file's path and text, or `readKitFolder` from `@ziffr/pack/kit-folder` first; `checkDemoFile` and `DEMO_FILE_SCHEMA` are exported too.

## Install a kit's flows

```bash
ZIFFR_URL=… ZIFFR_KIT_KEY=… N8N_URL=… N8N_API_KEY=… node packages/pack/dist/cli.js install-flows kits/agency-kpis
```

Puts the flows that were accepted in Ziffr into your n8n, switched off. A flow somebody changed or switched on is skipped and named. [How it works](../../docs/guides/packs.md#flows).

## Check a Marketplace's answers

A Marketplace holds what it sends to the [Marketplace contract](../../docs/reference/marketplace.md) with the same checks Ziffr relies on, from `@ziffr/pack/marketplace` (Node only): `checkMarketplaceAnswer`, `verifyPackStatement`, `checkWithdrawal`, `checkRevocation`, `checkHandOverStatus` and the schemas. What a page needs to hand a Starter Kit over for publishing, and a service to read it, is in `@ziffr/pack/marketplace-publish`, which also runs in a browser. On the command line, `check-answer` takes the kind (`packs`, `version`, `updates`, `updates-request`, `status`, `status-request`), the answer's file and, to verify signatures, `--key` and `--reserve-key`.

## In a program

```js skip="a fragment: text is the Pack's file"
import { checkPack } from "@ziffr/pack";

const res = checkPack(text);
if (!res.ok) for (const p of res.problems) console.log(p.line, p.path, p.message);
```

Each format has its own check and JSON Schema as well: `checkMetricFile`, `checkDashboardTemplateFile`, `checkWidgetTemplateFile`, `checkDeckTemplateFile`, `checkWorkflowTemplateFile`, `checkThemeFile`, `checkViewDesign`, `checkAnalysisRecipe`, and `PACK_SCHEMA`, `PACK_2_SCHEMA`, `PACK_3_SCHEMA`, `PACK_4_SCHEMA`, `PACK_5_SCHEMA`, `PACK_6_SCHEMA`, `PACK_7_SCHEMA`, `PACK_8_SCHEMA`, `WIDGET_TEMPLATE_SCHEMA`, `METRIC_FILE_SCHEMA` and the others.

`parseSetupFile` from `@ziffr/pack/setup-file` (with `SETUP_SCHEMA`) reads a Set-up File, `ziffr.setup/1`: a whole Workspace set-up in one file, of which a Starter Kit is one part.

`checkDeckDescription` (with `DECK_DESCRIPTION_SCHEMA`) checks a deck description, `ziffr.deck/1`: what a deck that Ziffr makes stores of itself. It takes a value already read from JSON, not a file's text, and answers with a copy of it; use that copy.

## Writing one

The format, its rules and the licenses a Starter Kit may carry are in [Writing a Starter Kit](https://github.com/ziffr/ziffr/blob/main/docs/guides/packs.md). The quickest start is **Export as Starter Kit** in Ziffr: pick things of your Workspace and get a Starter Kit of them, with none of your values.
