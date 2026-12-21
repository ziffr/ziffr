# Writing a Showcase File

A **Showcase File** describes one made-up Organisation: its Workspaces, people, Metrics with generated numbers, Dashboards, Decks, Offers, Themes and the history of how its work went. It is a folder with no code. The **Showcase Runner** reads it and builds the whole thing in one Installation, so a sales person, a consultant or a documentation writer can show a business that looks lived in, with no real data anywhere.

This guide is for people and for language models that write such files. Given this guide, `packages/showcase/schema/showcase.schema.json` and one of the four examples, you can write a valid file.

To build a file on a Showcase service with a Showcase Key, and hand a prospect an Access Word, read [Running Showcases with a Showcase Key](showcase-service.md). To run such a service on your own Installation, read [Running a Showcase service yourself](showcase-self-hosted.md).

The format `ziffr.showcase/1`, its schema and its tools are MIT licensed. **The files you write are yours.** A consultant keeps their own work: the file is plain text, protected by the licence you put in its `meta` block and by keeping it in a private repository.

## Start with the interview

Most people have no finished brief, and that is fine. Start with questions instead: 15 topics (the business, the key numbers, numbers worked out from others, who reports them, how and when each number arrives, who sees what, reminders, alerts, approvals, dashboards, the story, the look, the connections), asked one question at a time, with "topic 3 of 15" to show where you are. A vague answer gets at most three follow-ups (another angle, an easier choice, then the exits: not decided, postponed, waiting on someone, or a default for now); it never becomes a long loop. Each has a suggested answer for a fund, a manufacturer, a regulated plant or a small rescue service, so the answer can be "yes".

- With Claude: say "interview me" and open the folder. Claude goes through 15 topics and proposes an answer for each as a short card, which you accept or correct (in Claude Code with buttons), pushes back on a vague answer ("what range is normal for OEE, and what would a bad month look like?"), and reads pasted research text (a website, call notes) to fill in what it can. It plays the brief back in about ten lines and writes `brief.md` only after you confirm. The file `showcase.json` comes after that.
- Away from the keyboard: at any point say "give me the rest as a file". Claude makes one HTML file, the Interview Form, with what is agreed and the open questions. Open it in a browser (no internet needed) or print it, answer, press "Save my answers" and send that text file back, in the same chat or a new one. What you leave blank stays open, and nothing is built before you confirm the read-back. In Claude Code the file comes from `pnpm showcase interview-form <data.json>`.
- Without Claude: `pnpm showcase new my-showcase --interview` adds `brief-interview.md`, the same questions as a checklist to answer by hand. `pnpm showcase questions` prints them (`--json` for a program).

The brief ends as numbered requirements (R1, R2, each must, should or nice, read back and confirmed) and numbered open questions (O1, O2, each with a reason, an owner, an optional date and the assumption the file uses meanwhile, marked as a guess). The file repeats them in its `brief` block with a coverage map: each requirement points at the place in the file that builds it, or names a gap the format cannot express. `check` fails for a requirement with no result and never for an open question; in a file with a `brief` it warns about a Metric whose arrival (channel and schedule) is not stated. It does not compare a plain ratio's values with its inputs, so make margins, rates and totals Derived or Total Metrics.

For the look, Claude looks up the company's own site (the tools never fetch anything), shows the colours, fonts and logo it found, builds only after you agree, and saves the logo into the folder. A Showcase that carries a real company's trademark stays private behind its Access Word.

Everything stays made up: no real people, companies or figures, and every address ends in `.invalid`.

## The folder

```text
my-showcase/
  showcase.json   the file (JSON; comments are allowed)
  brief.md        what the Showcase must show, in plain words, written first
  logo/           PNG or JPEG logos that Themes name (each at most 150 KB)
```

- `showcase.json` holds no code and no secrets. Every email address ends in `.invalid`, so nothing can ever be sent to it.
- `brief.md` is for people. It says who the company is, who its people are, what the numbers show and what the story is. Write it before the file and check the file against it.
- The folder is made to live in a git repository and to be changed again and again. Running it again rebuilds only a Workspace whose content changed; `verify` names every difference between the folder and what is built.

### Comments and the `meta` block

A `//` line comment and a `/* */` block comment are ignored, wherever whitespace may stand. A comment sign inside a text stays text. Trailing commas are not allowed. Line numbers in mistakes stay true after comments.

The optional `meta` block names the file for people and is ignored by the Runner:

```json
"meta": { "name": "Alder Group", "version": "1.2", "author": "Example Consulting", "licence": "Proprietary", "note": "Used in the March pitch." }
```

`pnpm showcase explain` and `pnpm showcase run` print its name, version and licence.

Comments carry the reasons. Every choice that is not obvious has a one-line "why" comment tied to the brief: a workaround for a limit of the format (`// WhatsApp is not a stored channel yet; Telegram stands in`), a story hook (`// brief: the moulding plant is the problem child`), a number choice (seed, range, seasonality, the bad month and the question it came from), a structure choice (why an Offer exists, why a person is a Guest, why an Approver has a Stand-in), and, at the top of each Workspace, a pointer to the brief section it implements. Comments never change what the file means; the four examples carry them.

### The handover document

The file and its comments are internal. The customer gets a second document, rendered from the checked file:

```
pnpm showcase handover my-showcase
```

It writes `my-showcase/handover.md`: what the customer is looking at (a made-up company in their sector, with a note on every section that everything is invented), how to look around (each person with their role and what they see; a guided tour of 5 to 8 steps when the file has a `meta.tour` list, written for the customer), where each Metric's value would come from in their own company, what setting up the real Ziffr involves, next steps, and the author and licence from `meta`. It reads only the file, never `brief.md`; it never prints a seed, a comment, `meta.note` or the workarounds, so read it once before it goes out. The sign-in links are not in it: a person makes them with `pnpm showcase run` and sends them with the document.

For the page to print or send as a PDF, `pnpm showcase handover my-showcase --html --base https://showcase.ziffr.net > summary.html` writes one standalone page in the customer's Theme. Each "Change this" link opens a real screen on the address you give (it must be an https address with no path; without `--base` the links point to a placeholder that opens nothing). The charts use the file's own numbers, built the same way as the Showcase. Open the page in a browser and choose Print, Save as PDF.

## The order to write a file in

Work from the outside in. Run `pnpm showcase check <folder>` after each step; it lists every mistake at once with its line and a way to fix it.

