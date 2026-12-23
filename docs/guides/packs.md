# Writing a Starter Kit

A **Starter Kit** is one file of things to add to a Workspace: Metric Catalog entries, Dashboard and Deck Templates, View Designs, Analysis Recipes, Workflow Templates and Themes. It holds no code. Each thing in it is a document in a format Ziffr already checks, and Ziffr checks it exactly as it would on its own. The Starter Kit only wraps them, with a manifest that names the Starter Kit, its version, its author and its license.

For the logo, sizes and the checks in one place, see [For Starter Kit creators](pack-creators.md). The quickest start is **Export as Starter Kit** in Ziffr (below). To give a file you downloaded an approver or a list, start with [Add a role to a Starter Kit file](add-a-role.md). To start from slides you have, [turn a PowerPoint into a Starter Kit](powerpoint-to-pack.md).

Ziffr checks every file you upload. You can also check a Starter Kit on your own computer with the same checks, from [`@ziffr/pack`](../../packages/pack/README.md) (MIT). The kit is not on npm, so run it in a copy of [Ziffr's code](https://github.com/ziffr/ziffr):

```sh skip="needs a copy of Ziffr's code and a Pack file of your own"
pnpm install
pnpm --filter @ziffr/pack build
node packages/pack/dist/cli.js check saas.pack.json
```

```text
saas.pack.json: SaaS metrics 1.2.0 is a valid Pack, 9 items. It holds Themes: an Owner installs it.
```

A file with problems names each with its line and ends with 1, so it fits a build step. `--ziffr 0.12.0` also checks that the Starter Kit can be installed on that Ziffr. In a program, `import { checkPack } from "@ziffr/pack"` gives the same result as an object.

The exact formats are JSON Schemas in `docs/reference/`, generated from the definitions the checks run:

| What | Format | Schema |
| --- | --- | --- |
| The Starter Kit and its manifest | `ziffr.pack/1`, `/2`, `/3` or `/4` | [`pack.schema.json`](../reference/pack.schema.json), [`pack-2.schema.json`](../reference/pack-2.schema.json), [`pack-3.schema.json`](../reference/pack-3.schema.json) and [`pack-4.schema.json`](../reference/pack-4.schema.json), see [Who does what](#who-does-what-ziffrpack2), [What the set-up asks](#what-the-set-up-asks-ziffrpack3) and [Widgets](#widgets-ziffrpack4) |
| A Metric Catalog entry | `ziffr.metric/1`, `ziffr.metric/2` or `ziffr.metric/3` | [`metric.schema.json`](../reference/metric.schema.json), [`metric-2.schema.json`](../reference/metric-2.schema.json) and [`metric-3.schema.json`](../reference/metric-3.schema.json), see [How a Metric is calculated](#how-a-metric-is-calculated) |
| A Dashboard Template | `ziffr.dashboard-template/1` | [`dashboard-template.schema.json`](../reference/dashboard-template.schema.json) |
| A Widget Template | `ziffr.widget-template/1` | [`widget-template.schema.json`](../reference/widget-template.schema.json), see [Widgets](#widgets-ziffrpack4) |
| A Deck Template | `ziffr.deck-template/1`, `/2`, `/3` or `/4` | [`deck-template.schema.json`](../reference/deck-template.schema.json), [`deck-template-2.schema.json`](../reference/deck-template-2.schema.json), [`deck-template-3.schema.json`](../reference/deck-template-3.schema.json) and [`deck-template-4.schema.json`](../reference/deck-template-4.schema.json), see [Slides that look designed](#slides-that-look-designed), [Live values in text and boxes](#live-values-in-text-and-boxes) and [Decks Ziffr makes](#decks-ziffr-makes-ziffrdeck-template4) |
| A Workflow Template | `ziffr.workflow-template/1` or `ziffr.workflow-template/2` | [`workflow-template.schema.json`](../reference/workflow-template.schema.json) and [`workflow-template-2.schema.json`](../reference/workflow-template-2.schema.json), see [Who does what](#who-does-what-ziffrpack2) |
| A View Design | `ziffr.view/1` | [`view-design.schema.json`](../reference/view-design.schema.json), see [Writing a View Design](view-designs.md) |
| An Analysis Recipe | `ziffr.analysis/1` or `ziffr.analysis/2` | [`analysis-recipe.schema.json`](../reference/analysis-recipe.schema.json) and [`analysis-recipe-2.schema.json`](../reference/analysis-recipe-2.schema.json), see [Analysis Recipes](analysis-recipes.md) |
| A Theme | `ziffr.theme/1`, `ziffr.theme/2` or `ziffr.theme/3` | [`theme.schema.json`](../reference/theme.schema.json), [`theme-2.schema.json`](../reference/theme-2.schema.json) and [`theme-3.schema.json`](../reference/theme-3.schema.json) |

## The file

Ziffr's own starting Starter Kits, in [`packs/`](../../packs/README.md), are complete examples of every kind of item.


```json
{
  "format": "ziffr.pack/1",
  "id": "ziffr/saas-metrics",
  "name": "SaaS metrics",
  "version": "1.2.0",
  "summary": "MRR, customers and revenue per account, with a monthly dashboard.",
  "author": { "name": "Ziffr" },
  "license": "CC-BY-4.0",
  "ziffr": ">=0.12",
  "listing": { "homepage": "https://example.com/saas-pack" },
  "contents": {
    "metrics": [
      { "key": "mrr", "metric": { "format": "ziffr.metric/1", "name": "MRR", "period": "month", "aggregation": "last", "polarity": "higher", "unit": "€", "valueFormat": "currency" } },
      { "key": "customers", "metric": { "format": "ziffr.metric/1", "name": "Customers", "period": "month", "aggregation": "last", "polarity": "higher" } },
      { "key": "arpa", "metric": { "format": "ziffr.metric/1", "name": "Revenue per account", "period": "month", "aggregation": "last", "polarity": "higher", "formula": "{mrr} / {customers}" } }
    ],
    "dashboards": [
      {
        "key": "saas-overview",
        "template": {
          "format": "ziffr.dashboard-template/1",
          "name": "Monthly overview",
          "slots": [{ "label": "MRR", "suggests": "mrr" }, { "label": "Customers", "suggests": "customers" }],
          "widgets": [
            { "view": "number", "slots": [0], "x": 0, "y": 0, "w": 6, "h": 4, "title": "{metric} this month" },
            { "view": "line", "slots": [1], "x": 6, "y": 0, "w": 6, "h": 6, "settings": { "window": 12, "showTarget": true } }
          ]
        }
      }
    ]
  }
}
```

- **`id`** is your Marketplace handle and a slug. It stays the same for every version.
- **`version`** is three numbers: major, minor and patch. Each new version is higher than the last.
- **`license`** is `CC-BY-4.0` or `MIT` for a free Starter Kit, `Ziffr-Pack-1.0` for a paid one. Nothing else is accepted.
- **`ziffr`** is the oldest Ziffr that can install the Starter Kit. An older Ziffr says "needs Ziffr 0.12 or later" and installs nothing. A build that is not a release (the development app, the image of `main`, one you built yourself) takes any minimum of its major version, since it is newer than the releases.
- **`listing`** holds the only web addresses a Starter Kit may have, `https` only: a homepage and a support page.
- **Every item** has a `key`, unique in the Starter Kit and kept across versions. Updating and uninstalling match items by it.

## Items name each other by key

An item may name another item of the same Starter Kit, and nothing outside it:

- a Metric Catalog entry may carry up to 5 `tags`: free words a Metric made from the entry gets (`"tags": ["finance", "monthly review"]`). A Tag is 1 to 32 characters of plain text (no comma, markup, web address or control character), a word is one Tag whatever its capitals (`Finance` and `finance` twice is an error), and a leading `#` and extra spaces are dropped. They are the same rules as a Tag typed in Ziffr, checked by the Starter Kit checks with the same code, and a Tag that reads as an order to an assistant is listed for the person installing to read, like any text of a Starter Kit. Tags are not the `industries` and `segments` keys, which only suggest the entry to Workspaces of a kind. A Starter Kit that uses `tags` should say so in its `ziffr` minimum version: an older Ziffr refuses a field it does not know. Installing a Starter Kit still makes no Tag; **Set up from this Starter Kit** or the Metric Catalog makes the Metric, matching the Workspace's Tags by name and making the others, within the Tag limits;
- a Dashboard Template's Slot may suggest one of the Starter Kit's Metric Catalog entries: `"suggests": "mrr"`;
- a widget drawn by a View Design names one of the Starter Kit's View Designs: `"view": "design"`, `"settings": { "design": "trend" }`. Outside a Starter Kit, the design is written out in full instead;
- a Deck Template names one of the Starter Kit's Themes, which a deck made from it starts with: `"theme": "board"`. Its Slots and widgets name entries and designs as a Dashboard Template's do;
- a Derived Metric's formula names the Starter Kit's other entries in braces: `"{mrr} / {customers}"`, and may read another entry's target with `"target({mrr}) - {mrr}"` ([what it gives](../user-guide/10-metrics.md#reading-a-target); a Starter Kit carries no Target Series, so whoever sets it up gives that Metric its target). An older Ziffr refuses a Starter Kit with `target()` naming the character it cannot read. Its inputs follow the same rules as in a Workspace: no Derived Metric among them, all of the Derived Metric's own period, none set to Aggregation none.

## Words a Metric answers to

An entry in the format `ziffr.metric/2` may carry `otherNames`: up to 10 short words, each of at most 60 characters, in any language, that the Metric answers to. Quick add and assistants find the Metric by them, so “Flowers and decoration” can also answer to “flowers” or “florist”. They are plain text, without markup or web addresses, none twice and none the entry's own name, and they are held to the same checks as every other text of a Starter Kit.

```json
{ "key": "flowers", "metric": { "format": "ziffr.metric/2", "name": "Flowers and decoration", "period": "month", "aggregation": "sum", "polarity": "lower", "otherNames": ["flowers", "florist", "deco"] } }
```

You write them for everyone who installs the Starter Kit; a Starter Kit made from a Workspace never carries the Workspace's own Other Names. A Metric made from the entry gets them as its Other Names, which its owner may then change. A word that another Metric of the Workspace already answers to is left out and the page says so, so a Starter Kit never changes which Metric Quick add finds. Set the Starter Kit's `ziffr` minimum to the release you tested it with: an older Ziffr refuses the field.

## How a Metric is calculated

An entry in the format `ziffr.metric/2` may carry a `calculationNote`: exactly what counts and what does not, where the figure comes from and which adjustments are made. The `description` says what the number is and why it matters; the note says how it is counted. It is plain text of up to 1,000 characters, without markup or web addresses, held to the same checks as every other text of a Starter Kit.

```json
{ "key": "mrr", "metric": { "format": "ziffr.metric/2", "name": "MRR", "period": "month", "aggregation": "last", "polarity": "higher", "calculationNote": "Active subscriptions at month end, after discounts. One-off fees are left out." } }
```

An entry in the format `ziffr.metric/3` may also carry an allowed range as a suggestion: `allowedMin` and `allowedMax`, the lowest and highest value the Metric can hold, such as 0 to 100 for a share. They are numbers of the same size as a Target Range, the lowest not above the highest, and the Target Range must lie inside them. A Derived Metric and a Total carry none. For now Ziffr checks the fields in a file and does not install them. Entries in `ziffr.metric/1` and `/2` have no allowed range.

Write `ziffr.metric/1` for an entry without a note. A Ziffr from before the note refuses a Starter Kit with a `ziffr.metric/2` entry and names the formats it reads, so set the Starter Kit's `ziffr` minimum to the release you tested it with. A Metric made from the entry gets the note, which its owner may then change. A slide shows it with the `definitions` Slide Element, or with the `{calculation note}` Placeholder in a widget's words or a Slide Element. A slide's `text` and `box` shapes hold that Placeholder only in `ziffr.deck-template/3` ([Live values in text and boxes](#live-values-in-text-and-boxes)); like their other values it is filled each time the slide is shown.

A widget of a Dashboard or Deck Template shows the Attainment of its Metric's target before its Comparisons. `"compareTarget": false` in its `settings` hides that; `"compare": []` asks for no period Comparisons. An older Ziffr refuses `compareTarget` as unknown, so give a Starter Kit that uses it a `ziffr` minimum that has it.

## Slides that look designed

A Deck Template in the format `ziffr.deck-template/2` may put **Slide Elements** on its slides: parts that draw themselves in the deck's Theme and fill their words from the data each time they are shown. A shape of the kind `element` names where it stands, the Slots it reads, in order, and what it draws:

```json skip="two shapes of a slide, not a whole file"
[
  { "shape": "element", "x": 64, "y": 85, "w": 980, "h": 40, "slots": [7],
    "element": { "kind": "words", "text": ["The commit covers {latest} of quota with {weeks left} left"], "font": "heading", "size": 33 } },
  { "shape": "element", "x": 356, "y": 147, "w": 276, "h": 112, "slots": [1, 0],
    "element": { "kind": "figure", "note": "{gap 2 1}", "signal": true } }
]
```

| `kind` | Slots | What it draws |
| --- | --- | --- |
| `words` | any | Paragraphs in a Theme colour (`tone`) and font (`heading` or `body`), with size, weight, spacing, capitals, alignment and an optional `lead`. `foot` makes it the slide's footer line; `empty` stands instead of the words while a Placeholder has no value. |
| `box` | none | A rectangle with a `fill` and an `edge` colour. |
| `figure` | the value first | A label, the first Metric's latest value and a `note`; `signal` colours the note by good or bad, `strong` draws it on the cover colour. |
| `columns` | the columns, then the filled part (`part`), then the line (`reference`) | Columns by period: the weeks of the quarter so far, or the last `periods`. |
| `gap-table` | the Metric, then what it is compared with | Their latest Breakdowns row by row with the difference, with an optional `headline` above and a closing line (`lead`, `note`) under it that move with the table. |
| `metric-table` | 1 to 12 | A row per Metric with the change, a trend of `periods` and whether it is on target. |
| `list` | none | A `title` and up to 8 numbered `items`. |
| `logo` | none | The Theme's logo, or a dashed box with `text`. |
| `art` | none | A fixed ornament (`rings-trend`). |

Colours are always roles of the Theme (`ink`, `muted`, `rule`, `surface`, `canvas`, `band`, `accent`, `soft`, `cover`, `cover-text`, `cover-accent`, `good`, `bad`, `data`), never values. Words hold plain text and these Placeholders: `{metric}`, `{latest}`, `{period}`, `{target}`, `{change yoy}`, `{change}`, `{difference 1 2}`, `{left 1 2}`, `{gap 1 2}`, `{quarter}`, `{quarter week}`, `{quarter weeks}`, `{weeks left}`, `{scale}` and `{slide}`; a number names the element's Slot, counted from 1. A slide may say `"cover": true`: no logo, footer or number of the Theme, and not counted in page numbers. Ziffr no longer draws these slides: a Deck Template of this shape is still accepted, and Ziffr makes its own slides about the Metrics of its Slots. Write new Starter Kits in the shape `ziffr.deck-template/4`.

A file without elements and covers stays `ziffr.deck-template/1`. An older Ziffr refuses a `/2` file naming the formats it reads, so give a Starter Kit that uses it a `ziffr` minimum that has it.

### Live values in text and boxes

The words of a `text` or `box` shape keep their Placeholders and are filled each time a slide is shown, for the person looking. Without more, they count the slide's own Metrics: `{metric}` is the first Metric of the slide's first widget, `{metric 2}` the next new one.

In the format `ziffr.deck-template/3` a `text` or `box` shape may name the Slots its words count, at most 9, and may then use every Placeholder of a Slide Element:

```json
{ "shape": "text", "x": 64, "y": 600, "w": 900, "slots": [2, 0], "text": ["{metric}: {latest}, {difference 1 2} to {metric 2}"] }
```

### A gap table of a Total

In the same format a `gap-table` element may read one [Total](#totals) instead of two Metrics. It says `"total": true`, names one Slot, which should suggest a Total entry, and draws a row for each Metric the Total adds up: that Metric's target for the period, its value and the gap, as far as the reader may see them. The column of targets is headed `Target`, or the element's `targetLabel`, such as `"Quota"`.

```json
{ "shape": "element", "x": 64, "y": 85, "w": 1152, "h": 540, "slots": [0], "element": { "kind": "gap-table", "total": true, "rowLabel": "Salesperson" } }
```

Ziffr writes `/3` only when a shape names Slots or a gap table reads a Total; other files stay `/1` or `/2`. An older Ziffr refuses a `/3` file naming the formats it reads, so give a Starter Kit that uses it a `ziffr` minimum that has it. Write no figures into a template's words: they would read the same for everyone who uses it.

## Filling the Metrics from other systems

A Starter Kit may say which of Ziffr's ready n8n templates ([Automation Templates for Feeds](../automations/README.md)) fill which of its Metric Catalog entries, so that the person who sets the Pack up can fill them without anyone retyping the numbers:

```json
"feeds": [{ "template": "google-sheets", "fills": ["headcount", "attrition"] }]
```

- `template` is the id of a template Ziffr ships (today `google-sheets`, `excel`, `notion`, `stripe`, `shopify`, `hubspot`, `bigquery`, `snowflake`, `airtable`, and for a weekly sales forecast `hubspot-forecast`, `salesforce-forecast`, `pipedrive-forecast`, `attio-forecast`, `zoho-forecast` and `google-forms`; the ids are in `docs/automations/feed-templates.json`). A Starter Kit that names an id states a `ziffr` minimum that has it. Nothing else is accepted: a Starter Kit names a template, it never carries or links to a flow of its own.
- `fills` are keys of the Starter Kit's own Metric Catalog entries that take values. A Derived Metric cannot be filled, and an entry or a template is named once.
- Installing makes nothing of it. After setting up with **Choose parts yourself**, the page offers **Fill from n8n** for the Metrics made from those entries, with the template already chosen.
- A Starter Kit that uses `feeds` should say so in its `ziffr` minimum version: an older Ziffr refuses a field it does not know. The check command checks it with the same code as the server.

## Tags

A Starter Kit may carry **Pack Tags**, words people can find it by, with an optional `tags` beside `ziffr` and `logo`, in every format:

```json
"ziffr": ">=0.22",
"tags": ["SaaS", "Board meeting"]
```

Give 1 to 5, each 2 to 24 characters: letters of any language, digits, spaces and hyphens, with a letter or digit first and last and no two spaces in a row. None may repeat another, whatever its capitals. An older Ziffr refuses the field as unknown, so a Starter Kit with tags states a `ziffr` minimum of 0.22 or later. Starter Kit Tags are not the Tags a Workspace puts on its Metrics.

## Made for

A Starter Kit may say which sizes of screen it was made for, with an optional `madeFor`, in every format:

```json
"ziffr": ">=0.22",
"madeFor": ["desktop", "phone"]
```

Give `"desktop"`, `"phone"` or both, each once. It is your statement as the publisher: say only what you looked at. Before installing, Ziffr shows it as "Checked by the publisher on desktop and phone"; neither Ziffr nor the Marketplace tests it. An older Ziffr refuses the field as unknown, so a Starter Kit that uses it states a `ziffr` minimum of 0.22 or later. Publishing from Ziffr asks for it on the **Preview** step.

## Whom it is for

A Starter Kit may say whom it is for with an optional `audience`, beside `ziffr` and `logo`. Ziffr uses it to suggest the Starter Kits that fit a Workspace first, in First Steps; it never hides a Starter Kit from anyone, and a Starter Kit without one is simply not suggested for a reason. Every part is optional and lists distinct keys from Ziffr's fixed lists, which `@ziffr/pack` exports so your tools check against the same ones:

```json skip="a fragment of a Pack's manifest"
"audience": {
  "industries": ["saas"],
  "segments": ["b2b"],
  "functions": ["management", "finance"],
  "employeeBands": ["11-50", "51-200"],
  "revenueBands": ["1m-10m"],
  "countries": ["DE", "AT", "CH"]
}
```

| Part | Keys | At most |
| --- | --- | --- |
| `industries` | `saas`, `ecommerce`, `retail`, `wholesale`, `manufacturing`, `construction`, `real_estate`, `professional_services`, `agency`, `financial_services`, `healthcare`, `education`, `hospitality`, `logistics`, `energy`, `media`, `agriculture`, `other` | 18 |
| `segments` | `b2b`, `b2c`, `b2b2c`, `public_sector`, `non_profit` | 5 |
| `functions` | the Business Functions: `sales`, `marketing`, `finance`, `operations`, `customer_support`, `people`, `product_engineering`, `management`, `other` | 9 |
| `employeeBands` | `1-10`, `11-50`, `51-200`, `201-500`, `501-1000`, `1000+` | 6 |
| `revenueBands` | `<1m`, `1m-10m`, `10m-50m`, `50m-250m`, `250m-1b`, `1b+` | 6 |
| `countries` | ISO 3166-1 alpha-2 codes such as `DE` | 50 |

A key that is not on its list, a key listed twice, an empty part, an empty `audience` and a part Ziffr does not know are refused with the part named. An older Ziffr refuses the whole field as unknown, so a Starter Kit that uses it states a `ziffr` minimum (Ziffr 0.16 or later), and the check refuses an `audience` without one. Be sparing: name the industries and functions the Starter Kit is really made for, and leave a part out when the Starter Kit suits everyone. The more a Starter Kit names, the more often it is suggested where it does not fit.

How a Workspace's answers rank the Starter Kits: an industry that matches adds 4 points, a function 3, a segment 2, and an employee band, a revenue band or a country 1 each. A part you did not list, or that the Workspace did not answer, adds nothing, and a Starter Kit is never ranked lower for being specific. The order is the same every time for the same answers.

## Widgets (`ziffr.pack/4`)

A Starter Kit in the format `ziffr.pack/4` holds everything a `/3` file holds, and may also list single widgets in `contents.widgets`. Each is a **Widget Template** (`ziffr.widget-template/1`): a name, an optional description, its **Slots** and one `widget`, written as a widget of a Dashboard Template with a size (`w` of 1 to 12, `h` of 2 to 24) and no place on the grid. A Slot may suggest one of the Starter Kit's Metric Catalog entries, and a widget may be drawn with one of its View Designs, named by its key. A `/4` Starter Kit states a `ziffr` minimum of 0.22 or later.

```json
"widgets": [
  {
    "key": "revenue-trend",
    "template": {
      "format": "ziffr.widget-template/1",
      "name": "Revenue trend",
      "slots": [{ "label": "Revenue", "suggests": "mrr" }],
      "widget": { "view": "line", "slots": [0], "w": 6, "h": 4 }
    }
  }
]
```

After installing, the widget is listed under the Starter Kit's name wherever a widget is added. It is updated and uninstalled like a Dashboard Template. Ziffr's export does not write widgets into a Starter Kit yet: add them to the file yourself.

## Who does what (`ziffr.pack/2`)

A Starter Kit in the format `ziffr.pack/2` may also say who does what, as **Positions** such as "Sales lead" that people fill when it is set up, which parts are made once for each salesperson, site or company, its **Repeats**, which Metrics add those up, its [Totals](#totals), and [where each number comes from](#where-each-number-comes-from). It names no person. It may credit the Starter Kits it builds on and carry a [Starter Kit Guide](#the-starter-kit-guide). [Add a role to a Starter Kit file](add-a-role.md) walks through a first Position and Repeat.

Ziffr checks all of it and installs such a Starter Kit. The Starter Kits page shows its Positions, Repeats and proposed Shares before and after installing. Setting it up asks who fills each Position, shows who will then see what and which messages go out, and writes the people into the ordinary places; a proposed Share is made only when ticked, and one that would show someone more starts unticked. Nobody is asked for a number the Starter Kit says another system sends or one set as a target, also not whoever holds a Position that submits it, unless the person setting up chooses to be asked themselves; for such a holder Set up proposes a ticked Viewer Share, so they still see the number. For each Repeat it takes the lines a person types or pastes (at most 50, and at most 200 Metrics in one Set up), names each line's Metrics "<entry>, <line>", makes a Workflow and a dashboard of the Repeat once per line, and fills a Slot for several Metrics of a dashboard outside the Repeat with every line's. Each Total is made over the Metrics of every line, closed. **Add a …** on the installed Starter Kit makes one more line, and offers to add its Metrics to the shared Workflow and to the widgets that show the lines (a widget's offer starts unticked where it would show someone more). It also offers to count the new Metrics in the Totals that add them up. A Workflow Template stored by the Workspace holds neither Positions nor Tell steps: Set up reads them from the install. **Export as Starter Kit** does not write Repeats or Totals yet.

Keep a file in `ziffr.pack/1` unless it uses something below (or [what the set-up asks](#what-the-set-up-asks-ziffrpack3), which needs `/3`): an older Ziffr refuses a `/2` file, saying which formats it reads. A whole example:

```json
{
  "format": "ziffr.pack/2",
  "id": "ziffr/site-safety",
  "name": "Site safety",
  "version": "1.0.0",
  "summary": "Incidents per site, reported every week.",
  "author": { "name": "Ziffr" },
  "license": "CC-BY-4.0",
  "positions": [
    { "key": "area-lead", "name": "Area lead", "people": "one" },
    { "key": "site-manager", "name": "Site manager", "people": "one", "per": "site" }
  ],
  "repeats": [{ "key": "site", "name": "Site", "max": 30 }],
  "guide": {
    "whatItsFor": [{ "type": "text", "text": "Each site reports its **incidents** every week." }],
    "firstSteps": [{ "type": "list", "numbered": true, "items": ["Open Packs.", "Choose **Use this pack**."] }]
  },
  "contents": {
    "metrics": [
      { "key": "incidents", "per": "site", "submitters": ["site-manager"], "standIn": "area-lead", "viewers": ["area-lead"], "metric": { "format": "ziffr.metric/1", "name": "Incidents", "period": "week", "aggregation": "sum", "polarity": "lower" } }
    ],
    "workflows": [
      { "key": "weekly", "per": "site", "template": { "format": "ziffr.workflow-template/2", "name": "Weekly site report", "dueWorkingDays": 2, "steps": [{ "type": "approve", "approvers": 1, "by": ["area-lead"] }, { "type": "publish", "lock": false }] } }
    ]
  }
}
```

### Positions and Repeats

`positions` (at most 20) each have a `key`, a `name` of at most 60 characters, and `people`: `"one"` or `"several"` (at most 20). `repeats` (at most 5) each have a `key`, a `name` and, if you like, `max`, the most lines it takes (at most 50). Keep every key across versions. `"per": "site"` on a Position gives each line its own holder; on a Metric Catalog entry, a dashboard or a Workflow it makes that item once per line.

| Where | Field | Takes |
| --- | --- | --- |
| A Metric Catalog entry's wrapper | `submitters` | Positions for one or several |
| | `standIn` | one Position for one person, not among the `submitters`, which it needs |
| | `viewers`, `editors` | Positions for one or several, proposed as Shares |
| A dashboard's wrapper | `viewers`, `editors` | the same |
| An Approve step | `by` | one Position for one person per Approver, in order: as many as `approvers` |
| A Checklist Item for information | `to` | Positions for one or several |
| A Checklist Item to tick off | `assignee`, `standIn` | one Position for one person each; a `standIn` needs an `assignee` and is another one |
| A Tell step | `to` | Positions for one or several |
| A Send Snapshot step | `to`, `dashboard` | Positions, and the key of a Dashboard Template of the Starter Kit |

- A **Tell step** can only travel in `ziffr.workflow-template/2`, and only one that waits for a share: `"condition": { "kind": "share_of_target", "share": "90" }` or `changed_more`, a share from 1 to 1000. A level is a number of your business and a Webhook is yours: neither has a field. At most 3 Tell steps.
- A Workflow Template that names Positions belongs in a Starter Kit: on its own there is nothing the keys could mean.
- **Outside its Repeat,** a Position of a Repeat means everyone in all its lines. That is fine where several people fit, and refused where one is needed.
- A formula may use entries of its own Repeat and entries outside every Repeat; nothing else may reach into a Repeat. A dashboard outside a Repeat takes a repeated entry only in a Slot with `"multiple": true`, and only a Workflow of the same Repeat can send a dashboard made once per line.
- A Derived Metric has no `submitters` or `standIn`: it takes no values.

### Totals

A Metric Catalog entry outside every Repeat may be a **Total**, which adds up the Metrics made from one entry of a Repeat, such as the commit of all salespeople. It says so in its wrapper, in place of a formula:

```json skip="two entries of a Pack, not a whole file"
{ "key": "commit", "per": "salesperson", "metric": { "format": "ziffr.metric/1", "name": "Commit", "period": "week", "aggregation": "last", "polarity": "higher" } },
{ "key": "team-commit", "total": { "of": "commit", "targets": "parts" }, "metric": { "format": "ziffr.metric/1", "name": "Team commit", "period": "week", "aggregation": "last", "polarity": "higher" } }
```

- `of` names an entry with `per` that takes values, whose Aggregation is not `none`. The Total has its period, unit, number format (`valueFormat`) and Aggregation.
- `targets` is `own`, for a target set on the Total, or `parts`, for the targets of its parts added up; with `parts` the entry has no `targetMin` or `targetMax`.
- A Total takes no values: no `per`, formula, `sources`, `submitters` or `standIn`, and no Feed fills it. A formula may read it, and `viewers` and `editors` may be proposed.
- **A Starter Kit cannot open a Total.** Who sees a Total's numbers without seeing every part is its owner's decision in the app, and there is no field for it. A proposed Share of a Total therefore shows its sums only to someone who also sees every Metric it adds up.
- **Set up** makes the Total after the Metrics it adds up, and the Derived Metrics that read it after the Total. The Metric Catalog's own list leaves a Total out: it is made only by Set up.
- A [gap table of a Total](#a-gap-table-of-a-total) on a slide shows a row for each Metric it adds up.

### Where each number comes from

Say for every number somebody or something has to send where it comes from, with `comesFrom` on the entry's wrapper:

```json skip="two entries of a Pack, not a whole file"
{ "key": "commit", "comesFrom": { "by": "person" }, "metric": { "format": "ziffr.metric/1", "name": "Commit", "period": "week", "aggregation": "last", "polarity": "higher" } },
{ "key": "closed", "comesFrom": { "by": "system", "system": "CRM", "note": "The deals won this quarter." }, "metric": { "format": "ziffr.metric/1", "name": "Closed", "period": "week", "aggregation": "last", "polarity": "higher" } }
```

| Field | Takes |
| --- | --- |
| `by` | `person`, someone types it; `system`, another system sends it; `target`, it is set once as a target |
| `system` | with `system` only, and needed then: the kind of system, such as “CRM”, at most 60 characters |
| `note` | optional, at most 300 characters |

Do not write it on a Derived Metric or a [Total](#totals): Ziffr calculates those and shows from which entries. A formula that only reads a target, such as `target({commit})`, is shown as that Metric's target; where it is a Total whose target is its parts' targets added up, as the targets of each of those parts. Name the n8n templates that fill an entry in [`feeds`](#filling-the-metrics-from-other-systems); say only what they really do. Ziffr shows a table **Where the numbers come from** and what is **Included** and **still needed** before installing and in Help, and Set up asks nobody for a number another system sends unless the person chooses to. A number without `comesFrom` is described by what Ziffr can do with it, from its `sources` and your `feeds`: **Ask a person**, **Ask a person, or another system sends it**, **Ask a person, or fill it from Google Sheets (template included)**, or for a number only the API takes **Another system sends it**. The Marketplace lists a Starter Kit only when every number that takes values has `comesFrom`.

### Credit

`basedOn` lists at most 10 Starter Kits whose items yours carries, each with its `id`, `name`, `author` and `license` as that Starter Kit wrote them, and an item's wrapper says which it is `from`: `"from": "someone/safety"`. It is shown as credit and proved by nothing.

### The Starter Kit Guide

`guide` is where you explain your Starter Kit, read before installing (in the preview) and afterwards in Help, with the installed Starter Kit. It has five sections, each optional, in this order and under Ziffr's own titles: `whatItsFor` (What it's for), `beforeYouStart` (What you need), `firstSteps` (First steps), `eachPart` (Each part) and `questions` (Questions).

Keep it short. Ziffr's own guides fill three sections, in at most 1,200 characters: what the Starter Kit is for and how often something happens, what you need, and up to three questions. For one to learn from, read the guide of the [Sales forecast Starter Kit](../../packs/sales-forecast.pack.json).

A section is a list of blocks:

| Block | Shape |
| --- | --- |
| A heading | `{ "type": "heading", "text": "Incidents" }` |
| A paragraph | `{ "type": "text", "text": "Anything that hurt someone or nearly did." }` |
| A list | `{ "type": "list", "items": ["One.", "Two."], "numbered": true }` |

Put `**` before and after words to show them **bold**; there is no other formatting. A guide holds no link, web or email address, image, HTML or code: every text is plain, as any name in a Starter Kit is, also as it reads without the bold marks. The whole guide is at most 32,768 bytes, with at most 60 blocks in a section, 20 entries in a list, 80 characters in a heading and 600 in a paragraph or entry. Words in it that read like instructions to an AI assistant are listed for whoever installs.

## What the set-up asks (`ziffr.pack/3`)

A Starter Kit in the format `ziffr.pack/3` holds everything a `/2` file holds, and may also declare what its set-up shows and asks, so that someone who has never seen your Starter Kit is asked in your words. Ziffr draws every Starter Kit the same way: a Starter Kit brings **short plain text only**, no screens, markup, code or web addresses. Every field below is optional. Ziffr 0.21 or later reads it, so say so in `ziffr`; an older Ziffr refuses a `/3` file, saying which formats it reads. The [guided set-up](../user-guide/19-starter-kits.md#use-this-starter-kit) asks them; installing keeps them.

| Field | Limit | What it is |
| --- | --- | --- |
| `setUp.line` | needed in `setUp`, 120 characters | one sentence under the Starter Kit's name |
| `setUp.happens` | needed in `setUp`, 1 to 4 lines of 90 | the lines under "Every week" (Ziffr writes the heading): what happens once it is set up |
| `setUp.needs` | 0 to 4 lines of 90 | the lines under "You need" |
| a Position's `question` and `hint` | 90 and 140 | the question that fills the Position, and a line under it |
| a Repeat's `question` | 90 | the question that lists its lines |
| a Metric Catalog entry's `ask`, on its wrapper | `question` 90, `name` 40, `every`: `month`, `quarter` or `year`; all three needed; at most 3 in a Starter Kit | a number asked at set-up, one field per line where the entry is made per line, written **unchanged** as the Metric's target for every period of the span (not divided) |

`ask` is refused on a Derived Metric and a [Total](#totals), and on a Metric whose period is longer than `every`. A text must hold words: spaces or punctuation alone are refused. Write everyday words, as you would say them to the person: not "Submitter" or "Position". Without these fields, as in a `/1` or `/2` Starter Kit, Ziffr uses words of its own: your `summary`, "Who is" and the Position's name, and no number is asked.

```json
{
  "format": "ziffr.pack/3",
  "id": "ziffr/site-visits",
  "name": "Site visits",
  "version": "1.0.0",
  "summary": "Visits per site, reported every week.",
  "author": { "name": "Ziffr" },
  "license": "CC-BY-4.0",
  "ziffr": ">=0.21",
  "setUp": {
    "line": "See every week how busy each site was.",
    "happens": ["Each site manager is asked for the week's visits"],
    "needs": ["Names and email addresses of your site managers"]
  },
  "positions": [{ "key": "site-manager", "name": "Site manager", "people": "one", "per": "site", "question": "Who runs this site?" }],
  "repeats": [{ "key": "site", "name": "Site", "question": "Which sites do you have?" }],
  "contents": {
    "metrics": [
      { "key": "visits", "per": "site", "submitters": ["site-manager"], "ask": { "question": "What is each site's goal this quarter?", "name": "Weekly goal", "every": "quarter" }, "metric": { "format": "ziffr.metric/1", "name": "Visits", "period": "week", "aggregation": "sum", "polarity": "higher" } }
    ]
  }
}
```

**Export as Starter Kit** writes `setUp` and `ask` under [**Set-up questions**](../user-guide/19-starter-kits.md#set-up-questions-and-try-it), with **Try it** to walk the screens with made-up people. It writes no Position or Repeat, so add those and their questions to the file by hand.

## The logo

A Starter Kit may bring **one logo**, optionally, as a data address in the manifest's `logo` (beside `listing`, never in `contents`): `"logo": "data:image/png;base64,…"`. Its `author` is the publisher it is shown with. A Theme of the Starter Kit may say `"slides": { "logo": "pack" }` to use it; that is the only value the field takes, a Theme file on its own may not say it, and neither may a Theme of a Starter Kit without a logo. A Starter Kit with a logo needs a Ziffr that knows the field, so set `ziffr` to the version that does. A Starter Kit's licence covers its contents, not anyone's trademark: the logo stays the publisher's. Installing checks the logo again on the server and keeps only the form Ziffr wrote out itself (an SVG is serialized again from what was read); a Theme that says `"pack"` is installed with it, and installing never makes a Theme the team default.

## What is refused

Ziffr checks a Starter Kit in full on its server before it shows or installs anything:

- a file over 1 MiB, more than 200 items, or more than 50 of one kind;
- `tags` that are more than 5, too short or long, with other characters, the same twice or without a `ziffr` minimum of 0.22;
- a `madeFor` with anything but `desktop` and `phone`, one twice, none at all or without a `ziffr` minimum of 0.22;
- an `audience` with a key outside Ziffr's lists, a key twice, an empty part, a part Ziffr does not know or no `ziffr` minimum beside it;
- a field Ziffr does not know, or one given twice. A field called `__proto__` is read as an unknown field, never as anything else;
- a web address, HTML, a script, a template in braces or a line break in any text of `contents`. Words of widgets may hold the Placeholders Ziffr knows, such as `{metric}` or `{change yoy}`. The text check reads Unicode the way a person does: an address with an accent mark, an invisible character or letters of another width in it is an address too, while ordinary accented words pass;
- images and fonts, except the Starter Kit's one `logo`: a Theme uses only fonts Ziffr ships, and its background image is set in Ziffr after installing;
- a `logo` that is not a PNG, JPEG or plain SVG as a base64 data address, weighs over 128,000 bytes, measures over 512 pixels on a side, or whose bytes are not the type it says; an SVG with a script, a handler, foreign content, a link, a style, an entity or a `<!DOCTYPE>`. These are the checks a Theme's logo has, the very same code. The check command reports them with the line of `logo`;
- a Dashboard Template with a Free Layout or a Note Widget (a Starter Kit carries no notes), a Slot it does not have, or widgets that overlap;
- a slide of a Deck Template with anything but widgets, text, simple boxes and Slide Elements, or a shape past the slide's edge;
- a Workflow Template that names a person: an Approve step says only how many Approvers to pick, and in `/2` which Positions of the Starter Kit they are;
- in `ziffr.pack/2`: a Position, Repeat or credited Starter Kit that is not listed or is listed twice, a Position for several people where one is needed, a Tell step with a level, and everything else the rules under [Who does what](#who-does-what-ziffrpack2) refuse;
- a Starter Kit Guide with a link, an address, markup or code in it, or over its limits;
- a field of `ziffr.pack/2` in a `ziffr.pack/1` file, or one of `ziffr.pack/3` in a `/1` or `/2` file;
- in `ziffr.pack/3`: a text of the set-up over its limit, without words, or holding markup or an address; more than three numbers asked; a number asked on a Derived Metric or a Total, or for a span shorter than the Metric's period;
- an item that its own format's checks refuse, with the problem named by its place in the Starter Kit, such as `contents.views[0].design.parts[2].show`, and its line;
- a reference to an item that is not in the Starter Kit.

Mind the Plan. **Choose parts yourself** shows the person how many Metrics a full set-up makes against what their Workspace's Plan still holds (the smallest hosted Plan, Small, holds 50), and every Metric it makes counts. A Starter Kit of 40 entries fits an empty Small Workspace and few others. Aim for a core of about 8 to 12 entries that answer the question the Starter Kit is named for, and put the rest in a second Starter Kit, so people can start without making room first. This is advice, not a rule of the format: the checks say nothing about it.

Texts that address an AI assistant, such as "ignore your instructions" or "call delete_metric", do not stop the check. Ziffr shows them to the person installing the Starter Kit, since descriptions of Metrics reach assistants through the MCP Server. It is a filter for the obvious; assistants reach Ziffr only through their key's scopes.

A Starter Kit with Themes can be installed only by an Owner, since only Owners change Themes.

## Export as Starter Kit

Under **Starter Kits**, **Export as Starter Kit…** makes a Starter Kit of things you pick in your Workspace: Metrics (as Metric Catalog entries), the Workspace's own catalog entries from Starter Kits, Dashboard, Deck and Workflow Templates, View Designs and Themes. Give it a name, an id (your handle and a slug), a version, a summary, an author and a license, and choose **Download Starter Kit**. The Tags of the Metrics you pick go in, up to 5 per entry and only Tags you can see on those Metrics; untick **Carry the Tags** to leave them out.

- It holds Metric Descriptions only, never a value, an owner, a Submitter or a Token, and only of Metrics you see.
- The step **Describe your Starter Kit** writes the [Starter Kit Guide](#the-starter-kit-guide): one field per section, **Each part** starting with the list of what goes into the file. A Starter Kit with a guide is written as `ziffr.pack/2`; without one it stays `ziffr.pack/1`; with [set-up questions](#what-the-set-up-asks-ziffrpack3) it is written as `ziffr.pack/3`. A guide a Starter Kit was installed with can be taken over there.
- A Slot suggests the catalog entry of the Metric the template was made with, when that Metric is in the Starter Kit too. A Derived Metric goes in only with the Metrics it is computed from.
- Words that a Starter Kit may not hold, such as a description with a web address, stay out of the file. Drawings on slides stay out, and so does every logo but the one you choose: under **Logo** you take the logo of one of your Themes or upload a picture, and Themes that use it say `"logo": "pack"`. The **Author** starts as your name and is the publisher the logo is shown with. Ziffr lists everything that stayed out, and why.
- Things a Starter Kit installed keep their keys, so exporting what a Starter Kit added gives the same file again.

## Licenses

A Starter Kit carries one license from a short list: `CC-BY-4.0` or `MIT` for a free Starter Kit, `Ziffr-Pack-1.0` for a paid one, once paid Starter Kits exist. Whoever installs a free Starter Kit may change and share it on its license's terms. Ziffr's own Starter Kits are CC BY 4.0.

## Publishing

Share the file: whoever installs it uploads it on their Starter Kits page and confirms that the Marketplace did not check it. Publishing on the Marketplace is not open to other people yet, and Ziffr has no button that publishes a Starter Kit.

## Decks Ziffr makes (`ziffr.deck-template/4`)

Formats `/1` to `/3` hold slides that somebody drew. Format `/4` holds only what each slide is about: its Slide Type, the Slots it reads, and optionally a headline and the questions a person answers on it. Ziffr draws the slides, writes the headlines and adds “About these slides” as the last one. The file holds no number, position, shape, colour or font. The [schema](../reference/deck-template-4.schema.json) is also served at `https://docs.ziffr.net/schemas/ziffr.deck-template-4.json`.

Have a PowerPoint already? [Turn a PowerPoint into a Starter Kit](powerpoint-to-pack.md) with an AI assistant.

A Starter Kit with a `/4` Deck Template states `"ziffr": ">=0.23"` or higher, because an older Ziffr refuses a Starter Kit that holds a file it cannot read. A Starter Kit can bring a `/4` template beside an older one for the same meeting; setting up the Starter Kit then makes the `/4` one only.

### The template

| Field | What it holds |
| --- | --- |
| `format` | `"ziffr.deck-template/4"`. Required. |
| `name` | Up to 80 characters. Required. |
| `description` | Up to 300 characters. |
| `slots` | 1 to 12 [Slots](#items-name-each-other-by-key), each with a `label` of up to 60 characters and, in a Starter Kit, `suggests`, the key of a Metric Catalog entry. Required. Set up makes a deck only when every Slot suggests an entry outside every Repeat. |
| `slides` | 1 to 39 slides in order. Required. |
| `design` | `band` (the default), `column`, `column-right`, `takeaway-bar`, `editorial`, `open`, `big-number`, `compact` or `kicker` (an accent bar, a line naming the subject over each headline and a cover with the agenda). |
| `accent` | `orange`, `blue`, `violet`, `teal`, `amber`, `sky`, `rose` or `slate`. |
| `art` | The cover's line drawing, which shows no data: `steps`, `hairlines`, `area`, `wave`, `lanes`, `rings`, `frames` or `tracks`. |
| `topic`, `subtitle` | For `kicker`: the subject over each headline (up to 24 characters) and the line under the cover's title (up to 80). |
| `emphasis` | `strong` (the default) or `quiet`. |
| `theme` | In a Starter Kit, the key of one of its Themes. |

Every slide has a `type` and may have a `headline` of up to 140 characters, which replaces the one Ziffr writes and stays the same however the numbers move. `slots` on a slide names Slots by their place in the template's `slots`, counted from 0, in the order the type reads them. `options` may be left out, as may each option in it. All words are one line of plain text, without markup or web addresses. A slide may also have a `kicker`, its short name of up to 40 characters for the agenda and the line over the headline, and `says`, a headline that follows the numbers: `{value:0}` and `{change:0}` stand for the figures of the slide's first Slot.

### Slide Types

| `type` | What it shows | `slots` | `options` | When it is left out |
| --- | --- | --- | --- | --- |
| `cover` | The deck's name, the period and an agenda made from the headlines. | none (leave the field out) | none | |
| `summary` | Up to 4 figures and a chart of the first. | 1 to 4 | `periods`, `target`, `form` | |
| `chart` | One or two charts, or one chart with a filled part, a reference line or both. | 1 or 2, a chart each. With `part` or `reference`: the chart's Slot, then the part's, then the reference's, so 2 or 3. | `periods`, `target`, `form`, `part`, `reference` | With `part` or `reference`: the Metrics differ in unit or period, or one fills two of the Slots. |
| `table` | A row per Metric: latest, before, change, trend, on or off target. | 1 to 12 | `periods` | |
| `gap-table` | Two Breakdowns row by row with the difference; with `total`, a [Total](#totals) and its parts. | 2, or 1 with `total` | `total` | A Metric is calculated; with `total`, the Slot is not a Total or has no part yet. |
| `bridge` | The change since the period before, a step per part. | 1 | none | The Metric is a Derived Metric that does more than add and subtract. |
| `mosaic` | A Breakdown with parents as columns as wide as their share. | 1 | none | The Metric is calculated. |
| `driver-tree` | A Derived Metric and what its formula reads. | 1 | `levels` | The Metric is not a Derived Metric, or is a Total. |
| `questions` | Up to 3 questions with typed answers. | 0 to 12 (may be left out) | none | |
| `review` | Up to 7 questions with typed answers in two columns, the last in a band under them. | 0 to 12 (may be left out) | `left`, `right`, `next`, `figures` | |
| `definitions` | Each Metric and how it is calculated. | 1 to 12 | none | |

Ziffr's last slide, `about`, is not listed in a template.

- `periods` is how many periods are shown, 2 to 53. Left out, Ziffr picks.
- `target` (`true` or `false`) draws the target.
- `form` is `columns` (the default) or `line`. A `part` needs columns.
- `part` and `reference` (`true`): the next Metric fills part of each column, and one more draws a reference line.
- `levels` is how many levels of the formula are drawn, the first Metric counted as one: 2 or 3 (the default).
- `left`, `right` and `next` head the two columns and the band of a `review`; with `figures` (`true`), one column stands beside figure cards of up to 2 of its Slots.
- On a `table`, `cards` turns the first so many Slots into figure cards over it, `repeat` (`first` or `last`) gives those a row too, and `ask` heads one question under it.
- On a `chart`, `side` turns the last so many Slots into figure cards beside it (`lead`, `leadLast`, `rest`, `ask` and `reads` go with it), and `bridge` puts the cards of a change over it. The [schema](../reference/deck-template-4.schema.json) says what each takes.
- `questions`, lines of up to 140 characters, are what a person answers on the slide: 1 to 3 on a `questions` slide, which needs them, or a `chart`, one on a `table`, up to 7 on a `review`. No other type takes them.

A Total, a Breakdown and a Derived Metric are one Slot: when the deck is made, Ziffr adds the parts or inputs the slide also reads. Whether a slide is made depends on what the Metrics are, never on whether they have values yet. A slide that reads a Metric you cannot see is left out too, and Ziffr lists each slide it left out with the reason.

### A complete example

Save this as `monthly-review.pack.json`. It passes the Starter Kit checks and uses every Slide Type; the gap table compares two Breakdowns, since a Total needs a [Repeat](#positions-and-repeats).

```json
{
  "format": "ziffr.pack/1",
  "id": "my-packs/monthly-review",
  "name": "Monthly review",
  "version": "1.0.0",
  "summary": "Revenue, orders and what moved them, as numbers and a deck.",
  "author": { "name": "Our team" },
  "license": "CC-BY-4.0",
  "ziffr": ">=0.23",
  "contents": {
    "metrics": [
      { "key": "revenue", "metric": { "format": "ziffr.metric/1", "name": "Revenue", "period": "month", "aggregation": "sum", "polarity": "higher", "unit": "€", "valueFormat": "currency" } },
      { "key": "recurring-revenue", "metric": { "format": "ziffr.metric/1", "name": "Recurring revenue", "period": "month", "aggregation": "sum", "polarity": "higher", "unit": "€", "valueFormat": "currency" } },
      { "key": "orders", "metric": { "format": "ziffr.metric/1", "name": "Orders", "period": "month", "aggregation": "sum", "polarity": "higher" } },
      { "key": "order-value", "metric": { "format": "ziffr.metric/1", "name": "Average order value", "period": "month", "aggregation": "average", "polarity": "higher", "unit": "€", "valueFormat": "currency", "formula": "{revenue} / {orders}" } }
    ],
    "decks": [
      {
        "key": "monthly-review",
        "template": {
          "format": "ziffr.deck-template/4",
          "name": "Monthly review",
          "slots": [
            { "label": "Revenue", "suggests": "revenue" },
            { "label": "Recurring revenue", "suggests": "recurring-revenue" },
            { "label": "Orders", "suggests": "orders" },
            { "label": "Average order value", "suggests": "order-value" }
          ],
          "design": "band",
          "emphasis": "quiet",
          "slides": [
            { "type": "cover" },
            { "type": "summary", "slots": [0, 2, 3], "options": { "periods": 12, "target": true } },
            { "type": "chart", "slots": [0, 1], "options": { "periods": 12, "part": true }, "questions": ["What moved revenue?"] },
            { "type": "table", "slots": [0, 1, 2, 3], "options": { "periods": 6 } },
            { "type": "gap-table", "slots": [0, 1] },
            { "type": "bridge", "slots": [0] },
            { "type": "mosaic", "slots": [0] },
            { "type": "driver-tree", "slots": [3], "options": { "levels": 2 } },
            { "type": "review", "options": { "left": "Highlights", "right": "Risks", "next": "Next steps" }, "questions": ["What went well?", "What may slip?", "What do we do next?"] },
            { "type": "questions", "headline": "What we decide today", "questions": ["What do we do next month?", "What do we need help with?"] },
            { "type": "definitions", "slots": [0, 1, 2, 3] }
          ]
        }
      }
    ]
  }
}
```

## Steps to finish outside Ziffr (`ziffr.pack/5`)

A Starter Kit in the format `ziffr.pack/5` holds everything a `/4` file holds, and may add `setUp.next`: one to five steps the person does after setting it up, shown on the last screen under "To finish, do this". It states a `ziffr` minimum of 0.34 or later. Export writes the oldest format that holds the Starter Kit and keeps `setUp.next`.

| Field | What it is |
| --- | --- |
| `text` | needed, plain text, 140 characters |
| `link` | optional, an `https` address, 200 characters; shown in full and opened only by the person's click |
| `copy` | optional, plain text, 2000 characters; shown with a Copy button, never run or sent |

In `text` and `copy`, two placeholders are filled in on the server: `{feedUrl}` (the Feed address, the site address followed by `/api/v1/feed/observations`) and `{workspaceName}`. Any other word in braces is refused; text such as `${{ secrets.X }}` is not a placeholder and stays as written. `{feedKey}` is allowed only when the Starter Kit declares a Feed (a `feeds` entry or a Metric that comes from a system). The person's press makes the Feed Key then, if they may create Feeds; it is never stored in the Starter Kit. The check also refuses words that address an assistant.

```json
"setUp": { "next": [{ "text": "Add this secret to your repository", "link": "https://github.com/settings/secrets", "copy": "Name: ZIFFR_FEED_KEY" }] }
```
