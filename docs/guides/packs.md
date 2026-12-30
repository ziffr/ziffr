# Writing a Starter Kit

Here you write or change a Starter Kit file by hand, check it and add it to a Workspace. You need this when the export does not hold what you want, such as roles, lists, single widgets or your own words for the set-up.

A **Starter Kit** is one file of things to add to a Workspace: Metric Catalog entries, Dashboard, Widget and Deck Templates, View Designs, Analysis Recipes, Workflow Templates and Themes. In the file it is called a Pack, so the format is `ziffr.pack` and the name ends in `.pack.json`. It holds no code, value or person. Each thing in it is a document in a format Ziffr already checks. A short **manifest** around them names the Starter Kit, its version, its author and its license.

| You want to | Start with |
| --- | --- |
| Make a file from your Workspace, without writing JSON | [Export as Starter Kit](#export-as-starter-kit) |
| Add an approver or a list to an exported file | [Add a role to a Starter Kit file](add-a-role.md) |
| Start from slides you have | [Turn a PowerPoint into a Starter Kit](powerpoint-to-pack.md) |
| Add a logo and a guide, and see the checks in short | [For Starter Kit creators](pack-creators.md) |

## Write and check a Starter Kit

1. Copy the example under [The file](#the-file), or [export a file](#export-as-starter-kit) from your Workspace. Save it, for example as `northwind.pack.json`.
2. Change `id`, `name`, `summary` and `author`, then the items under `contents`.
3. [Import it](#import-your-file): Ziffr checks the file and shows a preview before anything is added.
4. Raise `version` each time you share a change.

You can also check the file on your own computer with the same checks Ziffr runs, from [`@ziffr/pack`](../../packages/pack/README.md) (MIT). The kit is not on npm, so run it in a copy of [Ziffr's code](https://github.com/ziffr/ziffr):

```sh skip="needs a copy of Ziffr's code and a Pack file of your own"
pnpm install
pnpm --filter @ziffr/pack build
node packages/pack/dist/cli.js check saas.pack.json
```

```text
saas.pack.json: SaaS metrics 1.2.0 is a valid Pack, 4 items.
```

For a file that is right, the check prints one line, as above; it adds that an Owner installs it when the Starter Kit holds Themes. A file with problems names each with its line and ends with 1, so it fits a build step. `--ziffr 0.12.0` also checks that the Starter Kit can be installed on that Ziffr. In a program, `import { checkPack } from "@ziffr/pack"` gives the same result as an object.

## Import your file

1. Open [Starter Kits](https://app.ziffr.net/settings/starter-kits) and choose **Import from file**.
2. Pick your file. A **Preview** opens with sample data: where the numbers come from, what is included and what you still need. A file with problems is refused, and each problem is listed with its line.
3. Tick **I add a file the Marketplace did not check.** and choose **Use this Starter Kit**.
4. Answer the questions, for example **Who provides these numbers?**, then choose **Set it up**. Nothing is sent before that.
5. Ziffr says the Starter Kit is set up. Choose **Open the dashboard** to see it.

For example, a Northwind file with the two Metrics MRR and Customers, the Derived Metric Revenue per account and one dashboard makes 3 Metrics and 1 dashboard. To pick each part yourself later, open **Installed**, then **More** on the Starter Kit, and choose **Choose parts yourself** (Owners and Admins).

Importing needs the right to install Starter Kits in the Workspace. A Starter Kit with Themes can be installed only by an Owner. [Starter Kits](../user-guide/23-starter-kits.md) describes every screen.

## Export as Starter Kit

On [Starter Kits](https://app.ziffr.net/settings/starter-kits), open the **Installed** tab and choose **Export as Starter Kit…**. It makes a Starter Kit of things you pick in your Workspace: Metrics (as Metric Catalog entries), the Workspace's own catalog entries from Starter Kits, Dashboard, Deck and Workflow Templates, View Designs and Themes. Give it a name, an id (your handle and a slug), a version, a summary, an author and a license, choose **Next: describe it**, and then **Download Starter Kit**. The Tags of the Metrics you pick go in, up to 5 per entry and only Tags you can see on those Metrics; untick **Carry the Tags** to leave them out.

- It holds Metric Descriptions only, never a value, an owner, a Submitter or a Token, and only of Metrics you see.
- The step **Describe your Starter Kit** writes the [Starter Kit Guide](#the-starter-kit-guide): one field per section, **Each part** starting with the list of what goes into the file. A Starter Kit with a guide is written as `ziffr.pack/2`; without one it stays `ziffr.pack/1`; with [set-up questions](#what-the-set-up-asks-ziffrpack3) it is written as `ziffr.pack/3`. A guide a Starter Kit was installed with can be taken over there.
- A Slot suggests the catalog entry of the Metric the template was made with, when that Metric is in the Starter Kit too. A Derived Metric goes in only with the Metrics it is computed from.
- Words that a Starter Kit may not hold, such as a description with a web address, stay out of the file. Drawings on slides stay out, and so does every logo but the one you choose: under **Logo (optional)** you take the logo of one of your Themes or upload a picture, and Themes that use it say `"logo": "pack"`. The **Author** starts as your name and is the publisher the logo is shown with. Ziffr lists everything that stayed out, and why.
- Things a Starter Kit installed keep their keys, so exporting what a Starter Kit added gives the same file again.

## The file

Ziffr's own Starter Kits, in [`packs/`](../../packs/README.md), are complete examples. This one makes two Metrics, one Derived Metric (computed from the other two) and a dashboard:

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

| Field | What it holds | Limit |
| --- | --- | --- |
| `format` | `ziffr.pack/1` to `ziffr.pack/5`. Use the lowest that holds what you write. Required. | |
| `id` | Your Marketplace handle, a slash and a slug, in lower-case letters, digits and hyphens. The same for every version. Required. | 100 characters |
| `name` | The Starter Kit's name. Required. | 80 characters |
| `version` | Three numbers: major, minor, patch. Each new version is higher than the last. Required. | |
| `summary` | What it brings. Required. | 300 characters |
| `author` | `{ "name": "..." }`. Required. | 80 characters |
| `license` | `CC-BY-4.0` or `MIT` for a free Starter Kit, `Ziffr-Pack-1.0` for a paid one. Required. | |
| `ziffr` | The oldest Ziffr that can install it, such as `">=0.12"`. | |
| `listing` | `homepage` and `support`, `https` addresses. | 200 characters each |
| `contents` | The items, by kind: `metrics`, `dashboards`, `views`, `analyses`, `themes`, `decks`, `workflows` and, in `/4`, `widgets`. At least one item. Required. | 200 items, 50 of a kind |

The optional fields `whatsNew`, `tags`, `madeFor`, `audience`, `logo` and `feeds` have their own sections below.

An older Ziffr says "needs Ziffr 0.12 or later" and installs nothing. A build that is not a release (a development app, the image of `main`, one you built yourself) takes any minimum of its major version, since it is newer than the releases.

**Every item** has a `key` of lower-case letters, digits and dashes. It is unique in the whole Starter Kit, across all kinds, and stays the same across versions. Updating and uninstalling match items by it. The item itself sits in a field of its own: `metric`, `template`, `design`, `recipe` or `theme`.

The exact formats are JSON Schemas in `docs/reference/`, generated from the definitions the checks run:

| What | Format | Schema |
| --- | --- | --- |
| The Starter Kit and its manifest | `ziffr.pack/1` to `/8` | [`pack.schema.json`](../reference/pack.schema.json), [`pack-2.schema.json`](../reference/pack-2.schema.json), [`pack-3.schema.json`](../reference/pack-3.schema.json) [`pack-4.schema.json`](../reference/pack-4.schema.json) [`pack-5.schema.json`](../reference/pack-5.schema.json) [`pack-6.schema.json`](../reference/pack-6.schema.json) [`pack-7.schema.json`](../reference/pack-7.schema.json) and [`pack-8.schema.json`](../reference/pack-8.schema.json), see [Who does what](#who-does-what-ziffrpack2), [What the set-up asks](#what-the-set-up-asks-ziffrpack3) , [Widgets](#widgets-ziffrpack4) [Steps to finish outside Ziffr](#steps-to-finish-outside-ziffr-ziffrpack5) [App Looks](#app-looks-ziffrpack6) and [Price, partner links and several Workspaces](#price-partner-links-and-several-workspaces-ziffrpack8) |
| A Metric Catalog entry | `ziffr.metric/1`, `ziffr.metric/2`, `ziffr.metric/3`, `ziffr.metric/5` or `ziffr.metric/6` | [`metric.schema.json`](../reference/metric.schema.json), [`metric-2.schema.json`](../reference/metric-2.schema.json), [`metric-3.schema.json`](../reference/metric-3.schema.json), [`metric-5.schema.json`](../reference/metric-5.schema.json) and [`metric-6.schema.json`](../reference/metric-6.schema.json), see [How a Metric is calculated](#how-a-metric-is-calculated). A Rating cannot be in a Starter Kit |
| A Dashboard Template | `ziffr.dashboard-template/1` | [`dashboard-template.schema.json`](../reference/dashboard-template.schema.json) |
| A Widget Template | `ziffr.widget-template/1` | [`widget-template.schema.json`](../reference/widget-template.schema.json), see [Widgets](#widgets-ziffrpack4) |
| A Deck Template | `ziffr.deck-template/1`, `/2`, `/3` or `/4` | [`deck-template.schema.json`](../reference/deck-template.schema.json), [`deck-template-2.schema.json`](../reference/deck-template-2.schema.json), [`deck-template-3.schema.json`](../reference/deck-template-3.schema.json) and [`deck-template-4.schema.json`](../reference/deck-template-4.schema.json), see [Slides that look designed](#slides-that-look-designed), [Live values in text and boxes](#live-values-in-text-and-boxes) and [Decks Ziffr makes](#decks-ziffr-makes-ziffrdeck-template4) |
| A Workflow Template | `ziffr.workflow-template/1` or `ziffr.workflow-template/2` | [`workflow-template.schema.json`](../reference/workflow-template.schema.json) and [`workflow-template-2.schema.json`](../reference/workflow-template-2.schema.json), see [Who does what](#who-does-what-ziffrpack2) |
| A View Design | `ziffr.view/1` | [`view-design.schema.json`](../reference/view-design.schema.json), see [Writing a View Design](view-designs.md) |
| An Analysis Recipe | `ziffr.analysis/1` or `ziffr.analysis/2` | [`analysis-recipe.schema.json`](../reference/analysis-recipe.schema.json) and [`analysis-recipe-2.schema.json`](../reference/analysis-recipe-2.schema.json), see [Analysis Recipes](analysis-recipes.md) |
| A Theme | `ziffr.theme/1`, `ziffr.theme/2` or `ziffr.theme/3` | [`theme.schema.json`](../reference/theme.schema.json), [`theme-2.schema.json`](../reference/theme-2.schema.json) and [`theme-3.schema.json`](../reference/theme-3.schema.json). `/3` adds colours for a dark Appearance and newer fonts, and needs `ziffr` 0.23 or later |

A Metric entry needs `format`, `name`, `period` (`day`, `week`, `month`, `quarter` or `year`), `aggregation` (`sum`, `average`, `last` or `none`) and `polarity` (`higher`, `lower` or `target`). It may also say:

| Field | What it holds |
| --- | --- |
| `description`, `category` | What the number is, up to 1,000 characters; a heading in the Metric Catalog, up to 60. |
| `unit`, `unitPosition` | Up to 20 characters; `before` or `after` (the default) the number. |
| `valueFormat`, `decimals` | `number` (the default), `currency` or `percent`; 0 to 6 decimals. |
| `targetMin`, `targetMax` | The Target Range. The lower is not above the upper. |
| `attainmentMethod` | How Attainment is computed. |
| `submissionRule` | What a second value for a period does: `overwrite` (the default), `reject`, `add`, `average`, `min`, `max` or `keep_both`. Ziffr versions without `average`, `min` and `max` refuse a file that uses them. |
| `sources` | How values may arrive: `web_form`, `mail`, `slack`, `teams`, `telegram`, `whatsapp`, `api`. All by default, none on a Derived Metric. |
| `formula` | Makes it a Derived Metric, see [Items name each other by key](#items-name-each-other-by-key). |
| `tags`, `industries`, `segments` | Tags and Metric Catalog suggestions, see [Items name each other by key](#items-name-each-other-by-key). |

## Items name each other by key

An item may name another item of the same Starter Kit, and nothing outside it:

- a Metric Catalog entry may carry up to 5 `tags`: free words a Metric made from the entry gets (`"tags": ["finance", "monthly review"]`). A Tag is 1 to 32 characters of plain text (no comma, markup, web address or control character), a word is one Tag whatever its capitals (`Finance` and `finance` twice is an error), and a leading `#` and extra spaces are dropped. They are the same rules as a Tag typed in Ziffr, checked by the Starter Kit checks with the same code, and a Tag that reads as an order to an assistant is listed for the person installing to read, like any text of a Starter Kit. Tags are not the `industries` and `segments` keys, which only suggest the entry to Workspaces of a kind. A Starter Kit that uses `tags` should say so in its `ziffr` minimum version: an older Ziffr refuses a field it does not know. Installing a Starter Kit still makes no Tag; **Choose parts yourself** or the Metric Catalog makes the Metric, matching the Workspace's Tags by name and making the others, within the Tag limits;
- a Dashboard Template's Slot may suggest one of the Starter Kit's Metric Catalog entries: `"suggests": "mrr"`;
- a widget drawn by a View Design names one of the Starter Kit's View Designs: `"view": "design"`, `"settings": { "design": "trend" }`. Outside a Starter Kit, the design is written out in full instead;
- a Deck Template names one of the Starter Kit's Themes, which a deck made from it starts with: `"theme": "board"`. Its Slots and widgets name entries and designs as a Dashboard Template's do;
- a Derived Metric's formula names the Starter Kit's other entries in braces: `"{mrr} / {customers}"`, and may read another entry's target with `"target({mrr}) - {mrr}"` ([what it gives](../user-guide/12-managing-metrics.md#reading-a-target); a Starter Kit carries no Target Series, so whoever sets it up gives that Metric its target). An older Ziffr refuses a Starter Kit with `target()` naming the character it cannot read. Its inputs follow the same rules as in a Workspace: no Derived Metric among them, all of the Derived Metric's own period, none set to Aggregation none.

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

An entry in the format `ziffr.metric/3` may also carry an allowed range as a suggestion: `allowedMin` and `allowedMax`, the lowest and highest value the Metric can hold, such as 0 to 100 for a share. They are numbers of the same size as a Target Range, the lowest not above the highest, and the Target Range must lie inside them. A Derived Metric and a Total carry none. Installing keeps them with the Metric Catalog entry as a suggestion. It sets no **Accepted values** on a Metric by itself; only the Metric's owner does. Entries in `ziffr.metric/1` and `/2` have no allowed range.

An entry in the format `ziffr.metric/5` may also say when Ziffr asks for a note with a value: `askForNote` is `always` (the default), `off_target_or_unusual` or `never`. A Derived Metric has none. The Starter Kit carries the setting only, never a note.

An entry in the format `ziffr.metric/6` may also say `"hidden": true`: a Metric made from it starts with **Hide from lists** on ([hiding a Metric](../user-guide/12-managing-metrics.md#hiding-a-metric-from-lists)). It is for a helper number that only feeds a formula or a Total. It is a display setting, not a permission: the Metric's owner may switch it off, and nothing about who sees it changes. A hidden entry is on no Dashboard, Widget or Deck Template, has no `viewers` or `editors` and is not offered; the checks refuse a Starter Kit that does otherwise. An older Ziffr refuses the format, so set the Starter Kit's `ziffr` minimum to the release you tested it with.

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

- `template` is the id of a template Ziffr ships (today `google-sheets`, `excel`, `notion`, `stripe`, `shopify`, `hubspot`, `bigquery`, `snowflake`, `airtable`, and for a weekly sales forecast `hubspot-forecast`, `salesforce-forecast`, `pipedrive-forecast`, `attio-forecast`, `zoho-forecast`, for service desk counts `servicenow` and `zendesk`, for finance figures `netsuite`, for subscription numbers `zuora`, and `google-forms`, and `any` for whatever system you read yourself in n8n; the ids are in `docs/automations/feed-templates.json`). A Starter Kit that names an id states a `ziffr` minimum that has it. Nothing else is accepted: a Starter Kit names a template, it never carries or links to a flow of its own.
- `fills` are keys of the Starter Kit's own Metric Catalog entries that take values. A Derived Metric cannot be filled, and an entry or a template is named once.
- Installing makes nothing of it. After setting up with **Choose parts yourself**, the page offers **Fill from n8n** for the Metrics made from those entries, with the template already chosen.
- A Starter Kit that uses `feeds` should say so in its `ziffr` minimum version: an older Ziffr refuses a field it does not know. The check command checks it with the same code as the server.

## Tags

A Starter Kit may carry Starter Kit Tags, words people can find it by, with an optional `tags` beside `ziffr` and `logo`, in every format:

```json
"ziffr": ">=0.22",
"tags": ["SaaS", "Board meeting"]
```

Give 1 to 5, each 2 to 24 characters: letters of any language, digits, spaces and hyphens, with a letter or digit first and last and no two spaces in a row. None may repeat another, whatever its capitals. An older Ziffr refuses the field as unknown, so a Starter Kit with tags states a `ziffr` minimum of 0.22 or later. Starter Kit Tags are not the Tags a Workspace puts on its Metrics.

## What's new

A version may say what changed in it, with an optional `whatsNew`, in every format:

```json
"ziffr": ">=0.56",
"whatsNew": "Adds weekly churn and a second Dashboard."
```

It is plain text on one line of at most 500 characters, without markup or web addresses, and needs a `ziffr` minimum of 0.56 or later. Ziffr shows it before an update is accepted. When you publish an update from a draft, you type it on the last step and Ziffr writes both fields; a `whatsNew` the draft's file already carries is dropped, so an old note is never sent again. A Starter Kit made from a Workspace has none.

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

Keep a file in `ziffr.pack/1` unless it uses something below (or [what the set-up asks](#what-the-set-up-asks-ziffrpack3), which needs `/3`): an older Ziffr refuses a `/2` file, saying which formats it reads. A `/1` file takes only `ziffr.workflow-template/1` Workflow Templates. A whole example:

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
    "firstSteps": [{ "type": "list", "numbered": true, "items": ["Open Starter Kits.", "Choose **Use this Starter Kit**."] }]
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

A Total may also add up entries made once, outside every Repeat. It then lists them in `parts` in place of `of`, in a `ziffr.pack/7` file that states `"ziffr": ">=0.52"`:

```json skip="one entry of a Pack, not a whole file"
{ "key": "sales", "total": { "parts": ["sales-north", "sales-south"], "targets": "parts" }, "metric": { "format": "ziffr.metric/1", "name": "Sales", "period": "month", "aggregation": "sum", "polarity": "higher" } }
```

- `parts` holds 1 to 50 keys of entries of this Starter Kit that are in no Repeat, each once, with the same rules and shared fields as the entry `of` names.
- A Starter Kit made from a Workspace writes a Total this way, with the Metrics it counts now. Where one of them is not in the Starter Kit, the Total is left out and listed. A Total over a Repeat (`of`) is written with its Repeat where the Workspace set it up from a Starter Kit and the entry each line gets is in the new one.

### Hierarchies

A `ziffr.pack/7` file may bring up to 10 `hierarchies`, each with a `key`, a `name`, `items` (a `name`, and a `parent` naming an item above) and up to 10 `numbers` with their settings. It names no Owner, access or value. Set up makes them on a Business Workspace, owned by the person setting up, and leaves a Hierarchy of the same name unchanged. Elsewhere they are left out and said. Installing and updating a Starter Kit stay free.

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

A Starter Kit in the format `ziffr.pack/3` holds everything a `/2` file holds, and may also declare what its set-up shows and asks, so that someone who has never seen your Starter Kit is asked in your words. Ziffr draws every Starter Kit the same way: a Starter Kit brings **short plain text only**, no screens, markup, code or web addresses. Every field below is optional. Ziffr 0.21 or later reads it, so say so in `ziffr`; an older Ziffr refuses a `/3` file, saying which formats it reads. The [guided set-up](../user-guide/23-starter-kits.md#use-this-starter-kit) asks them; installing keeps them.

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

**Export as Starter Kit** writes `setUp` and `ask` under [**Set-up questions**](../user-guide/23-starter-kits.md#set-up-questions-and-try-it), with **Try it** to walk the screens with made-up people. It writes no Position or Repeat, so add those and their questions to the file by hand.

## The logo

A Starter Kit may bring **one logo**, optionally, as a PNG, JPEG or SVG data address in the manifest's `logo` (beside `listing`, never in `contents`): `"logo": "data:image/png;base64,…"`. Its `author` is the publisher it is shown with. A Theme of the Starter Kit may say `"slides": { "logo": "pack" }` to use it; that is the only value the field takes, a Theme file on its own may not say it, and neither may a Theme of a Starter Kit without a logo. A Starter Kit with a logo needs a Ziffr that knows the field, so set `ziffr` to the version that does. A Starter Kit's licence covers its contents, not anyone's trademark: the logo stays the publisher's. Installing checks the logo again on the server and keeps only the form Ziffr wrote out itself (an SVG is serialized again from what was read); a Theme that says `"pack"` is installed with it, and installing never makes a Theme the team default.

## Decks Ziffr makes (`ziffr.deck-template/4`)

Formats `/1` to `/3` hold slides that somebody drew. Format `/4` holds only what each slide is about: its Slide Type, the Slots it reads, and optionally a headline and the questions a person answers on it. Ziffr draws the slides, writes the headlines and adds “About these slides” as the last one, unless the template says `"about": false`. The file holds no number, position, shape, colour or font. The [schema](../reference/deck-template-4.schema.json) is also served at `https://docs.ziffr.net/schemas/ziffr.deck-template-4.json`.

Have a PowerPoint already? [Turn a PowerPoint into a Starter Kit](powerpoint-to-pack.md) with an AI assistant.

A Starter Kit with a `/4` Deck Template states `"ziffr": ">=0.23"` or higher, because an older Ziffr refuses a Starter Kit that holds a file it cannot read. A Starter Kit can bring a `/4` template beside an older one for the same meeting; setting up the Starter Kit then makes the `/4` one only.

### The template

| Field | What it holds |
| --- | --- |
| `format` | `"ziffr.deck-template/4"`. Required. |
| `name` | Up to 80 characters. Required. |
| `description` | Up to 300 characters. |
| `slots` | 1 to 12 [Slots](#items-name-each-other-by-key), each with a `label` of up to 60 characters and, in a Starter Kit, `suggests`, the key of a Metric Catalog entry; `multiple` lets a Slot take several Metrics. Required. Set up makes a deck only when every Slot suggests an entry outside every Repeat. |
| `slides` | 1 to 39 slides in order. Required. |
| `design` | `band` (the default), `column`, `column-right`, `takeaway-bar`, `editorial`, `open`, `big-number`, `compact` or `kicker` (an accent bar, a line naming the subject over each headline and a cover with the agenda). |
| `accent` | `orange`, `blue`, `violet`, `teal`, `amber`, `sky`, `rose` or `slate`. |
| `art` | The cover's line drawing, which shows no data: `steps`, `hairlines`, `area`, `wave`, `lanes`, `rings`, `frames` or `tracks`. |
| `topic`, `subtitle` | For `kicker`: the subject over each headline (up to 24 characters) and the line under the cover's title (up to 80). |
| `emphasis` | `strong` (the default) or `quiet`. |
| `theme` | In a Starter Kit, the key of one of its Themes. |
| `about` | `false` leaves out “About these slides”. |

Every slide has a `type` and may have a `headline` of up to 140 characters, which replaces the one Ziffr writes and stays the same however the numbers move. `slots` on a slide names Slots by their place in the template's `slots`, counted from 0, in the order the type reads them. `options` may be left out, as may each option in it. All words are one line of plain text, without markup or web addresses. A slide may also have a `kicker`, its short name of up to 40 characters for the agenda and the line over the headline, and `says`, a headline that follows the numbers: `{value:0}` and `{change:0}` stand for the figures of the slide's first Slot.

### Slide Types

| `type` | What it shows | `slots` | `options` | When it is left out |
| --- | --- | --- | --- | --- |
| `cover` | The deck's name, the period and an agenda made from the headlines. | none (leave the field out) | none | |
| `summary` | Up to 4 figures and a chart of the first. | 1 to 4 | `periods`, `target`, `form` | |
| `chart` | One or two charts, or one chart with a filled part, a reference line or both. | 1 or 2, a chart each. With `part` or `reference`: the chart's Slot, then the part's, then the reference's, so 2 or 3. Up to 5 with `side` or `bridge`. | `periods`, `target`, `form`, `part`, `reference` and the figure cards below | With `part` or `reference`: the Metrics differ in unit or period, or one fills two of the Slots. |
| `table` | A row per Metric: latest, before, change, trend, on or off target. | 1 to 12 | `periods`, `cards`, `repeat`, `ask` | |
| `gap-table` | Two Breakdowns row by row with the difference; with `total`, a [Total](#totals) and its parts. | 2, or 1 with `total` | `total` | A Metric is calculated; with `total`, the Slot is not a Total or has no part yet. |
| `bridge` | The change since the period before, a step per part. | 1 | none | The Metric is a Derived Metric that does more than add and subtract. |
| `mosaic` | A Breakdown with parents as columns as wide as their share. | 1 | none | The Metric is calculated. |
| `driver-tree` | A Derived Metric and what its formula reads. | 1 | `levels` | The Metric is not a Derived Metric, or is a Total. |
| `questions` | Up to 3 questions with typed answers. | 0 to 12 (may be left out) | none | |
| `review` | Up to 7 questions with typed answers in two columns, the last in a band under them. | 0 to 12 (may be left out) | `left`, `right`, `next`, `figures` | |
| `definitions` | Each Metric and how it is calculated. | 1 to 12 | none | |

Ziffr's last slide, `about`, is not listed in a template. Nor are `section` and `section-summary`: Ziffr makes them from the Sections of a Dashboard, whose cards stand on that Dashboard's grid, which Slots cannot describe.

- `periods` is how many periods are shown, 2 to 53. Left out, Ziffr picks.
- `target` (`true` or `false`) draws the target.
- `form` is `columns` (the default) or `line` over the periods, or `ranked` or `shares` for the newest Breakdown: ranked bars, or the part of the whole each row is. A `part` needs columns.
- `part` and `reference` (`true`): the next Metric fills part of each column, and one more draws a reference line.
- `levels` is how many levels of the formula are drawn, the first Metric counted as one: 2 or 3 (the default).
- `left`, `right` and `next` head the two columns and the band of a `review`; with `figures` (`true`), one column stands beside figure cards of up to 2 of its Slots.
- On a `table`, `cards` turns the first so many Slots into figure cards over it, `repeat` (`first` or `last`) gives those a row too, and `ask` heads one question under it.
- On a `chart`, `side` (1 or 2) turns the last so many Slots into figure cards beside it (`lead`, `leadLast`, `rest`, `ask` and `reads` go with it), and `bridge` puts the cards of a change over it. The [schema](../reference/deck-template-4.schema.json) says what each takes.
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

A Starter Kit in the format `ziffr.pack/5` holds everything a `/4` file holds, and may add `setUp.next`: one to five steps the person does after setting it up, shown on the last screen under "To finish, do this" as your words. It states a `ziffr` minimum of 0.34 or later.

| Field | What it is | Limit |
| --- | --- | --- |
| `text` | Needed. A sentence in plain text, with no markup or web address. | 140 characters |
| `link` | Optional `https` address, shown in full and opened only by the person's click. | 200 characters |
| `copy` | Optional text to copy, such as a file or command; line breaks are fine. It is shown as text, never run or sent. Ziffr warns of web addresses in it. | 2,000 characters |

In `text` and `copy`, Ziffr fills two Placeholders: `{feedUrl}` (the address a Feed sends to: your site address followed by `/api/v1/feed/observations`) and `{workspaceName}`. Any other word in braces is refused. `{feedKey}` is refused too: a Feed Key is never part of a Starter Kit. When the Starter Kit declares a Feed (a `feeds` entry, or a Metric whose number another system sends), the last screen offers **Create my Feed Key** and shows the key once. Text such as `${{ secrets.X }}` is not a Placeholder and stays as written.

```json skip="a fragment of a Pack's manifest"
"setUp": { "line": "Send your numbers from GitHub.", "happens": ["Your numbers arrive every day"], "next": [{ "text": "Add this secret to your repository", "link": "https://github.com/settings/secrets", "copy": "Name: ZIFFR_FEED_KEY" }] }
```

## App Looks (`ziffr.pack/6`)

A Starter Kit may carry App Looks: the colours, fonts, corner radius and shadow of the app's screens (see the Appearance page). A kit that holds them is `ziffr.pack/6` and states `"ziffr": ">=0.47"` or later; an older Ziffr refuses it.

```json
"contents": {
  "looks": [
    { "key": "harbour", "name": "Harbour", "look": { "light": { "--color-accent": "#0B5563", "--font-heading": "source-serif" }, "dark": {} } }
  ]
}
```

- Each look has a `key`, a `name` (up to 60 characters) and, under `look`, `light` and `dark`: CSS variables to their values. A file downloaded from the Appearance page is exactly the `look`.
- Installing adds the looks to the Workspace's saved looks and applies none. Each look can then be applied from the list by an Owner or Admin.
- A look is checked as an upload is: a value that is not allowed, or colours that are hard to read, leave that look out with the reason, and the rest of the Starter Kit is installed. A Workspace keeps at most 20 saved looks; looks that do not fit are left out and named.
- An update replaces a look nobody changed, except the one that is applied. Uninstalling removes the Starter Kit's looks, except the one that is applied.

## Price, partner links and several Workspaces (`ziffr.pack/8`)

A `ziffr.pack/8` file states `"ziffr": ">=0.53"`. It holds everything `/7` holds and may add what follows. This is the file format and its checks: Ziffr shows no price yet, locks nothing and charges nothing, and it refuses to install a file with several Workspaces.

| Field | What it is |
|---|---|
| `price` | `{ "amount": 49000, "currency": "EUR", "per": "year" }`, the amount in whole cents (the currency's smallest unit), an ISO 4217 currency and `once`, `month` or `year`; or `"on_request"`. Without it the Starter Kit is free. |
| `price_description` | Plain text up to 500 characters that explains the price, without links. Only beside a `price`. |
| `trial_days` | 0 to 365; 30 when absent. Only beside a `price`. |
| `partner_links` | Up to 30 links to your own services: `title` (up to 80), `description` (one line, up to 200), `url` and `opens`, `trial` or `unlock` (the default). The `url` is `https` with a public host name: no user name, no IP address, no local or internal name. |

```json skip="a fragment of a Pack's manifest"
"price": "on_request",
"partner_links": [{ "title": "The course", "description": "Twelve lessons on forecasting.", "url": "https://learn.example.com/forecasting", "opens": "trial" }]
```

A Starter Kit that sets up more than one Workspace lists 2 to 10 of them under `workspaces`, and its top-level `contents` is empty (`{}`). Each has a `key`, a `name`, an optional `summary` and its own `contents`, `positions` (its roles), `repeats`, `hierarchies`, `setUp` and `feeds`, checked as those of a Starter Kit of one: an item names only items of its own Workspace. `offers` lists what one Workspace offers another as an Offered Metric: `{ "from": "leads", "metric": "new-leads", "to": "pipeline" }`. The limit of 200 items counts all Workspaces together.

```json skip="a fragment of a Pack's manifest"
"contents": {},
"workspaces": [
  { "key": "leads", "name": "Leads", "contents": { "metrics": [] } },
  { "key": "pipeline", "name": "Pipeline and forecast", "contents": { "metrics": [] } }
],
"offers": [{ "from": "leads", "metric": "new-leads", "to": "pipeline" }]
```

## What is refused

Ziffr checks a Starter Kit in full on its server before it shows or installs anything:

- a file over 1 MiB, no items, more than 200 items, more than 50 of one kind, or a key used twice;
- a Rating Metric;
- more than 10 `feeds`, a template named twice, or `fills` naming a Derived Metric;
- `tags` that are more than 5, too short or long, with other characters, the same twice or without a `ziffr` minimum of 0.22;
- a `whatsNew` with markup or a web address, over 500 characters or without a `ziffr` minimum of 0.56;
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

Mind the Plan. **Choose parts yourself** shows the person how many Metrics a full set-up makes against what their Workspace's Plan still holds and every Metric it makes counts. A Starter Kit of 40 entries fits few Workspaces. Aim for a core of about 8 to 12 entries that answer the question the Starter Kit is named for, and put the rest in a second Starter Kit, so people can start without making room first. This is advice, not a rule of the format: the checks say nothing about it.

Texts that address an AI assistant, such as "ignore your instructions" or "call delete_metric", do not stop the check. Ziffr shows them to the person installing the Starter Kit, since descriptions of Metrics reach assistants through the MCP Server. It is a filter for the obvious; assistants reach Ziffr only through their key's scopes.

A Starter Kit with Themes can be installed only by an Owner, since only Owners change Themes.

## Kit Folders

A Kit Folder is a Starter Kit kept in a repository of its own, with what belongs beside it:

```text
kits/agency-kpis/
  pack.json        the Starter Kit
  demo.json        made-up numbers, targets and comments (optional)
  guide.md         (optional; a README.md may stand beside it)
  flows/*.json     n8n workflows without credentials (optional)
```

`ziffr-pack check-kit <folder>` checks the whole folder ([how to run it](../../packages/pack/README.md#check-a-kit-folder)). It names each problem with its file and line, and never repeats what it found.

- `pack.json` passes the Starter Kit checks above.
- No file holds a secret (a key, a token, a private key, a password written out), a real email address, phone number, bank account, IP address or street address. For examples use addresses at `example.com`.
- `pack.json`, `demo.json` and the text files hold no real web address, except `listing`, a set-up step's `link` and a partner link's `url` in `pack.json`.
- A flow may call public web services over http or https. It names no machine of one's own (an IP address, a name such as `crm.internal`), no webhook address (it works as a password), no address with a user, password or key in it, and no `credentials`, `pinData` or `staticData`. A value such as a token is filled in when the flow runs (`={{ … }}`) or left as `your_…`. Every node has a name of its own and a type.
- At most 30 flows of 512 KiB and 200 nodes each. Another file in the folder is refused without being read.

These are likenesses, not proof: read the files before you hand a kit on.

### From your developer stack to a Starter Kit

You built a Workspace and its automations on your own [developer stack](../../packages/stack-helper/README.md) and the work is signed off. This takes it into a Kit Folder without your keys or settings. Nothing here publishes.

1. In the Workspace, [export as a Starter Kit](#export-as-starter-kit). Save the file as `pack.json` in the Kit Folder, for example `kits/monthly/pack.json` in the stack helper's work folder.
2. Export each automation, then write it into the folder: `ziffr-stack-helper export dev "Monthly figures"`, then `ziffr-stack-helper kit automations/monthly-figures.json kits/monthly`. An assistant can do this with the helper's tool `add_to_starter_kit`.
3. Read each file in `flows/`. Credentials and webhook ids are gone. Settings texts, ids, picked sheets or channels, mapped values, web paths of your own and expressions with written text in them are replaced by `<fill in ...>` or emptied. Names, notes, other expressions and other text you typed into nodes stay.
4. Check the folder: `ziffr-pack check-kit kits/monthly`. Fix what it names and check again. It also prints the [flow report](#the-flow-report) of each flow.
5. Publish it yourself, on screen. In Ziffr, upload `pack.json` as a draft and, on the publishing tab, choose the files of `flows/`: they go with that version ([Flows in the Marketplace](#flows-in-the-marketplace-ziffrpack9)). A registered partner can also upload the folder to the partner portal as a draft and press **Publish** there.

### Flows

A Kit Offer may carry the flows of the folder, by file name: `{"pack": …, "flows": {"weekly.json": …}}`. The server checks them as `check-kit` does, keeps only what would be installed (the nodes, connections and settings; at most 30 flows of 512 KiB each) and shows each one's name, node types and [flow report](#the-flow-report) before anybody accepts. It warns of a flow that reads the server's environment variables or stored secrets, that can be, or may be, started from outside (and whether it is seen to ask for authentication; a community node or a service's trigger counts as open), or that may run code. A Code node of an unchanged Ziffr Automation Template (the code byte for byte, typeVersion 2, nothing on the node but its id, name, position, parameters and notes) is not warned about. These are reading aids, not proof.

![Picture of the Kit offers page where a waiting offer lists its flow with node types, addresses and warnings.](images/kit-offer-accept.webp)

#### The flow report

For each flow, `flowReport` (exported by `@ziffr/pack`) lists where it reads from and where it sends to, by host or service, and what a person has to look at:

- every send to anywhere but the installer's Ziffr, the flow's own source included, and also a send to a Ziffr address written into the flow (app.ziffr.net or any other ziffr.net address): the installer's Ziffr is the address left to fill in, or their own self-hosted one where Ziffr knows it. Only a plain `GET` or `HEAD` with nothing calculated, no sign-in and no body counts as reading
- a call to Ziffr that does anything but sign in with your own n8n credential (header auth) and add an `Idempotency-Key` header
- a service's sign-in used with an address that is not seen to be that service's, and an address named in a node that the lines do not cover
- data that can be copied out by mail, chat message or file
- code, a database query written in the flow, or access to environment variables or stored secrets. The code of an unchanged Code node from a Ziffr Automation Template is not listed (byte for byte, typeVersion 2, nothing on the node but its id, name, position, parameters and notes; `scripts/generate-ziffr-template-code.mjs` keeps the list, run it after a template changes)
- an answer to whoever calls the flow's web address
- **cannot tell**: an address or an action that is calculated or built while the flow runs
- a node of a kind it does not know, such as a community node

It returns `needsPerson`, true as soon as anything is flagged. It never calls a flow safe: fixed rules cannot show what a service does with what it gets. `check-kit`, the stack helper's `kit` command and the Kit offers screen show it.

#### Flows in the Marketplace (`ziffr.pack/9`)

A kit of format `ziffr.pack/9` lists each flow as `{ "file": "weekly.json", "sha256": "…" }` in `pack.json`, so the signature of the file covers the flows. It needs `"ziffr": ">=0.59"`; an older Ziffr refuses it. The flow files travel beside `pack.json` to the Marketplace and back. When you publish from Ziffr, choose the files on the publishing tab: Ziffr checks them, shows what each one does and writes the list into the file. The draft does not keep them, so choose them again for each update. Whoever adds such a kit reads the report of each flow first, and nothing gets credentials.

#### Your own Ziffr address stays out

A flow is installed beside someone else's Ziffr. `check-kit` refuses a flow that calls Ziffr's API (`/api/v1/…`) on a written address other than ziffr.net, also when that address sits in a `ziffrUrl` value of the Settings node: use the Settings value, left as `<ziffrUrl>`, which whoever installs fills in. The stack helper's `kit` command does this for the addresses in its own settings, ziffr.net ones included: it replaces them with `<ziffrUrl>` wherever they are written and lists the node under `toFill`.

A listing in the Marketplace with a flagged flow waits for a person. An update goes through without that wait only if the flagged flow is unchanged.

In the n8n that runs other people's flows, set `N8N_BLOCK_ENV_ACCESS_IN_NODE=true`, so that no expression or code node can read the server's environment variables (its encryption key among them). Newer n8n versions do this unless you switch it off; older ones allow the access.

The release job of the kit's repository then installs what was accepted:

```bash
ZIFFR_URL=https://app.ziffr.net ZIFFR_KIT_KEY="$KIT_KEY" \
N8N_URL="$N8N_URL" N8N_API_KEY="$N8N_KEY" \
  node "$ZIFFR_REPO/packages/pack/dist/cli.js" install-flows kits/agency-kpis
```

`ZIFFR_REPO` is a checkout of the Ziffr repository with `@ziffr/pack` built; the package is not on npm yet.

`ZIFFR_KIT_KEY` is the Access Key with `kits:offer` that sent the offer; keep it as a secret of the repository and the n8n key as a secret of a GitHub Environment, as the repository template does. On GitHub Free a private repository has no environment secrets and no required reviewers. Ziffr never gets the n8n key. The command creates each accepted flow switched off and updates the ones it installed before, only where nobody changed or switched them on since; a changed one is skipped and named. A sign-in stays only on a node whose settings did not change and whose address is fixed; otherwise add it again in n8n. It ends with 0 when done or when nothing is accepted yet, 1 on an error or when a file differs from what was accepted, 2 on wrong use.

### `demo.json`

Made-up numbers for the Metrics of the kit, never ones taken from a real Workspace. Its fields are those of a Showcase File's Metric, with the same meaning: `id` is the `key` of a Metric Catalog entry; the numbers come from `shape` (with `level`, or `from` and `to`, `periods` and `seed`) or are written as `values`; `targets` and `points` count periods from 0, the oldest, to the newest, which is the current one, so no date is written. A `note` on a point is a comment. A Total or a calculated Metric takes no numbers of its own.

```json
{
  "format": "ziffr.demo/1",
  "metrics": [{ "id": "revenue", "from": 10000, "to": 25000, "periods": 12, "targets": [{ "at": 11, "value": 24000 }], "points": [{ "at": 3, "note": "A large project ended." }] }]
}
```

## Licenses

A Starter Kit carries one license from a short list: `CC-BY-4.0` or `MIT` for a free Starter Kit, `Ziffr-Pack-1.0` for a paid one, once paid Starter Kits exist. Whoever installs a free Starter Kit may change and share it on its license's terms. Ziffr's own Starter Kits are CC BY 4.0.

## Publishing

Share the file: whoever installs it [imports it](#import-your-file) and confirms that the Marketplace did not check it. To publish on the Marketplace, make a Starter Kit Draft under **My Starter Kits** (where your Installation has that switched on) and choose **Publish**: see [Publish](../user-guide/23-starter-kits.md#publish) and the [Marketplace guide](marketplace-guide.md).

## Related

- [Starter Kits](../user-guide/23-starter-kits.md): every screen and button.
- [Marketplace guide](marketplace-guide.md): use, make and publish a Starter Kit.
- [For Starter Kit creators](pack-creators.md): the checks in short.