1. **The brief.** Who they are, the Workspaces, the people, the numbers that matter, the story, the look, the connections.
2. **The Organisation and its Theme.** `organisation.name`, a `themes` entry with a colour, a font set and a logo.
3. **One Workspace.** `slug`, `name`, `industry`, `country`, `currency`, `timeZone`, `theme`.
4. **People.** Each has an `id` (used everywhere else), a made-up name, an `.invalid` address and a `role`. An address belongs to one person in one Workspace: a person who is in several Workspaces gets an address for each, such as `ceo.fund@name.invalid` and `ceo.ops@name.invalid`. Say how they answer with `source` or a `mix`.
5. **Metrics.** Take names from the Metric Catalog when one fits (`key`); otherwise declare `unit`, `aggregation`, `shape`, `from` and `to`. Add `owner`, Targets and projections where the story needs them.
6. **Dashboards and Decks** from a template of a Pack or from declared widgets.
7. **Sharing.** Say nothing and every person sees what is theirs; write `shares` only for the exceptions.
8. **Offers** between Workspaces, when one Workspace shows another's numbers.
9. **Work and history:** Workflows, Stand-ins, Alerts, and `history` (Prompts, Approvals, comment threads).
10. **More Workspaces** with a `forEach` loop when they share one shape.
11. **Connections** a person must make by hand, written as intent.

`pnpm showcase vocabulary` prints every closed list (shapes, units, roles, Pack names, templates, channels, fonts, colours of the standard Themes and more). Copy a word from there; do not invent one.

## Field reference

Every field of the file, generated from the schema. A test fails when this block drifts from the code. A field's description is the schema's own; the full lists of words are in `pnpm showcase vocabulary`.

<!-- generated:showcase-fields -->
#### The file

| Field | Holds | What it means |
| --- | --- | --- |
| `format` | exactly `ziffr.showcase/1`; required | Always ziffr.showcase/1. |
| `meta` | object | Who made the file, its version and licence. The Runner ignores it; `explain`, `run` and `doctor` print it. See `meta`. |
| `brief` | object | The confirmed requirements and open questions of the brief, and where the file covers each. The Runner ignores it; `check` refuses a requirement the map leaves uncovered. See `brief`. |
| `proposal` | object | The key numbers the interview proposed, each with a number. The handover document never prints it. See `proposal`. |
| `mode` | exactly `showcase` | Only showcase (made-up people and numbers) exists for now. |
| `organisation` | object; required | The one Organisation whose Workspaces the file makes. See `organisation`. |
| `themes` | list of objects, at most 50 items | Looks that Workspaces may use. See `themes[]`. |
| `workspaces` | list of objects, 1 to 50 items; required | The Workspaces, each written out or made by a loop. |

#### `meta`

Who made the file, its version and licence. The Runner ignores it; `explain`, `run` and `doctor` print it.

| Field | Holds | What it means |
| --- | --- | --- |
| `name` | text, 1 to 80 characters | What this file is called, for people. |
| `version` | text, 1 to 32 characters | Your own version of the file, such as 1.2. Any scheme; only a label. |
| `label` | text, 1 to 80 characters | A short name for this state of the file, such as Orion fund, second round. Shown next to the commit; changes nothing that is built. |
| `author` | text, 1 to 80 characters | Who wrote it: a person or a firm. |
| `licence` | text, 1 to 80 characters | The licence of this file, such as Proprietary or CC-BY-4.0. The file is the author's own. |
| `note` | text, 1 to 280 characters | A word to whoever opens the file. |
| `tour` | list of objects, 5 to 8 items | The guided tour of the handover document: 5 to 8 steps written for the customer. Printed by `showcase handover`; never put sales intent in it. See `meta.tour[]`. |

#### `meta.tour[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `title` | text, 1 to 80 characters; required | The step's heading, such as Open the Group dashboard. |
| `text` | text, 1 to 280 characters; required | What to do and what to notice, in plain words. |

#### `brief`

The confirmed requirements and open questions of the brief, and where the file covers each. The Runner ignores it; `check` refuses a requirement the map leaves uncovered.

| Field | Holds | What it means |
| --- | --- | --- |
| `version` | exactly `1`; required | The version of this block; 1. |
| `requirements` | list of objects, at most 150 items | The numbered requirements the person confirmed. See `brief.requirements[]`. |
| `openQuestions` | list of objects, at most 100 items | The numbered open questions, each with the guess used meanwhile. See `brief.openQuestions[]`. |
| `coverage` | list of objects, at most 250 items | The coverage map: every requirement has a line with results or a named gap; an open question has one naming its assumption. See `brief.coverage[]`. |

#### `brief.requirements[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `id` | text, matching `^R[1-9][0-9]{0,2}$`; required | R1, R2, ...: its number in the brief, never reused. |
| `text` | text, 1 to 280 characters; required | What must be so, in one plain sentence the person confirmed. |
| `level` | one of `must`, `should`, `nice`; required | must, should or nice. |
| `topic` | text, matching `^[a-z][a-z0-9-]{0,39}$` | The brief topic it came from, such as arrival or alerts. |

#### `brief.openQuestions[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `id` | text, matching `^O[1-9][0-9]{0,2}$`; required | O1, O2, ...: its number in the brief, never reused. |
| `text` | text, 1 to 280 characters; required | The question that is still open. |
| `reason` | one of `unclear`, `postponed`, `waiting-on-someone`, `decided-later`; required | Why it is open: unclear, postponed, waiting-on-someone or decided-later. |
| `owner` | text, 1 to 80 characters | Who must answer it, a person or a role. |
| `date` | text, matching `^\d{4}-\d{2}-\d{2}$` | By when it is to be answered. |
| `assumption` | text, 1 to 280 characters | The guess the file uses until it is answered. A guess, never a fact. |
| `topic` | text, matching `^[a-z][a-z0-9-]{0,39}$` | The brief topic it came from. |

#### `brief.coverage[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `ref` | text, matching `^[RO][1-9][0-9]{0,2}$`; required | The requirement (R1) or open question (O1) this line covers. |
| `results` | list of texts, 1 to 10 items | Where in the file it is built: places such as workspaces[0].metrics[2]. Each must exist. |
| `gap` | text, 1 to 280 characters | Instead of results: what the format cannot express yet, and why. Named, never hidden. |

#### `proposal`

The key numbers the interview proposed, each with a number. The handover document never prints it.

| Field | Holds | What it means |
| --- | --- | --- |
| `industry` | one of 18 words, such as `saas`, `ecommerce`, `retail`, `wholesale`, `manufacturing`, `construction`, `real_estate`, `professional_services` (`pnpm showcase vocabulary` lists all); required | The industry the proposal was made for. |
| `useType` | one of `company-dashboard`, `team-monitoring`, `project`, `personal`, `portfolio`, `other`; required | What the Showcase is for. |
| `kpis` | list of objects, 1 to 200 items; required | The key numbers you proposed, including those the person dropped or changed. See `proposal.kpis[]`. |

