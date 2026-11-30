# 0074 Appearance Designs and Dashboard Designs in Packs

**Status:** draft. No tracking issue yet. Builds on specs 0024 (View Designs), 0030 (Pack format), 0057 (Theme /2), 0063 (Practice Workspaces), 0069 (headline rules for slides), 0072 (finding Packs) and 0073 (Pack Drafts), and on ADRs 0013 and 0018. Proposes [ADR 0019](../adr/0019-designs-are-checked-choices-not-styles.md). Code read from `main` at `ab6ac3fcd`. Mock-ups: `looks-v2.html` (look "Survey") and `frontpage-mockup.html`, in the owner's session kit, not in this repository.

## Problem

- Ziffr has one look for its own screens (Ziffr's tokens in `tokens.css` and `appearance.css`) and one way to lay out a dashboard (the Grid, read top to bottom in Read). A Theme changes the colours and fonts of what shows numbers, never Ziffr's own screens and never how a dashboard is put together.
- The owner has two designs he wants now, and wants them to be the first of many: **Survey**, a look for the whole app in light and dark, and **Front page**, a way of reading a dashboard as a page whose headline and order follow from the numbers by stated rules.
- Building each as code inside Ziffr makes every later design a release of Ziffr. Letting people send styles or code would break ADR 0013 and the visibility rules.
- People will not write such files by hand. They will describe what they want to their own assistant, which writes the file. Today nothing tells an assistant what a design file may hold or how to make one that passes.
- There is nowhere to try a design on one's own real screens without changing them for everyone else.

## Decisions (2026-11-29, by the owner)

1. **Start right away, with two designs as Packs:** Survey (an app look, light and dark) and Front page (a dashboard page whose headline and hierarchy follow from the numbers by stated rules). **Grid stays the default;** people switch.
2. **Packs can be of several types:** content (as today), Theme, Layout and Appearance. The type is visible in the Marketplace, and people can filter by it (spec 0072).
3. **Every setting a file can hold is described in detail.**
4. **A person's own assistant writes the file, or at least 80 % of it,** from what the person describes. Ziffr gives it a schema, a reference in plain language, worked examples and a checker whose messages an assistant can act on. The existing MCP server and API are the way in. **Ziffr runs no model of its own.**
5. **A private place to try a design:** the person tries their own file on their real dashboards. Only they see it, it is clearly marked, and one click takes them back. Nothing changes for anyone else and nothing is published.
6. **An Appearance Design is chosen per person.** It follows the person, and no Owner or Admin approves it.
7. **Each viewer picks a Dashboard Design on a dashboard,** beside Grid and Read. Grid stays the default.
8. **A Theme file may carry its own dark colours.**
9. **Experimental from the start,** in the owner's words: "lets start with experimental directly". There is no separate private-only phase first. Ziffr's two Packs ship marked **Experimental** as soon as they work. The private Try-out for a person (decision 5) stays.
10. **An assistant may not save a Pack Draft,** for now.
11. **Others may publish Experimental designs from the start,** with a clear warning that things might still change, as with an experimental feature or API.
12. **The warning is shown** to the publisher at **Publish**, and to a person before they try or install a design.
13. **The Marketplace marks it Experimental.**
14. **Every publish check applies to `/0` too.**
15. **A design Ziffr can no longer read falls back safely** to the standard look.
16. **Publishers get notice before a format change.**
17. **A change to a `/0` format is announced at least 14 days before the release that makes it.**
18. **A fix for a security or visibility problem applies at once**, without that notice.
19. **Front page is built first** (2026-11-30). It does not wait for the token map or for Appearance Designs, which Survey needs.

Constraints given with these decisions:

- No code in Packs (ADR 0013). Not a free design editor.
- A design never hides a warning, where a value came from, or anything else a person must see. It never shows anything the person may not see.
- Contrast holds, good and bad are never told apart by colour alone, and the rules for screens on a phone hold.
- Files are untrusted input: no CSS, web addresses, scripts or remote fonts, and every size is bounded.
- The new formats start as **experimental**. Decision 9 replaces the earlier order of private trying first and publishing later.
- Headline sentences follow only from the numbers. They can be translated, they respect who may see what, and a Snapshot never rewords itself.

## Proposals (not yet decided)

Everything from here on is this spec's proposal, except where it rests on a decision above. The [open questions](#open-questions) mark what needs the owner.

- **Ziffr's words for the owner's four types.** *Content* is what Packs hold today. *Theme* is the existing Theme. The owner's *Appearance* becomes an **Appearance Design**: a file for the look of Ziffr's own screens, chosen by each person alongside their Appearance (decision 6). The owner's *Layout* becomes a **Dashboard Design**: a third way to read a dashboard, beside Grid and Read, which each viewer picks (decision 7). "Layout" is not used as a name, because it would clash with the Free Layout, and the glossary already lists it under _Avoid_ for Deck Design.
- **A design is a set of choices, not a style.** A file picks named values from lists that Ziffr's renderer already implements, and colours that are checked. It never describes boxes, selectors or positions (ADR 0019).
- **Survey is two files and Front page is two files:** an Appearance Design and a Theme for Survey, a Dashboard Design and a Theme for Front page. The Theme dresses what shows numbers, as today, so the dashboards look right in both.
- **Experimental formats end in `/0`.** Ziffr reads `ziffr.appearance/0` and `ziffr.dashboard-design/0` in a Try-out and in Packs, Ziffr's own and other publishers', marked **Experimental** (decisions 9 and 11). A `/0` format may change without old files being converted ([experimental designs](#experimental-designs)). It becomes `/1` once it has settled. From then on it is held to the usual rule that every published format keeps loading.

## The types of Pack

A Pack's type is **worked out from what it holds,** never declared, so it cannot claim to be something it is not. A Pack may be of several types.

| Pack Type | The Pack holds | Shown in the Marketplace as |
|---|---|---|
| Content | Metric Catalog entries, Dashboard, Deck, Widget or Workflow Templates, View Designs or Analysis Recipes | "Numbers and dashboards" |
| Theme | Themes | "Theme" |
| Appearance Design | `contents.appearances` (new) | "Look for Ziffr" |
| Dashboard Design | `contents.dashboardDesigns` (new) | "Way to read a dashboard" |

- The Marketplace filter **What it adds** gains these four values. It works like spec 0072's filters: one value at a time, and it starts empty.
- The Pack page shows the types as plain words under the name. A Pack holding only Themes and designs says that it adds no Metric.
- The Pack format becomes `ziffr.pack/5`: `/4` plus `contents.appearances` and `contents.dashboardDesigns`, each item `{ key, design }`, at most 4 of each. A `/5` file states a `ziffr` minimum of the release that adds it (`DESIGNS_SINCE`). `dashboardDesigns` comes first (decision 19). `appearances` joins `/5` with ticket 3, and a file that uses it states that later release as its minimum, as a file with Pack Tags does.

## Appearance Design: `ziffr.appearance/0`

**What it changes:** the colours, fonts and a few named shapes of Ziffr's own screens (sidebar, lists, forms, settings, the frame of every page), for one person.

**What it never changes:**

- The inside of a dashboard or deck. That stays with the Theme.
- High contrast. A person who chose it keeps Ziffr's own High contrast, and an Appearance Design is not offered there.
- Emails, form links, View Links, Snapshots shown outside the app and exports.
- Sizes of tap targets and fields, the order of anything, or whether anything is shown.

The person's **Appearance** stays as it is (System, Light, Dark, High contrast). Your settings gain **Design: Ziffr / Survey / …**, listing the Appearance Designs the person added. System, Light and Dark pick the design's light or dark set.

**The choice is the person's own** (decision 6). It follows them like the Appearance, and no Owner or Admin approves it. It changes nothing for anyone else. The proposal for how: a person adds a design to themselves from the Pack page, without installing the Pack in a Workspace.

### Fields

The limits: 8 KiB, depth 4, unknown fields refused.

| Field | Allowed values | Default | Limits and checks |
|---|---|---|---|
| `format` | `"ziffr.appearance/0"` | required | |
| `$schema` | the schema's address | none | ignored and not kept |
| `name` | plain text | required | 1–40 characters, no markup or web address |
| `description` | plain text | none | at most 300 characters |
| `light`, `dark` | a colour set (below), one for each | both required | each checked on its own |
| `fonts.heading`, `fonts.body`, `fonts.figures` | a font Ziffr ships (`FONT_IDS`, with the additions under [what the renderer must build first](#what-ziffrs-renderer-must-build-first)) | `inter` for all three | only ids from the list; `general-sans` is read as `inter` |
| `weights.light`, `weights.dark` | `{ body, heading, figures }`, each one of 200, 250, 300, 350, 400, 450, 500, 600, 700 | body 400, heading 600, figures 600 | body 300–500. A figure weight under 300 applies only to figures drawn at 28 px or larger; smaller ones are drawn at 400 or more (a renderer rule, not a choice) |
| `headingTracking` | `"tight"`, `"normal"` | `"normal"` | |
| `density` | `"regular"`, `"airy"` | `"regular"` | `airy` adds space between sections, never inside a tap target |
| `corners` | integer, pixels | 8 | 0–12. Fields and buttons follow `buttons` |
| `buttons` | `"pill"`, `"rounded"`, `"square"` | `"rounded"` | |
| `accentRing` | boolean | `false` | draws a 1 px ring in `ink` around accent fills. Required (`true`) when the accent has less than 3:1 against `surface` |
| `frames` | `"card"` (edge and soft shadow), `"hairline"` (a 1 px edge), `"ticks"` (corner marks only), `"rules"` (a rule between sections, no box) | `"card"` | |
| `shadows` | `"soft"`, `"none"` | `"soft"` | `none` with `frames: "card"` is refused: the card would have no edge |
| `navCurrent` | `"fill"` (a filled row), `"dash"` (a short line before the name), `"bar"` (a bar at the edge) | `"fill"` | the current page is also always bold and `aria-current`; this only adds the mark |
| `brandDot` | boolean | `false` | a dot in `mark` before the Workspace's name in the sidebar |

**A colour set** (`light` or `dark`). Every colour is `#` and six hex digits, and every one is required:

| Colour | Used for | Must reach |
|---|---|---|
| `ground` | behind everything | |
| `surface` | panels, lists, the page | |
| `surfaceRaised` | fields, menus, slide-overs | |
| `surfaceSunken` | wells, hover, selected rows | |
| `ink` | text | 4.5:1 on `surface`, `surfaceRaised`, `surfaceSunken` and `ground` (7:1 recommended, shown as a note) |
| `inkSoft` | secondary text | 4.5:1 on the same four |
| `muted` | captions, hints, placeholders | 4.5:1 on the same four |
| `rule` | lines between rows | none: it is decoration |
| `ruleStrong` | outlines of fields and buttons | 3:1 on `surface` and `surfaceRaised` (WCAG 1.4.11) |
| `accent` | primary buttons, the selected item | 3:1 on `surface`, or `accentRing: true` |
| `accentHover` | primary buttons under the pointer | `onAccent` on it 4.5:1 |
| `onAccent` | text on the accent | 4.5:1 on `accent` |
| `focus` | the focus ring | 3:1 on `surface` and `surfaceRaised` |
| `mark` | lines, bars and dots in Ziffr's own screens (sparklines in lists, the live dot) | 3:1 on `surface` |
| `markSoft` | a second series, bands | 3:1 on `surface` |
| `good` | the good side of a target, as text and mark | 4.5:1 on `surface` |
| `bad` | the bad side of a target, as text and mark | 4.5:1 on `surface`; more than `good` in CIE ΔE2000 by at least 20, also under simulated red-green colour blindness, or a note |

Ziffr keeps its own colours for **warnings, errors, the Practice and trial bands, "Uploaded file. The Marketplace did not check it.", held-back messages and the Try-out band.** None of them can be set. Each is checked against the design's `surface` when the file is checked. Where it falls below 4.5:1, Ziffr draws that message on its own fixed surface. So a design can never make a warning look like ordinary text.

### Survey as a file

The colours are the mock-up's oklch values turned into hex. **Two changes were needed to pass:** `ruleStrong` was 2.0:1 (dark) and 2.6:1 (light), and is darkened to 3.7:1 and 3.5:1. The light accent (lime on pale grey, 1.2:1) passes only with `accentRing`, as the mock-up already draws it.

```json
{
  "format": "ziffr.appearance/0",
  "$schema": "https://docs.ziffr.net/schemas/ziffr.appearance-0.json",
  "name": "Survey",
  "description": "An instrument: blue-black ground, steel ink and one lime signal; by day, drafting film with graphite points.",
  "dark": {
    "ground": "#04090C", "surface": "#04090C", "surfaceRaised": "#091015", "surfaceSunken": "#111A1F",
    "ink": "#EBEFF2", "inkSoft": "#BDC6CA", "muted": "#8F9AA0",
    "rule": "#20282C", "ruleStrong": "#68747B",
    "accent": "#BCF053", "accentHover": "#CCFC76", "onAccent": "#0F1703", "focus": "#BCF053",
    "mark": "#BCF053", "markSoft": "#86A3B3", "good": "#BCF053", "bad": "#FD9C5D"
  },
  "light": {
    "ground": "#E9EDF0", "surface": "#E9EDF0", "surfaceRaised": "#F4F7F9", "surfaceSunken": "#D9DFE3",
    "ink": "#0E171E", "inkSoft": "#2C373F", "muted": "#465259",
    "rule": "#C5CCD0", "ruleStrong": "#6B757C",
    "accent": "#B7EE42", "accentHover": "#C2F75B", "onAccent": "#0F1703", "focus": "#2C5B00",
    "mark": "#397100", "markSoft": "#4F606D", "good": "#2C5B00", "bad": "#A02D00"
  },
  "fonts": { "heading": "geologica-sharp", "body": "geologica", "figures": "geologica-sharp" },
  "weights": {
    "dark": { "body": 300, "heading": 300, "figures": 200 },
    "light": { "body": 350, "heading": 300, "figures": 200 }
  },
  "headingTracking": "tight",
  "density": "airy",
  "corners": 4,
  "buttons": "pill",
  "accentRing": true,
  "frames": "ticks",
  "shadows": "none",
  "navCurrent": "dash",
  "brandDot": true
}
```

The checker gives this file two notes, and neither stops it. In dark, `good` is the same colour as `accent` and `focus`: Ziffr's ✓ and its words keep a good value apart from a selected one. And `good` and `bad` are 1.6:1 (dark) and 1.1:1 (light) apart in lightness: they differ by hue, and Ziffr always adds a symbol and a word.

**The Survey Theme** (`ziffr.theme/3`, below) carries the same colours for the inside of dashboards: `canvas` = `surface`, `ink`, `muted`, `rule`, `accent` = `mark`, `good`, `bad`, `band` = `surfaceSunken`, `data` = [`mark`, `markSoft`, `inkSoft`], with a designed `dark` block.

## Theme: `ziffr.theme/3`

Both designs need the inside of a dashboard to change with the person's Appearance as designed, not as worked out. Today only a Standard Theme carries a designed dark variant, and a file cannot. From now on a Theme file may carry its own dark colours (decision 8). `/3` is `/2` plus:

| Field | Allowed values | Default | Limits |
|---|---|---|---|
| `dark` | an object with the same colour names as `colors` (each optional, `data` 1–6) | none: the dark variant is worked out, as today | each pair checked for WCAG AA as the worked-out variant is today. A Theme whose `colors` are dark already may not have one |
| `fonts.*` | `FONT_IDS` with the new fonts | as `/2` | |

A Theme that uses none of this is still written as `/2` or `/1`, so an older Ziffr reads it.

## Dashboard Design: `ziffr.dashboard-design/0`

**What it is:** a third way of reading a dashboard, beside Grid and Read. Each viewer picks it for themselves, and Grid stays the default (decision 7). Ziffr works out an **Edition** for one period and one viewer. Its rules score each Metric on the dashboard that the viewer may see, place each one as the lead, a story, a brief, a row of the table, or awaited, and word each one with Ziffr's sentence patterns.

**What the file chooses:** the rules' weights and thresholds, how many places there are, which qualifiers a headline may add, and which charts each place draws, all from bounded lists.

**What the file never chooses:**

- Words. The file writes none: no headline, label, section title or footnote of its own.
- Colours and fonts. The Theme gives those.
- Which Metrics it reads. It reads the dashboard's, only those the viewer may see.
- Whether a warning, a value's Source and sender, a mark or a state is shown. These always are.

### What Ziffr always does, whatever the file says

- **Reads** each Metric on the dashboard once, through its main series. A Metric of another Period than the dashboard's main one (the commonest Period among its Metrics) goes to the table as "not scored: weekly" (or whichever Period it has).
- **The Edition's period** is the newest period of the main Period in which any Metric on the dashboard has a value. A **dateline** steps back to earlier periods, and the rules run on today's values for them.
- **Who sees what.** Only values the viewer would see on the Grid are scored: hidden Metrics are not counted at all. A value awaiting Approval is not scored. It stands in the table with its mark, so no headline announces a number nobody has approved.
- **The good or bad mark** follows from the side of the target the value is on (the Metric's Target Range and Polarity), never from the direction of the change. It is always a symbol and a word, never colour alone.
- **Awaited Metrics** are listed with who is asked. A viewer who submits one gets Ziffr's usual **Record a value** in that row.
- **Note Widgets and Findings** follow the briefs, under "Also on this dashboard", as in Read. A Free Layout says "Shown in Grid" and links there. Nothing on the dashboard disappears.
- **Every value** carries what it carries on the Grid: who sent it and through which Source, corrected, estimated, Unusual, deleted Metric.
- **The page ends with Ziffr's line** "Every sentence on this page follows from the values by fixed rules. It states no cause and no opinion." It links to **The rules behind the page**: a side panel listing the rules in words, the scores of the Metrics this viewer may see, and each part of the headline with the value it came from.
- **On a phone** it reads as one column in this order: lead, stories, briefs, also on this dashboard, table, awaited. Headlines aim for three lines at 320 px wide; a long Metric name may take more. No words are cut.

### The rules, exactly

- **Usual Change** of a Metric: the median of the absolute changes between consecutive periods over the `history` periods before the Edition's period. 12 values give 11 changes.
- **Not scored:** a Metric with fewer than `minHistory` values is "not scored: too little history". A Usual Change of 0 makes any change count as `cap`, and no change count as 0.
- **Move:** |this period − the period before| ÷ Usual Change, capped at `cap`.
- **Crossed:** the target side differs between the period before and this one.
- **Record:** the highest or lowest of the last `recordSpan` periods, this one included. Only counted when that many periods exist.
- **Streak:** the number of consecutive changes in the same direction that end in this period.
- **Prominence** = `move`×Move + `crossedTarget`×Crossed + `record`×Record + `streak`×(Streak ≥ `streakMin`), rounded to one decimal.
- **Placement:**
  - Metrics are ranked by Prominence. On a tie, the dashboard's reading order decides.
  - The first with Prominence ≥ `lead.min` is the **lead**. It gets a **banner** when its Prominence ≥ `banner.min`.
  - The next with Prominence ≥ `stories.min`, at most `stories.max` of them, are **stories**.
  - The next with Prominence > `briefs.above`, at most `briefs.max`, are **briefs**.
  - Every other scored Metric is a **table** row.
  - With no lead, the page is **quiet**, as `quiet` says.
- **Headline of the lead and of each story:** [Metric name] [rose | fell | held] [change] to [value][, qualifier].
  - The change is written as `change` says. `auto` gives points for percentages and ratings, units for counts below 100, and a percentage otherwise.
  - The qualifier is the first one true, in the order of `qualifiers`. `record`: "the highest in 13 months". `crossedTarget`: "reaching its target of 380" or "over its limit of 3.5 %". `streak`: "the fourth rise in a row".
- **Story sentences**, up to `story.sentences`, in this order:
  - "That is 23 more than October's 349."
  - "It is 8 above its target of 380. October was below it."
  - "In November 2025 it was 301."
  - "It has risen four months running."
- **Briefs:** one sentence: [name] [rose | fell] [change] to [value].

### Fields

The limits: 16 KiB, depth 5, unknown fields refused.

| Field | Allowed values | Default | Limits and checks |
|---|---|---|---|
| `format` | `"ziffr.dashboard-design/0"` | required | |
| `$schema` | the schema's address | none | ignored and not kept |
| `name` | plain text | required | 1–40 characters |
| `description` | plain text | none | at most 300 characters |
| `history` | integer, periods | 12 | 6–36 |
| `minHistory` | integer, periods | 6 | 4 up to `history` |
| `cap` | number | 10 | 2–20, one decimal |
| `weights.move` | number | 1 | 0–3, one decimal; `move` and `crossedTarget` may not both be 0 |
| `weights.crossedTarget` | number | 1 | 0–3 |
| `weights.record` | number | 0 | 0–3 |
| `weights.streak` | number | 0 | 0–3 |
| `streakMin` | integer | 3 | 2–6 |
| `recordSpan` | integer, periods | 13 | 6–37, at most `history` + 1 |
| `lead.min` | number | 2 | 0.5–10 |
| `banner.min` | number or `null` (never a banner) | 4 | at least `lead.min` |
| `stories.min` | number | 2 | at most `lead.min` |
| `stories.max` | integer | 3 | 0–4 |
| `briefs.above` | number | 1 | at most `stories.min` |
| `briefs.max` | integer | 6 | 0–8 |
| `quiet` | `"all-charts"` (a small chart for every scored Metric) or `"table"` | `"all-charts"` | |
| `qualifiers` | ordered list of `"record"`, `"crossedTarget"`, `"streak"`, each at most once | all three, in that order | 0–3 entries |
| `change` | `"auto"`, `"percent"`, `"units"` | `"auto"` | `percent` is refused for Metrics in percent, and falls back to `units` for them |
| `lead.chart` | `"line-with-target"`, `"bars"` | `"line-with-target"` | periods shown = `history` + 1 |
| `lead.tally` | boolean: a short list of this period, the period before, the target and who sent it | `true` | who sent it is shown in any case, under the chart, if `false` |
| `story.chart` | `"spark-line"`, `"bars"`, `"none"` | `"spark-line"` | |
| `story.sentences` | integer | 2 | 1–4 |
| `table.columns` | ordered list of `"change"`, `"target"`, `"sparkline"` | all three | value, status and sender are always the first columns and cannot be left out |

### Front page as a file

These are the mock-up's own rules, so the file only names its defaults. A file that left out everything but `format` and `name` would draw the same page. The checker says so as a note.

```json
{
  "format": "ziffr.dashboard-design/0",
  "$schema": "https://docs.ziffr.net/schemas/ziffr.dashboard-design-0.json",
  "name": "Front page",
  "description": "The month as a front page: the number that moved most against its usual change leads, in words worked out from the values.",
  "history": 12,
  "minHistory": 6,
  "cap": 10,
  "weights": { "move": 1, "crossedTarget": 1, "record": 0, "streak": 0 },
  "streakMin": 3,
  "recordSpan": 13,
  "lead": { "min": 2, "chart": "line-with-target", "tally": true },
  "banner": { "min": 4 },
  "stories": { "min": 2, "max": 3 },
  "story": { "chart": "spark-line", "sentences": 2 },
  "briefs": { "above": 1, "max": 6 },
  "quiet": "all-charts",
  "qualifiers": ["record", "crossedTarget", "streak"],
  "change": "auto",
  "table": { "columns": ["change", "target", "sparkline"] }
}
```

**The Front page Theme** (`ziffr.theme/3`):

```json
{
  "format": "ziffr.theme/3",
  "name": "Front page",
  "colors": {
    "canvas": "#FBFBFC", "surface": "#FBFBFC", "ink": "#131926", "muted": "#5A6373", "rule": "#D8DCE3",
    "accent": "#2447D8", "good": "#0A7450", "bad": "#BF3419", "band": "#F1F3F6", "data": ["#131926", "#5A6373", "#2447D8"]
  },
  "dark": {
    "canvas": "#0C1017", "surface": "#0C1017", "ink": "#EDF0F5", "muted": "#8F99AA", "rule": "#222A37",
    "accent": "#9DB2FF", "good": "#6FDC9F", "bad": "#FF9E7A", "band": "#121824", "data": ["#EDF0F5", "#8F99AA", "#9DB2FF"]
  },
  "fonts": { "heading": "bricolage-condensed", "body": "newsreader", "figures": "bricolage-grotesque" },
  "radius": 0,
  "cards": "plain"
}
```

The mock-up's `--rule2` (field outlines) fails 3:1 in both modes (1.9:1 and 2.1:1). In the app those outlines are Ziffr's own controls, drawn by the Appearance, so the Theme needs no such colour. A Front page Appearance Design would need `#7A8494` (light) and `#5B6678` (dark).

## What the formats cannot express

**From the Survey mock-up:**

| In the mock-up | Why the format cannot express it | What happens instead |
|---|---|---|
| The "readings column beside one large cut" at the top of the dashboard, and the record entry with a 44 px figure | It is how one dashboard is arranged, not a look | A Grid arrangement, which a Dashboard Template in the Survey Pack can bring later. The big entry field comes from `fonts.figures` and `weights` in Ziffr's own **Record a value** |
| Geologica's sharpness axis (`SHRP` 0 for text, 100 for headings and figures) | Font settings are code-like and unbounded | Ziffr ships two font ids, `geologica` and `geologica-sharp` |
| Corner ticks drawn with a CSS mask | CSS | `frames: "ticks"`, drawn by Ziffr |
| Chart details: band dots, the "found" point, labels with a halo | They belong to Views | Views take `mark` and `markSoft` from the Theme. The halo is Ziffr's for every label |
| A different body weight in light and dark | Covered | `weights.light` and `weights.dark` |
| The Evening and Keyline looks | Not asked for | Same format later |

**From the Front page mock-up:**

| In the mock-up | Why the format cannot express it | What happens instead |
|---|---|---|
| The top bar with Front page / Metrics, search and chips, and the tabs at the bottom on a phone | Ziffr's own navigation, the same for every design | Left as it is in Ziffr |
| Bricolage Grotesque at 75 % width, a headline sized to its container and balanced over its lines | Font settings and CSS | The font id `bricolage-condensed`. Size and balance are Ziffr's renderer's, fixed for every Dashboard Design |
| Light headline weight in dark mode (650 by day, 520 by night) | The Theme has no weights | A renderer rule for every Theme: light text on dark is drawn one weight step lighter |
| Day / Night switch | It is the Appearance | The person's Appearance |
| The "Ask" block for an awaited value | It changes data | Ziffr's existing **Record a value**, for Submitters only |
| The rules panel | Ziffr's | **The rules behind the page**, always there |
| Serif for sentences, sans for figures and controls | Covered | Theme `body` (serif) and `figures` (sans); inside a Dashboard Design, labels and controls use the figures font |
| A frame around the dark chart | Detail | The Theme's `rule` around plots in dark, for every Theme |

## What Ziffr's renderer must build first

1. **Every colour of Ziffr's own screens comes from one token map.** Today's light, dark and High contrast sets become data in the same shape as `ziffr.appearance/0`, and Ziffr's own look is the first Appearance Design: "Ziffr". No screen may keep a colour of its own; a test lists those that do. This is the biggest piece of work, and its size is not known yet.
2. **The named choices:** `frames`, `buttons`, `navCurrent`, `density`, `brandDot`, `accentRing`, weights per mode, and the rule for thin figures.
3. **New fonts, self-hosted under the SIL Open Font License:** `geologica`, `geologica-sharp`, `bricolage-grotesque`, `bricolage-condensed` and `newsreader`, added to `FONT_IDS` with their licence files. Each loads only when a design uses it.
4. **A Theme with a designed dark block** (`/3`).
5. **The Edition** as pure core functions (Usual Change, Prominence, Placement and the sentence structures), and the Front page reading, with its places drawn by Ziffr.
6. **Sentences as structures, not strings.** Each sentence is kept as a pattern id with its values, such as `{ "pattern": "headline.rose", "metric": "…", "change": …, "value": … }`. It is written out in the reader's language when drawn. Ziffr has no translations yet, so this is the first catalogue of them: English, with plural and ordinal rules from `Intl`, and German second.

## The checker

- **One pure function per format** in `@ziffr/pack` (MIT): `checkAppearanceDesign` and `checkDashboardDesign`, in the same shape as `checkThemeFile`. The size and depth limits come first, then the schema, then what the schema cannot say: contrast, ΔE, "no card without an edge", the order of thresholds.
- **Each problem** keeps today's `path`, `line` and `message`, and gains:
  - `level`: `"refused"` or `"note"`. Only refusals stop the file.
  - `fix`: one sentence an assistant can act on without guessing. Where there is one, it gives the nearest value that passes.
- **Examples:**
  - `light.ruleStrong` (line 12): refused. "#8A949A has 2.6:1 on surface #E9EDF0; field outlines need 3:1." Fix: "use #6B757C or darker."
  - `light.accent` (line 13): refused. "#B7EE42 has 1.2:1 on surface; a button would not stand out." Fix: "set accentRing to true, or use an accent with 3:1, such as #397100."
  - `frames`: refused. "“box” is not one of card, hairline, ticks, rules." Fix: "for a 1 px edge use “hairline”."
  - `banner.min` (line 9): refused. "3 is below lead.min 4: a banner could go to a Metric that does not lead." Fix: "make banner.min at least 4, or null."
  - `dark.good`: note. "the same colour as accent; Ziffr adds ✓ and a word, so this is allowed."
- **The same check runs everywhere:** the CLI (`npx @ziffr/pack check survey.json`), the Pack checks, My Packs as a person pastes or uploads, and the MCP tool below. A file Ziffr accepts is one the kit accepts.
- **A summary without data:** for a passing file the checker also answers in words. For an Appearance Design it gives the contrast of every pair in both modes. For a Dashboard Design it lists the rules as the side panel will say them. That way the person and their assistant read what the file means before they try it.

## Trying a design

A **Try-out** is a design from the person's own Pack Draft, used on their own real screens, for them alone.

- **Where it starts:** in My Packs. A draft that holds an Appearance Design shows **Try on my screens**. One that holds a Dashboard Design shows **Try on my dashboards**, which adds that design to the dashboard's reading switch (**Grid / Read / Front page (trying)**) for this person on every dashboard they open.
- **It can be tried only if it passes the checker.** Notes are allowed.
- **The band:** while a Try-out runs, every screen shows a band at the top: "Trying “Survey” from your draft. Only you see this." with **Stop trying**. Ziffr draws the band in its own colours, which no design changes. It is a status landmark for screen readers, and at 320 px it takes one line and a 44 px button.
- **Kept with the person,** like the Appearance, so the first paint is right. A Try-out ends:
  - with **Stop trying**;
  - after 24 hours;
  - when the person signs out;
  - when the draft is deleted;
  - when the person may no longer have drafts.

  Editing the draft applies on the next page load.
- **Nothing changes for anyone else.** A Try-out writes nothing to a dashboard, the Workspace or anyone else. A Snapshot taken during it keeps the dashboard as it is, not the design. Emails, View Links, exports and other people's screens never see it.
- **Who can try:** Owners, Admins and Members, the people who may have Pack Drafts (spec 0073). Guests cannot. The demo keeps no drafts, so it has no Try-outs. A Practice Workspace may.
- **While the formats are experimental,** **Publish** in My Packs takes a draft that holds a `/0` file (decision 11), after its checks and with the warning under [experimental designs](#experimental-designs).

## Authoring with an assistant

Ziffr runs no model. It makes the person's own assistant good at this:

- **A reference generated from the schemas** on docs.ziffr.net, one page per format. Every field has its allowed values, default, limits and one plain sentence on what it changes. This is the "every setting described in detail" decision. The schema's `description` texts are the source, so the page and the checker never disagree.
- **Worked examples:** Survey and Front page, as above, plus two small ones (a calm light design; a Dashboard Design with briefs off and no banner). Each comes with the sentence a person might have said to get it.
- **A brief for an assistant:** **Ask your assistant** in My Packs copies a text to paste into any assistant. It covers:
  - what the person wants to make;
  - the schema's address;
  - the rules that matter: hex colours only, fonts only from the list, no words in a Dashboard Design;
  - "check it with the checker and fix every refusal before giving me the file".
- **MCP:**
  - `@ziffr/mcp` gains `check_design_file`. It runs `@ziffr/pack`'s checker on the person's computer, needs no key and sends nothing.
  - The schemas and examples become MCP resources. The hosted MCP server offers the same tool, running the same pure check.
  - No tool writes a Pack Draft: for now an assistant may not save one (decision 10), and spec 0073's rule that keeps every Access Key away from drafts stays. The assistant checks the file, and the person pastes or uploads it in My Packs.
- **Measuring the 80 %:** five plain descriptions, such as "a calm, warm look with dark green for good", each given to an assistant with the brief. It counts when each file passes within three rounds of checker messages and needs at most a fifth of its fields changed by hand (ticket 15).

## Security and visibility

- **Files are untrusted.**
  - The size and depth limits are checked before parsing.
  - Unknown fields are refused, and every value is an enum, a bounded number, a `#RRGGBB` colour or bounded plain text.
  - There is no CSS, selector, web address, font file, image or markup, and no text a Dashboard Design shows.
- **Defence in depth at drawing:** the renderer does not trust a stored design either. It reads colours as three numbers and writes them out again, so no string from a file ever reaches a style attribute. It maps font ids to Ziffr's own font files, and anything not in its tables means Ziffr's default.
- **Warnings cannot be disguised.** Ziffr's warning, error, Practice, trial, unchecked-file and Try-out colours cannot be set, and each is checked against the design's surfaces.
- **Nothing hidden, nothing extra.**
  - A Dashboard Design has no field that hides anything.
  - Its Edition is worked out per viewer, from the Metrics that viewer may see, so a hidden Metric never moves a placement, a rank, a count or a word.
  - No sentence counts or compares across Metrics beyond those the viewer sees. "The highest score this month" in the rules panel means among theirs.
  - A View Link draws only Grid and Read in this version ([open question 3](#open-questions)).
- **Snapshots never reword themselves.**
  - When a Snapshot of a dashboard read with a Dashboard Design is taken, Ziffr keeps the Edition: every scored Metric's Prominence, Placement and sentence structures, as worked out from all of the Snapshot's values.
  - A viewer sees the Snapshot's Edition without the Metrics they may not see now. The first stored story they may see then leads, with its stored headline. Nothing is worked out again.
  - A value corrected since keeps its old words and gets the Snapshot's usual "now: …" note.
- **A Try-out only reaches its person.** It reads only that person's own draft, and its state is kept with that person.
- **Threat model changes** (`docs/security/threat-model.md`):
  - Boundary 1 adds design files to "documents".
  - A new section, "Designs (spec 0074)", says the above, with its test: every token the renderer writes is parsed, and a guard test lists the screens that draw a colour of their own.
  - Edition visibility gets a database test, like the Snapshot rules.
  - Accepted risk: a design may look like another product. The Marketplace's review and the name check stand in, as for Pack names.

## Experimental designs

Others may publish `/0` designs from the start, and people are clearly warned that things might still change (decision 11). The safeguards are decided (decisions 12 to 16). The details under each, such as the wording and the length of the notice, are this spec's proposal:

- **The warning** (decision 12) is Ziffr's own words in Ziffr's own colours, which no design changes: "Experimental. The format of this design may still change. After an update of Ziffr it may look different or stop working, and Ziffr then shows its standard look."
- **Where it shows:** to the publisher at **Publish**, and to a person before they try a design, install its Pack or add it to themselves.
- **The mark** (decision 13): every Pack that holds a `/0` design is marked **Experimental** in the Marketplace, in the list and on the Pack page. Ziffr works the mark out from the file, so a publisher cannot leave it off.
- **The same checks** (decision 14): every check at **Publish** and in the Marketplace applies to `/0` as to any other format: contrast, the size and depth limits, unknown fields, and never hiding what a person must see. Experimental lowers no bar.
- **A design Ziffr can no longer read** (decision 15) gives way to the standard look, with one plain line: "This design no longer works with this version of Ziffr. You see the standard look." An Appearance Design falls back to "Ziffr", a Dashboard Design to Grid. It never breaks a dashboard or the app, and a Snapshot stays readable.
- **Notice of a format change** (decisions 16 and 17; the exception for fixes is decision 18): a change to a `/0` format is announced at least 14 days before the release that makes it. The release note and the format's reference page say what changes and what to do, and My Packs shows the publisher the same on a draft that holds the format. The checker then names each field to change. A Pack that uses the changed shape states that release as its `ziffr` minimum. A change that closes a security or visibility hole takes effect at once, with the same information.

## The Marketplace and older Ziffr

- **The listing** gains `types`, worked out from the file. Ziffr Cloud's closed Marketplace code shows it and filters by it. Its contract change ships with ticket 16.
- **Ziffr's two Packs,** Survey and Front page, are listed as soon as they work, marked **Experimental** while their formats are `/0` (decision 9).
- **Other publishers' designs** may be `/0` from the start (decision 11). The Marketplace takes them and checks them like any other file ([experimental designs](#experimental-designs)).
- **An older Ziffr** refuses unknown fields, so a `/5` Pack states its `ziffr` minimum, and the Marketplace offers a Pack only to an Installation at or above it. Ticket 16 checks that spec 0070's version rule already does this, and adds it if not.
- **Uninstalling or losing a design:**
  - A person whose chosen Appearance Design is no longer there falls back to "Ziffr".
  - A dashboard reading whose Dashboard Design is gone falls back to Grid, with one line saying so.
  - Snapshots keep their Edition.
- **From `/0` to `/1`:** the checker reads a `/0` file and says exactly what to change for `/1`. If nothing changed, that is only `format`.

## Tickets

Ordered so that something visible works early. Front page comes first (decision 19): it shows after ticket 7. Each ticket that changes a screen updates its user guide chapter, and each one that changes who sees what gets a security review.

| # | Ticket | Blocked by | Done when |
|---|---|---|---|
| 1 | Ship the five fonts (OFL, self-hosted, loaded only when used) and add them to `FONT_IDS` | none | They appear in the Theme editor; licence files present; no page loads a font it does not use |
| 2 | One token map for Ziffr's own screens; today's look as the built-in "Ziffr" Appearance Design; the named choices drawn | none | Screenshots of today's screens unchanged in light, dark and High contrast; a guard test lists screens with colours of their own, and the list is empty or each entry is ticketed |
| 3 | `ziffr.appearance/0` schema, checker with `level` and `fix` (as ticket 9 brings them), generated reference; `contents.appearances` in `ziffr.pack/5` | 2, 14 | The Survey file passes with its two notes; every refusal in the examples above comes out word for word |
| 4 | Try-out for an Appearance Design from a Pack Draft, in the Try-out ticket 10 builds; first paint right | 3, 10 | The warning shows before it starts; Survey tried at 390 and 320, light and dark; a second person sees nothing; a database test for "only its person" |
| 5 | Ziffr's Survey Pack: Appearance Design and `ziffr.theme/3` Theme | 1, 4, 6 | Survey looks like the mock-up in a browser check, except the gaps listed above |
| 6 | `ziffr.theme/3`: a designed `dark` block | none | A `/3` Theme draws its own dark colours; `/1` and `/2` files load unchanged |
| 7 | The Edition in the core (pure: Usual Change, Prominence, Placement, sentence structures), per viewer; Front page reading with the built-in defaults, tried from a switch only the Try-out shows | none | The mock-up's three months (good, bad, quiet) give its placements and sentences in a unit test; a database test shows a hidden Metric changes nothing |
| 8 | **The rules behind the page** side panel | 7 | Every number in it matches the Edition; only the viewer's Metrics |
| 9 | `ziffr.dashboard-design/0` schema, checker with `level` and `fix`, generated reference | 7 | The Front page file passes; the threshold-order refusals come out as written |
| 10 | The Try-out for a Dashboard Design from a Pack Draft: the Experimental warning, band, Stop trying, 24 hours, kept with the person; the reading switch on every dashboard, for that person | 9 | The warning shows before it starts; Front page tried on the demo-like dashboards of a Practice Workspace at 390 and 320; a second person sees nothing; a database test for "only its person" |
| 11 | Sentences as structures, and a catalogue: English, then German | 7 | Changing the language changes the words, not the placements; a Snapshot's sentences render in both |
| 12 | Snapshots keep their Edition; per viewer without hidden Metrics; "now: …" for corrected values | 7, 11 | Database tests: a Snapshot never re-scores; a viewer without the lead's Metric sees the next stored story lead |
| 13 | Ziffr's Front page Pack: Dashboard Design and `/3` Theme | 1, 6, 10 | Front page looks like the mock-up in a browser check, except the gaps listed above |
| 14 | `ziffr.pack/5` with `dashboardDesigns`; Pack Types worked out; Publish takes `/0` with every publish check and the Experimental warning; the threat model's section on designs; security review | 9 | A `/4` Pack loads unchanged; a `/5` Pack states its `ziffr` minimum; a `/0` design that fails a check is refused as any other; the publisher sees the warning |
| 15 | Authoring: worked examples, the assistant brief and **Ask your assistant**, `check_design_file` in both MCP servers, MCP resources | 3, 9 | The five-description test from [Authoring with an assistant](#authoring-with-an-assistant) passes |
| 16 | Marketplace: takes and checks `/0` files, from Ziffr and other publishers; the **Experimental** mark; `types` in the listing and the **What it adds** filter; the version rule checked or added | 14, 17 | An older Installation is not offered a `/5` Pack; a `/0` Pack that fails a check is not listed; every listed `/0` Pack is marked Experimental; each of Survey and Front page is listed as soon as it works, and the filter finds it |
| 17 | Using a design for real: **Design** in Your settings, which a person adds for themselves with no Owner or Admin approval; a Dashboard Design from an installed Pack in the reading switch beside Grid and Read, picked by each viewer; the Experimental warning before installing or adding; the fallback for a design Ziffr cannot read. Two halves, each shipped on its own: the reading switch with Front page, **Design** with Survey | 14, and 5 or 13 | Grid stays the default; a viewer's pick changes nothing for others; a person's Appearance Design follows them; the warning shows first; a test with an unreadable stored design shows the standard look and the plain line, and nothing breaks; Survey does not wait for Front page, nor the other way round |
| 18 | From `/0` to `/1`: formats frozen, the checker explains the change, threat model and glossary final | 16, 17, owner's go | Publish accepts `/1`; a `/0` file gets the message saying what to change |

That is 18 tickets. **Front page needs 1, 6, 7, 8, 9, 10, 11, 12, 13, 14, 17 (its half) and 16**, none of which waits for 2 or 3. It can be tried after 10. Survey follows with 2, 3, 4, 5, 15 and the other half of 17.

## Open questions

1. **May an Installation Admin switch off Appearance Designs for the Installation?** **Recommendation:** yes. A person still needs no Owner or Admin to choose one (decision 6).
2. **May a dashboard's owner or an Editor set its default reading?** **Recommendation:** later, not in this spec. Grid stays the default (decision 7).
3. **Front page on View Links and in Snapshots shown outside the Workspace?** **Recommendation:** not in this spec. View Links keep Grid and Read, which avoids a second per-viewer question for a link that has no viewer.
4. **Are values awaiting Approval scored?** **Recommendation:** no. They stand in the table with their mark, so no headline puts an unapproved number at the top.
5. **Colours only as hex?** The mock-ups are written in oklch. **Recommendation:** hex only in `/0`: it is one rule, easy to check and well known to assistants. The reference says how to convert.
6. **Which second language?** **Recommendation:** German, after English, since the team and the first customers read it.

## Words for the glossary

New, to add when the first ticket lands:

- **Appearance Design:** a look for Ziffr's own screens written as a file: a light and a dark colour set, fonts Ziffr ships and named choices of Ziffr's renderer. A person chooses one for themselves under Design in Your settings, with no Owner or Admin approval, and it follows them; their Appearance then picks its light or dark set. It never changes High contrast, a Theme, or anything sent or shown outside the app. _Avoid_: skin, app theme, CSS theme, look (as a name).
- **Dashboard Design:** a way of reading a dashboard besides Grid and Read, which each viewer picks for themselves, written as a file: the rules that score its Metrics, the places they go to, and the charts each place draws. Its words are Ziffr's sentence patterns, never the file's. _Avoid_: layout, page template, front page (as the general name; Front page is one Dashboard Design).
- **Edition:** what a Dashboard Design shows for one period and one viewer, worked out from the values that viewer may see. A Snapshot keeps its Edition as taken. _Avoid_: issue, version.
- **Usual Change:** the median of a Metric's absolute changes between consecutive periods over a set number of periods. Not an Unusual Value. _Avoid_: volatility, typical deviation.
- **Prominence:** how far a Metric stands out in an Edition, by its Dashboard Design's rules. _Avoid_: score (in the UI), importance, news value.
- **Placement:** where an Edition puts a Metric: lead, story, brief, table or awaited. _Avoid_: slot, position (both taken), rank.
- **Pack Type:** what a Pack adds, as the Marketplace shows it (content, Theme, Appearance Design, Dashboard Design), worked out from its contents. _Avoid_: category, kind (`PackKind` in the code is the kind of item).
- **Try-out:** a design from a person's own Pack Draft used on their own screens, for them alone, marked by a band with **Stop trying**. _Avoid_: preview mode, sandbox, beta, playground.
- **Experimental Format:** a format version ending in `/0`, which may change without old files being converted. It is read in Try-outs and in Packs, which are marked **Experimental**; anyone may publish one.

Changed: **Pack** (it may hold Appearance Designs and Dashboard Designs), **Theme** (a file may carry a designed dark variant), **Dashboard** (it reads in Grid, Read or a Dashboard Design), **Appearance** (it works with the chosen Appearance Design).