#### `proposal.kpis[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `n` | whole number, 1 to 999; required | The reference number; never reused. A Metric built from it names it in `proposed`. |
| `name` | text, 1 to 80 characters; required | The name as proposed, without company or people names. |
| `unit` | one of `number`, `currency`, `percent`, `days`, `months`, `hours`, `multiple`, `people`; required | The unit as proposed. |
| `polarity` | one of `higher`, `lower`, `target`; required | Whether higher, lower or a target is good. |

#### `organisation`

The one Organisation whose Workspaces the file makes.

| Field | Holds | What it means |
| --- | --- | --- |
| `name` | text, 1 to 80 characters; required | The made-up Organisation's name. |

#### `themes[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `name` | text, 1 to 80 characters; required | The Theme's name; a Workspace's `theme` refers to it. |
| `base` | one of `ziffr-light`, `ziffr-dark`, `tokyo`, `paris`, `oslo`, `print`, `survey` | A Theme Ziffr delivers to start from. Default ziffr-light. |
| `colors` | object | Colours as six hex digits. Any you leave out come from `base`. See `themes[].colors`. |
| `fontSet` | one of `plex`, `franklin`, `inter`, `editorial`, `office`, `classic`, `survey`, `front-page` | Three fonts at once. Not with `fonts`. |
| `fonts` | object | Three fonts, one by one. Not with `fontSet`. See `themes[].fonts`. |
| `logo` | text, matching `^logo\/[a-z0-9][a-z0-9._-]{0,60}\.(png\|jpe?g)$` | A PNG or JPEG of at most 150 KB. |

#### `themes[].colors`

Colours as six hex digits. Any you leave out come from `base`.

| Field | Holds | What it means |
| --- | --- | --- |
| `accent` | text, matching `^#[0-9a-fA-F]{6}$` | The main colour: buttons, links, the first data colour. |
| `canvas` | text, matching `^#[0-9a-fA-F]{6}$` | The page background. |
| `surface` | text, matching `^#[0-9a-fA-F]{6}$` | Cards and panels. |
| `ink` | text, matching `^#[0-9a-fA-F]{6}$` | Text. |
| `muted` | text, matching `^#[0-9a-fA-F]{6}$` | Quieter text and lines. |
| `good` | text, matching `^#[0-9a-fA-F]{6}$` | A number moving the right way. |
| `bad` | text, matching `^#[0-9a-fA-F]{6}$` | A number moving the wrong way. |

#### `themes[].fonts`

Three fonts, one by one. Not with `fontSet`.

| Field | Holds | What it means |
| --- | --- | --- |
| `heading` | one of 15 words, such as `general-sans`, `inter`, `ibm-plex-sans`, `libre-franklin`, `source-serif`, `playfair`, `georgia`, `arial` (`pnpm showcase vocabulary` lists all); required | The font of headings. |
| `body` | one of 15 words, such as `general-sans`, `inter`, `ibm-plex-sans`, `libre-franklin`, `source-serif`, `playfair`, `georgia`, `arial` (`pnpm showcase vocabulary` lists all); required | The font of text. |
| `figures` | one of 15 words, such as `general-sans`, `inter`, `ibm-plex-sans`, `libre-franklin`, `source-serif`, `playfair`, `georgia`, `arial` (`pnpm showcase vocabulary` lists all); required | The font of numbers. |

#### `workspaces[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `slug` | text, at least 2 characters, matching `^[a-z][a-z0-9-]{0,39}$`; required | The Workspace's short name in the file; Offers and Shares refer to it. |
| `name` | text, 1 to 80 characters; required | The Workspace's name. |
| `industry` | one of 18 words, such as `saas`, `ecommerce`, `retail`, `wholesale`, `manufacturing`, `construction`, `real_estate`, `professional_services` (`pnpm showcase vocabulary` lists all) | Default other. |
| `country` | one of 249 words, such as `AD`, `AE`, `AF`, `AG`, `AI`, `AL`, `AM`, `AO` (`pnpm showcase vocabulary` lists all) | Default US. |
| `currency` | one of 20 words, such as `EUR`, `USD`, `GBP`, `CHF`, `SEK`, `NOK`, `DKK`, `PLN` (`pnpm showcase vocabulary` lists all) | Default USD. |
| `numberStyle` | one of `1,234.5`, `1.234,5`, `1 234,5`, `1'234.5` | Default 1,234.5. |
| `timeZone` | text, 1 to 40 characters | An IANA time zone such as Europe/Berlin. Default UTC. |
| `yearStart` | whole number, 1 to 12 | The month the year starts in. Default 1. |
| `theme` | text, 1 to 80 characters | The name of one of this file's Themes, or a standard Theme. Default ziffr-light. |
| `people` | list of objects, at most 200 items | Default: a generated cast with plain role names. See `workspaces[].people[]`. |
| `groups` | list of objects, at most 50 items | Groups of people that Shares may name. See `workspaces[].groups[]`. |
| `metrics` | list of objects, 1 to 200 items; required | The Workspace's Metrics. See `workspaces[].metrics[]`. |
| `dashboards` | list of objects, at most 50 items | Dashboards. See `workspaces[].dashboards[]`. |
| `decks` | list of objects, at most 50 items | Decks. See `workspaces[].decks[]`. |
| `shares` | list of objects, at most 5000 items | Who sees what. Leave it out and everything is shared as viewer with every person of `people` except its owner; write `[]` to share nothing. See `workspaces[].shares[]`. |
| `offers` | list of objects, at most 200 items | Metrics this Workspace offers to others of the Organisation. See `workspaces[].offers[]`. |
| `acceptsOffers` | true or false | Whether this Workspace takes Offers from the others. Default false. |
| `connectors` | list of objects, at most 10 items | Connections a person must make by hand afterwards. Intent only: nothing is built or connected. See `workspaces[].connectors[]`. |
| `packs` | list of objects, at most 5 items | Packs of Ziffr's own to install, as a person would from the Packs page. See `workspaces[].packs[]`. |
| `feeds` | list of objects, at most 5 items | Simulated Feeds: configured, with no key; nothing can post to them. See `workspaces[].feeds[]`. |
| `workflows` | list of objects, at most 20 items | Workflows made-up people follow. Nothing is started: no Approval, no message. See `workspaces[].workflows[]`. |
| `standIns` | list of objects, at most 50 items | Stand-ins covering a submitter who is away. See `workspaces[].standIns[]`. |
| `alerts` | list of objects, at most 100 items | Alerts on Metrics. Anything they would send stays in the Outbox. See `workspaces[].alerts[]`. |
| `history` | object | What happened before, as records. See `workspaces[].history`. |

#### `workspaces[].people[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `id` | text, matching `^[a-z][a-z0-9-]{0,39}$`; required | Your own short name for the person, used by Groups. |
| `name` | text, 1 to 80 characters; required | The person's made-up name. |
| `email` | text, at most 120 characters, matching `^[a-z0-9._+-]+@[a-z0-9.-]+\.invalid$`; required | A made-up address that ends in .invalid, which can never be routed. |
| `role` | one of `owner`, `admin`, `member`, `guest`; required | The Workspace Role in this Workspace. |
| `source` | one of `slack`, `mail`, `web_form`, `api`, `telegram`, `teams`, `import` | The channel this person's values arrive by. Default: the Metric's `source`, else web_form. |
| `mix` | list of objects, 1 to 7 items | A mix of channels for this person's generated values, such as 70% mail and 30% slack; the percents add up to 100. Drawn from the seed, so the same file gives the same mix. See `workspaces[].people[].mix[]`. |

#### `workspaces[].people[].mix[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `source` | one of `slack`, `mail`, `web_form`, `api`, `telegram`, `teams`, `import`; required | A channel. |
| `percent` | whole number, 1 to 100; required | Its share of this person's values, in percent. |

#### `workspaces[].groups[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `name` | text, 1 to 80 characters; required | The Group's name; Shares refer to it. |
| `members` | list of texts, 1 to 200 items; required | People ids. |

#### `workspaces[].metrics[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `id` | text, matching `^[a-z][a-z0-9-]{0,39}$`; required | Your own short name for the Metric in this Workspace; offers, dashboards and connectors refer to it. |
| `key` | one of 163 words, such as `absence-rate`, `active-contributors`, `aov`, `api-calls`, `arpa`, `arr`, `attendance`, `attrition-rate` (`pnpm showcase vocabulary` lists all) | A Metric Catalog key. Leave it out to declare the Metric yourself with a name. |
| `pack` | one of 14 words, such as `ziffr/agency`, `ziffr/board-meeting`, `ziffr/customer-support`, `ziffr/finance`, `ziffr/fulfilment`, `ziffr/github-repository`, `ziffr/online-shop`, `ziffr/people` (`pnpm showcase vocabulary` lists all) | The Pack whose Catalog entry `key` names, when several Packs have that key. |
| `name` | text, 1 to 80 characters | Required for a declared Metric; for a Catalog Metric it replaces the Catalog's name. |
| `unit` | one of `number`, `currency`, `percent`, `days`, `months`, `hours`, `multiple`, `people` | Declared Metrics only. Default number. |
| `period` | one of `day`, `week`, `month`, `quarter`, `year` | Declared Metrics only. Default month. |
| `polarity` | one of `higher`, `lower`, `target` | Declared Metrics only. Default higher. |
| `aggregation` | one of `sum`, `average`, `last`, `none` | Declared Metrics only. Default last. |
| `formula` | text, 1 to 400 characters | Declared Metrics only: a Derived formula, read whole by Ziffr's own parser when the Showcase is built. The only formula a file may hold. It names Metrics of this Workspace as `{id}`; a number another Workspace offers to this one, with `allowCalculations` on its Offer, as `{<workspace-slug>/<metric-id>}`. Such a calculated Metric takes no values, targets, tags or people of its own, and is not drawn or shared in the file yet. |
| `shape` | one of `steady-growth`, `fast-growth`, `seasonal`, `volatile`, `flat`, `declining`, `recovering` | How the made-up numbers move. Default steady-growth. Not with `values`. |
| `level` | number, -1000000000000 to 1000000000000 | About where the numbers sit. Not with `from` and `to`. |
| `from` | number, -1000000000000 to 1000000000000 | Where the numbers start. With `to`. |
| `to` | number, -1000000000000 to 1000000000000 | Where the numbers end up. With `from`. |
| `periods` | whole number, 1 to 120 | How many periods of numbers, the newest being today's. Default 24. |
| `seed` | whole number, 0 to 2147483647 | Changes the made-up numbers; the same file with the same seed gives the same numbers every time. |
| `values` | list of numbers, 1 to 120 items | Literal values, oldest first, the last being the newest period. Instead of `shape`. |
| `owner` | text, matching `^[a-z][a-z0-9-]{0,39}$` | The id of the person who owns it. Default: the first Owner or Admin of `people`. |
| `source` | one of `slack`, `mail`, `web_form`, `api`, `telegram`, `teams`, `import` | The channel this Metric's values arrive by. Default web_form. |
| `submittedBy` | text, 1 to 80 characters | Who sent the values: a person's id, or a name from outside the Workspace. |
| `enteredBy` | text, matching `^[a-z][a-z0-9-]{0,39}$` | The id of a person who entered the values for the submitter. Must differ from the submitter. |
| `late` | whole number, 0 to 100 | The percent of values recorded late, a week or two after the period ended. Default 0. |
| `points` | list of objects, at most 120 items | Changes to single values: a corrected number, another channel, another submitter, a recording date or a note. See `workspaces[].metrics[].points[]`. |
| `targets` | list of objects, at most 120 items | A target for the period at that position (0 is the oldest period). See `workspaces[].metrics[].targets[]`. |
| `projections` | list of objects, at most 120 items | A projection for the period at that position; may lie after the newest value. See `workspaces[].metrics[].projections[]`. |
| `tags` | list of texts, at most 12 items | Tags, such as Region or Stage. |
| `otherNames` | list of texts, at most 10 items | Other Names the Metric is known by. |
| `allowedMin` | number, -1000000000000 to 1000000000000 | The lowest value the Metric can hold (its allowed range). Leave it out when you do not know it. Not above `allowedMax`. A Total or a Derived Metric takes no range: it is left out when the Showcase is built, and so is one the Metric's own `targets` lie outside of. |
| `allowedMax` | number, -1000000000000 to 1000000000000 | The highest value the Metric can hold (its allowed range), such as 100 for a share in percent. Leave it out when you do not know it. |
| `totalOf` | list of texts, 1 to 50 items | Makes this a Total of those Metrics (ids of plain Metrics of one period, unit and aggregation). It has no values of its own. |
| `submitters` | list of texts, at most 100 items | People who fill this Metric in, by id. Nothing is sent to them: no Prompt is started. |
| `proposed` | whole number, 1 to 999 | The number `n` of the key number in the file's `proposal` that this Metric was built from. Keep it when the person renames or changes the Metric; leave it out for one they added. |
| `workflow` | text, matching `^[a-z][a-z0-9-]{0,39}$` | The id of one of the Workspace's `workflows` the Metric goes through. Values already in count as through it: no Approval is started. |

#### `workspaces[].metrics[].points[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `at` | whole number, 0 to 119; required | The position of the period: 0 is the oldest. |
| `value` | number, -1000000000000 to 1000000000000 | A corrected number for this period. |
| `source` | one of `slack`, `mail`, `web_form`, `api`, `telegram`, `teams`, `import` | The channel this value arrived by. |
| `submittedBy` | text, 1 to 80 characters | Who sent this value: a person's id, or a name from outside the Workspace. |
| `enteredBy` | text, matching `^[a-z][a-z0-9-]{0,39}$` | The id of a person who entered this value for the submitter. |
| `recordedAt` | text, matching `^\d{4}-\d{2}-\d{2}$` | The day it was recorded. |
| `note` | text, 1 to 280 characters | A note on this value. |

#### `workspaces[].metrics[].targets[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `at` | whole number, 0 to 119; required | The position of the period: 0 is the oldest. |
| `value` | number, -1000000000000 to 1000000000000; required | The target. |

#### `workspaces[].metrics[].projections[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `at` | whole number, 0 to 144; required | The position of the period: 0 is the oldest. |
| `value` | number, -1000000000000 to 1000000000000; required | The projected number. |

#### `workspaces[].dashboards[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `name` | text, 1 to 80 characters; required | The Dashboard's name; Shares refer to it. |
| `template` | one of 16 words, such as `agency-monthly`, `finance-monthly`, `forecast-weekly`, `github-builds-health`, `github-code-issues-pull-requests`, `github-overview`, `github-popularity-traffic-releases`, `operations-weekly` (`pnpm showcase vocabulary` lists all) | A Dashboard Template name. Either this or `widgets`. |
| `widgets` | list of objects, 1 to 24 items | The widgets of a declared Dashboard, each showing one Metric. See `workspaces[].dashboards[].widgets[]`. |
| `owner` | text, matching `^[a-z][a-z0-9-]{0,39}$` | The id of the person who owns it. Without one, the Workspace's Owner does. An owner who is a member or guest must see the Metrics on it. |

#### `workspaces[].dashboards[].widgets[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `metric` |  | A Metric id of this Workspace, or an offered reference `<workspace-slug>/<metric-id>` for a Metric another Workspace offers to this one. Instead of `metrics`. |
| `metrics` | list of objects, 1 to 12 items | Several Metrics for a view of several series (at most 12): ids of this Workspace or offered references. Instead of `metric`. |
| `view` | one of 28 words, such as `number`, `big-number`, `line`, `bars`, `gauge`, `table`, `forecast`, `correlation` (`pnpm showcase vocabulary` lists all) | Default number. A widget with an offered reference must use a view that can draw an offered Metric. |

#### `workspaces[].decks[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `name` | text, 1 to 80 characters; required | The Deck's name; Shares refer to it. |
| `template` | one of 14 words, such as `board-meeting-slides`, `forecast-meeting-deck`, `forecast-meeting-slides`, `month-end-report`, `monthly-business-review`, `monthly-people-report`, `monthly-report`, `monthly-sales-review` (`pnpm showcase vocabulary` lists all) | A Deck Template name. Either this or `widgets`. |
| `widgets` | list of objects, 1 to 24 items | The widgets of a declared Deck, each showing one Metric. See `workspaces[].decks[].widgets[]`. |
| `owner` | text, matching `^[a-z][a-z0-9-]{0,39}$` | The id of the person who owns it. Without one, the Workspace's Owner does. |

#### `workspaces[].decks[].widgets[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `metric` |  | A Metric id of this Workspace, or an offered reference `<workspace-slug>/<metric-id>` for a Metric another Workspace offers to this one. Instead of `metrics`. |
| `metrics` | list of objects, 1 to 12 items | Several Metrics for a view of several series (at most 12): ids of this Workspace or offered references. Instead of `metric`. |
| `view` | one of 28 words, such as `number`, `big-number`, `line`, `bars`, `gauge`, `table`, `forecast`, `correlation` (`pnpm showcase vocabulary` lists all) | Default number. A widget with an offered reference must use a view that can draw an offered Metric. |

#### `workspaces[].shares[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `metric` | text, matching `^[a-z][a-z0-9-]{0,39}$` | A Metric id of this Workspace. |
| `dashboard` | text, 1 to 80 characters | A Dashboard's name. |
| `deck` | text, 1 to 80 characters | A Deck's name. |
| `person` | text, matching `^[a-z][a-z0-9-]{0,39}$` | A person's id. |
| `group` | text, 1 to 80 characters | A Group's name. |
| `role` | one of `viewer`, `editor` | Default viewer. |

#### `workspaces[].offers[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `metrics` | list of texts, 1 to 200 items; required | Metric ids of this Workspace. |
| `to` | list of texts, 1 to 50 items; required | Workspace slugs; each must accept Offers. |
| `allowCalculations` | true or false | Whether the receiving Workspaces may keep a copy of these numbers inside a calculated Metric (the switch "Allow use in calculated Metrics", spec 0104). Default false. A calculated Metric of a Workspace names the number as `{<workspace-slug>/<metric-id>}` in its `formula`, and only where this is true. |

#### `workspaces[].connectors[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `kind` | one of `email`, `slack`, `teams`, `spreadsheet-link`, `crm-feed`; required | What sort of connection it stands for. |
| `note` | text, at most 280 characters | What it is for, in a sentence. |
| `schedule` | one of `daily`, `weekly`, `monthly`, `quarterly` | How often it would run. |
| `metrics` | list of texts, at most 200 items | Metric ids it carries. |
| `program` | text, 1 to 80 characters | For a crm-feed: the name of the program on the other side, such as an n8n flow. |
| `guide` | text, matching `^https:\/\/[^\s]{1,200}$` | A link to the program's set-up guide. |

#### `workspaces[].packs[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `pack` | text, 3 to 100 characters; required | The id of a Pack that comes with Ziffr, such as ziffr/saas-metrics. A paid Pack or one from the Marketplace is refused. |

#### `workspaces[].feeds[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `name` | text, 1 to 80 characters; required | The Feed's name. |
| `system` | text, at most 280 characters | The system it stands for, in a sentence, such as a CRM. |
| `metrics` | list of texts, 1 to 200 items; required | Metric ids it is the Submitter of. Their values are the file's own. |

#### `workspaces[].workflows[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `id` | text, matching `^[a-z][a-z0-9-]{0,39}$`; required | Your own short name for the Workflow; Metrics refer to it. |
| `name` | text, 1 to 80 characters; required | The Workflow's name. |
| `template` | one of `reminders`, `approval`, `monthly-close` | A ready-made set of steps. Either this or `steps`. |
| `approvers` | list of texts, 1 to 3 items | With a template that approves: the people who approve, by id. Default: the first Owner or Admin. |
| `steps` | list of items, 1 to 12 items | Declared steps, in order: remind, escalate, check, approve, publish. Either this or `template`. |
| `dueWorkingDays` | whole number, 0 to 30 | Working days after a period ends that values are due. Default 3. |
| `asking` | object | When it would ask on its own. Intent only: stored, never started in a Showcase. See `workspaces[].workflows[].asking`. |

#### `workspaces[].workflows[].asking`

When it would ask on its own. Intent only: stored, never started in a Showcase.

| Field | Holds | What it means |
| --- | --- | --- |
| `days` | one of `every-day`, `weekdays`, `monday`, `friday`, `month-end`; required | Which days. |
| `hour` | whole number, 0 to 23 | The hour of the day, 0 to 23. |

#### `workspaces[].standIns[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `metric` | text, matching `^[a-z][a-z0-9-]{0,39}$`; required | A Metric id of this Workspace. |
| `submitter` | text, matching `^[a-z][a-z0-9-]{0,39}$`; required | The person who fills the Metric in (one of its `submitters`). |
| `standIn` | text, matching `^[a-z][a-z0-9-]{0,39}$`; required | The person who covers for them. |
| `awayFromDay` | whole number, -400 to 400 | The first day the submitter is away, as days from today (negative is in the past). |
| `awayToDay` | whole number, -400 to 400 | The last day away, as days from today. |

#### `workspaces[].alerts[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `metric` | text, matching `^[a-z][a-z0-9-]{0,39}$`; required | A Metric id of this Workspace. |
| `by` | text, matching `^[a-z][a-z0-9-]{0,39}$` | The person who made it and is told. Default: the Metric's owner. |
| `kind` | one of `at_or_above`, `below`, `share_of_target`, `changed_more`, `missing_after_due`; required | When it fires. |
| `value` | number | The level, for at_or_above and below. |
| `share` | number, 1 to 1000 | The share in percent, for share_of_target and changed_more. |
| `delivery` | one of `usual`, `email`, `slack`, `teams`, `telegram` | Default usual. |

#### `workspaces[].history`

What happened before, as records.

| Field | Holds | What it means |
| --- | --- | --- |
| `prompts` | list of objects, at most 200 items | Prompts asked and answered. See `workspaces[].history.prompts[]`. |
| `approvals` | list of objects, at most 200 items | Approvals asked and decided. See `workspaces[].history.approvals[]`. |
| `threads` | list of objects, at most 200 items | Questions and To-dos with their replies. See `workspaces[].history.threads[]`. |

#### `workspaces[].history.prompts[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `metric` | text, matching `^[a-z][a-z0-9-]{0,39}$`; required | A Metric id of this Workspace. |
| `person` | text, matching `^[a-z][a-z0-9-]{0,39}$`; required | Who was asked. |
| `periodsAgo` | whole number, 0 to 119; required | Which period: 0 is the newest, 1 the one before. |
| `askedDaysAfterEnd` | whole number, 0 to 400 | Days after the period ended that it was asked. Default 1. |
| `answeredAfterDays` | whole number, 0 to 400 | Days after it was asked that it was answered. Leave it out for a Prompt still waiting. |
| `source` | one of `slack`, `mail`, `web_form`, `api`, `telegram`, `teams` | The channel it was answered by. Default web_form. |
| `reminders` | list of objects, at most 5 items | Reminders as past entries: how many days after the Prompt they would have gone, and whether they were sent or skipped. Nothing is sent. See `workspaces[].history.prompts[].reminders[]`. |

#### `workspaces[].history.prompts[].reminders[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `afterDays` | whole number, 0 to 400; required | Days after the Prompt. |
| `state` | one of `sent`, `skipped` | Default sent. |

#### `workspaces[].history.approvals[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `metric` | text, matching `^[a-z][a-z0-9-]{0,39}$`; required | A Metric id of this Workspace. |
| `periodsAgo` | whole number, 0 to 119; required | Which period: 0 is the newest. |
| `approver` | text, matching `^[a-z][a-z0-9-]{0,39}$`; required | The person who was asked. |
| `outcome` | one of `approved`, `sent-back`, `waiting`; required | approved or sent-back are closed; waiting is an Approval that is still stuck. |
| `askedDaysAfterEnd` | whole number, 0 to 400 | Days after the period ended that it was asked. |
| `decidedAfterDays` | whole number, 0 to 400 | Days after it was asked. Ignored for waiting. |
| `comment` | text, 1 to 280 characters | Why it was sent back, or a word on the approval. |

#### `workspaces[].history.threads[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `metric` | text, matching `^[a-z][a-z0-9-]{0,39}$`; required | A Metric id of this Workspace. |
| `periodsAgo` | whole number, 0 to 119; required | Which period: 0 is the newest. |
| `kind` | one of `question`, `todo` | A question about the value (default) or a To-do. |
| `by` | text, matching `^[a-z][a-z0-9-]{0,39}$`; required | Who asked or made it. |
| `to` | text, matching `^[a-z][a-z0-9-]{0,39}$`; required | Who it is for. |
| `text` | text, 1 to 280 characters; required | What was written. |
| `daysAfterEnd` | whole number, 0 to 400 | Days after the period ended that it was made. Default 2. |
| `dueInDays` | whole number, 0 to 400 | A To-do's Due Date, in days after it was made. |
| `replies` | list of objects, at most 20 items | Replies, oldest first. See `workspaces[].history.threads[].replies[]`. |
| `done` | true or false | Closed (a To-do done, a question settled). Default false: still open. |

#### `workspaces[].history.threads[].replies[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `by` | text, matching `^[a-z][a-z0-9-]{0,39}$`; required | Who replied. |
| `text` | text, 1 to 280 characters; required | The reply. |
| `afterDays` | whole number, 0 to 400 | Days after the thread was made. |

#### `workspaces[]{loop}`

| Field | Holds | What it means |
| --- | --- | --- |
| `forEach` | object; required | See `workspaces[]{loop}.forEach`. |
| `workspace` | free-form object; required | A Workspace (see Workspace) whose text may hold {as.trait} placeholders; checked after the list is applied. |

#### `workspaces[]{loop}.forEach`

| Field | Holds | What it means |
| --- | --- | --- |
| `as` | text, matching `^[a-z][a-z0-9-]{0,39}$`; required | The word the template uses for one entry, as in {company.name}. |
| `in` | list of objects, 1 to 50 items; required | One entry per Workspace. Traits (text, numbers, true or false, or objects of those) are free. See `workspaces[]{loop}.forEach.in[]`. |

#### `workspaces[]{loop}.forEach.in[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `slug` | text, at least 2 characters, matching `^[a-z][a-z0-9-]{0,39}$`; required | The new Workspace's slug, usable as {as.slug}. |
| `name` | text, 1 to 80 characters; required | The new Workspace's name, usable as {as.name}. |
<!-- /generated:showcase-fields -->

## What the file can build

### Channels, and how they look in the app

A person answers by a channel: `slack`, `mail`, `web_form`, `api`, `telegram` or `teams`. `source` gives one channel to a person; `mix` splits their answers across up to seven, such as 60 percent Slack and 40 percent web form. A value's `source` says how that single value arrived. In the app, the channel shows beside each value in the history of a Metric and in the Prompts list, and a mix makes a Workspace look like one where people use more than one tool.

Nothing is sent. A Slack channel, a Teams team or a Telegram chat needs a real connection, which a person makes by hand: `connectors` states the intent and `explain` lists each step for a person.

### History

`history` writes what happened before as records: Prompts that were asked and answered (or are still waiting, with reminders already gone out), Approvals (approved, sent back, or stuck waiting) and comment threads with replies, questions or To-dos. A period is named as `periodsAgo` (0 is the newest) and times as days after the period ended. The same file gives the same history every time, and nothing in it is sent.

Workflows are declared with a ready-made `template` (`reminders`, `approval`, `monthly-close`) or with `steps`. They are intent only: nothing starts, and no Approval or message is created by them.

### Dashboards, Decks, Packs and Feeds

- A Dashboard or Deck takes a `template` from a Pack, or declared `widgets`, each showing one of the Workspace's Metrics in a view from the vocabulary.
- `packs` installs Packs of Ziffr's own, as a person would from the Packs page.
- `feeds` configures simulated Feeds. A Feed has **no key**, and nothing can post to it: the file never holds, makes or prints a key.

### Owners and Shares

A Metric, Dashboard or Deck may name an `owner` (a person of the Workspace). A Workspace may list `shares` (to a person or a Group, as viewer or editor). When the file says nothing, the first Owner or Admin of the Workspace owns everything and everything is shared as viewer with every other person of the file, Guests included, so each made-up person sees their Workspace's numbers. `shares: []` shares nothing. The check refuses an unknown person or Group, a second owner and a Share to the owner. A Dashboard or Deck goes to its `owner`. An owner who is a member or guest must see the Metrics it shows (by owning them, submitting them or a Share); `check` refuses it otherwise. Made-up history of a percentage stays between 0 and 100 unless the file itself goes past that; `allowedMin` and `allowedMax` of a Metric are kept.

### Offers and offered references

An `offers` entry offers some of a Workspace's Metrics to other Workspaces of the Organisation. The receiving Workspace sets `acceptsOffers: true`. Offers are built.

Using an offered Metric inside a Dashboard, Deck or analysis of the receiving Workspace is specified in spec 0100. The Showcase File names an offered reference in a Dashboard widget and the Runner builds it (see the Fund example). Decks and analyses over offered Metrics are made by the app itself, not described in the file: open them in the built Workspace. An Offer may carry `allowCalculations: true` (default false), the switch that lets the receiving Workspace use the offered number in a calculation. A Metric of the receiving Workspace may then have a `formula` that names an offered number as `{<workspace-slug>/<metric-id>}`, for example `{alder-software/arr} / {alder-software/headcount}` for "ARR per head" (see the Fund example). The Runner builds it after the Offers, through the same operation the app uses, as the made-up person who owns it, and works its values out at once. `check` refuses, with the path and a plain sentence: an offered number whose Offer does not allow calculations, a calculated Metric that is itself offered on (no chains), an Alert on a calculated Metric, and a calculated Metric used on a Dashboard, Deck, Share, Connection, Feed, Total or Workflow (not built yet). At most 10 offered numbers go into one Metric and at most 200 such Metrics into one Workspace. `verify` does not compare the calculated values and lists them under "not compared".

## Known limits

- The file is at most 1,000,000 bytes, a logo 150 KB, at most 50 Workspaces and 5,000 Metrics in all.
- Numbers are generated from a `shape` and a seed, or written as literal `values`; the same file always gives the same numbers.
- Workflows, connectors and Feed settings are intent: nothing runs, sends or connects.
- Offered Metrics in Decks and analysis are not built.
- A Derived Metric's formula names other Metrics of its Workspace by `id`, as `{gross-profit}`. A name or a slip is refused with a did-you-mean.
- The check also refuses what the build would stop on: an address used in more than one Workspace, an Alert whose `by` person cannot see the Metric (make its owner, a submitter or a person it is shared with the `by`, or share the Metric), and a Derived Metric whose formula uses another Derived Metric (write it from plain Metrics or Totals).
- Real names, addresses, figures, keys and secrets must never appear: the check refuses anything that looks like a secret, and every address must end in `.invalid`.

## The four examples as models

Copy one with `pnpm showcase new <folder> --from <example>`; it makes the brief and file with a header comment, a `meta` block and a placeholder name.

| Example | Folder | What to learn from it |
| --- | --- | --- |
| `fund` | `docs/guides/examples/showcases/fund` | Six Workspaces from one loop; Offers to a fund that accepts them; a Theme with a logo; history, Workflows, a Stand-in and an Alert. |
| `kestrel-precision` | `docs/guides/examples/showcases/kestrel-precision` | A manufacturer with five Workspaces (a headquarters, three plants and a supplier-quality Workspace with outside partners) and 87 declared Metrics. |
| `boreal-chemicals` | `docs/guides/examples/showcases/boreal-chemicals` | A regulated process-industry company with four Workspaces, a plant, a laboratory and outside partners; the model for sector-specific Metrics. |
| `alpenflug-rescue` | `docs/guides/examples/showcases/alpenflug-rescue` | A small, internal-only service: one Workspace, plain sharing, and history. |

## The run loop

```bash
pnpm showcase new my-showcase --from fund      # a folder to start from
pnpm showcase check my-showcase                # every mistake at once; repeat until clean
pnpm showcase explain my-showcase              # what it builds, and what a person must connect
pnpm showcase run my-showcase --as <admin email>    # the drafting loop: check, build, read back; no browser
pnpm showcase gate my-showcase --as <admin email>   # the last step: run, then the browser check of the built app
pnpm showcase doctor                           # why a run does not start: facts only, never a key
```

`run` is for a person: it needs an Installation Admin's address and an Installation with Showcases switched on (`ZIFFR_SHOWCASES`). It checks, builds, reads the build back against the file, and prints a visit link for each made-up person. Each link opens once and must not be shared. `--id` names the Showcase (default: the folder's name).

Draft with `run`, as often as you change the file: it takes seconds and needs no browser. Finish with `gate` before you share a Showcase. `gate` does a `run`, then opens the built app in a real browser, signs in as every made-up person, and compares what each screen shows with the file. It prints a short report and ends with 1 on any difference. It needs the app built from the code you have now: `gate` rebuilds the app when the web app, the core or the Showcase kit changed since the last build (it says "rebuilding the app (core changed)"; `REBUILD=1` forces a build), and it needs Playwright's browsers and port 3000 free. Set `CONFORMANCE_WORKDIR` to your local Supabase work directory and `gate` builds, starts and stops the app itself. `run --conformance` is the same as `gate`. `doctor` says whether the built app is stale and whether the browsers and the port are ready.

Change the file and run again: only a Workspace whose content changed is rebuilt. `pnpm showcase verify my-showcase --as <admin email>` names any difference, and `teardown` deletes only what carries this Showcase's mark.

Against a Showcase service, `showcase apply --dry-run <name> [<folder>]` says what an apply would do before you do it: which Workspaces would be built, rebuilt or left as they are, which would be taken down, and what differs from the live Version. It writes nothing, takes no place in the queue and stores no Version; it counts as a read, so a key that may only read can use it. Without a folder it looks at the stored file. `--expect-live <n>` (or `none` when there is no Version yet) makes an apply refuse, and change nothing, unless Version `n` is the live one; use it in a pipeline so that two builds that started from the same Version cannot overwrite each other. `--source <owner/name>@<commit>` says which repository and commit the file comes from; it is kept on the Version as "stated", because a key cannot prove it. A Showcase linked to a repository takes a file only from that repository.

Against a Showcase service, `showcase rollback <name> <version>` applies the stored file of an older Version again, as a new Version that says which one it was restored from; the old Version stays as it was. It is refused in words, and changes nothing, when that file is no longer kept (only the newest ten and the pinned ones are) or this server no longer accepts its format. `showcase pin <name> <version>` keeps a Version's file past the newest ten and holds the Showcase; at most three Versions are pinned at once. While a Showcase is held, an apply is refused and a pushed file is checked and kept as one held Version (a newer push replaces it), not built, so a nightly reset still builds what is live. `showcase unpin <name> [<version>]` takes one pin (or all) away; when none is left the hold ends. `showcase hold <name>` holds without a pin; `showcase unhold <name>` ends the hold and every pin and applies the held Version once through an ordinary apply. A Showcase linked to a repository still allows rollback, pin, hold and unhold. A Showcase Key needs the build scope for all of these (a Key cannot be an admin Key). The routes are `POST /api/showcase/v1/showcases/{name}/rollback`, `pin`, `unpin`, `hold` and `unhold`.

Against a Showcase service, every apply is a numbered Version and the commands show where each came from. `showcase versions <name>` lists them, newest first, each with one line such as "Applied from orion-studio/showcases commit 9f3c2ab (main) by anna-k, 12 Mar 14:02 UTC, Version 14 'Orion fund, second round', check passed, verified"; `showcase status <name>` and `showcase list` print the same line for the live Version, and add "Live is Version 12; the repository is at Version 14" when a rollback or a hold keeps the newest from being live. "Stated by the pipeline, not verified" stands in place of "verified" when the Version was pushed with a key: a key can state any repository, only a GitHub token (`--oidc`) proves it. `showcase diff <name> <a> <b>` says in plain words what two sides build differently, where each side is a Version number, `live`, `previous` or a folder; it compares the stored plans, so it needs no stored file and works after the file is gone. `showcase diff <folder> <folder>` needs no server at all.

`showcase apply-from-git <name> <folder>` is the one command for a CI job on the main branch (spec 0102 decisions 7, 9 and 10). It reads the repository, commit, branch, run and actor from the standard variables of GitHub Actions or GitLab CI (or from `--source-repository`, `--source-commit`, `--source-ref`, `--source-run` and `--source-actor`), checks the folder, and then refuses an older run: the live Version's commit must be an ancestor of the checked-out commit (`git merge-base --is-ancestor`), or it says "The live Showcase is already at a newer commit (9f3c2ab). To go back, use showcase rollback." Check out the whole history (`fetch-depth: 0`), because a commit the checkout does not hold cannot be put in order and is refused too. It stores the file with where it came from, applies it expecting the Version it saw live (a race with another merge ends in a refusal, not in a mix), waits, reads the Showcase back and prints the new Version. A first apply is reported; a live Version applied by hand or from another repository is reported and replaced; a live Version that is a rollback is refused, so a bad merge does not come back by itself. `--dry-run` says what it would do and changes nothing. Inside GitHub Actions with `id-token: write` and no key, it uses the job's own token for a key that lasts 15 minutes (a Trust is needed). The file is data: nothing in the folder runs. `--format github` turns any result into annotations (a failure) or lines safe for a job summary, with every `::` and mention neutralised.

A language model writes and checks the file (`new`, `check`, `explain`) and hands the folder to a person for `run`.

## The skill and the MCP check tool

Two things let a language model write a file and check it without a server, a key or a network.

- **The skill `showcase-file`** tells a model how to turn a brief into a file: the interview, the order to write in, the words a file may use, the limits, and to repeat `check` until it is clean. Claude Code in this repository finds it at `.claude/skills/showcase-file/SKILL.md`. Elsewhere, copy the folder `skill/showcase-file` of the `@ziffr/showcase` package into your own `.claude/skills/` (or `~/.claude/skills/`). For claude.ai or Claude Desktop, `showcase skill zip` writes `showcase-file-skill.zip` (the skill and the blank Interview Form) from the public text; upload it yourself under Customize, Skills, with code execution on. An uploaded skill does not update itself: make and upload the ZIP again after an update. It is generated from the format, the vocabulary and the interview questions, so it never says something `check` refuses; a test fails when it drifts.
- **The MCP tool `ziffr-showcase-mcp`** has three tools: `showcase_check` (the text of a `showcase.json` in, every mistake out, in the words of `check`), `showcase_vocabulary` and `showcase_explain`. It runs offline: it needs no key, makes no network call, reads no folder (so logo files are not looked for; `check <folder>` does that) and builds nothing. A model writes and checks; a person runs the folder. Add it to your assistant's settings:

```json
{ "mcpServers": { "ziffr-showcase": { "command": "npx", "args": ["-y", "-p", "@ziffr/showcase", "ziffr-showcase-mcp"] } } }
```
