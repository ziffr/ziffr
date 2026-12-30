# Writing a Showcase File

A **Showcase File** describes one made-up Organisation: its Workspaces, people, Metrics with generated numbers, Dashboards, Decks, Offers, Themes and the history of its work. Write one when you want to show a business that looks lived in, to a prospect or in documentation, with no real data anywhere.

The file is a folder with no code. The **Showcase Runner** builds it into one Ziffr Installation. You can write it with a language model: this guide, `packages/showcase/schema/showcase.schema.json` and one example are enough.

The format `ziffr.showcase/1`, its schema and its tools are MIT licensed. **The files you write are yours.** Keep them in a private repository and state your licence in the `meta` block.

`pnpm showcase` below is the command in the Ziffr repository. Elsewhere it is `npx @ziffr/showcase`. Writing and checking a file needs no server and no key. Building it does: see [Running Showcases with a Showcase Key](showcase-service.md).

## Start a new folder

1. Make a folder from an example:

   ```bash
   pnpm showcase new northwind --from fund
   ```

   `--from` takes `fund` (the default), `kestrel-precision`, `boreal-chemicals` or `alpenflug-rescue`.
2. You get `brief.md`, `showcase.json`, `logo/` and a `.gitignore` that keeps keys and Access Words out of git. The command answers: `Made northwind from “fund”: brief.md, showcase.json, .gitignore and logo/.`
3. Check it:

   ```bash
   pnpm showcase check northwind
   ```

   You see `northwind/showcase.json is a valid Showcase File.` Otherwise you get every mistake at once, each with its line and a way to fix it.

| In the folder | What it is |
| --- | --- |
| `showcase.json` | The file. JSON, comments allowed. No code, no secrets. Every email address ends in `.invalid`, so nothing can be sent to it. |
| `brief.md` | What the Showcase must show, in plain words. Write it first and check the file against it. |
| `logo/` | PNG or JPEG logos that Themes name, at most 150 KB each. |

## Start with the interview

If you have no brief yet, answer questions instead. The interview has 15 topics, asked one at a time ("topic 3 of 15"): the business, the key numbers, numbers worked out from others, who reports them, how and when each arrives, who sees what, reminders, alerts, approvals, Dashboards, the story, the look and the connections. Each has a suggested answer, so you can often say "yes". A vague answer gets at most three follow-ups; then you choose "not decided", "postponed", "waiting on someone" or "use a default".

- **With Claude:** open the folder and say "interview me". Claude proposes an answer for each topic, pushes back on a vague one, reads research text you paste (a website, call notes), plays the brief back in about ten lines and writes `brief.md` only after you confirm. Then it writes `showcase.json`.
- **Away from the keyboard:** say "give me the rest as a file". You get one HTML file, the Interview Form. Open it in a browser (no internet needed) or print it, answer, press Save my answers and send the saved file back. What you leave blank stays open. In Claude Code, the file comes from `pnpm showcase interview-form <data.json> [--out <file.html>]`; `--template` prints a blank form.
- **Without Claude:** `pnpm showcase new northwind --interview` adds `brief-interview.md`, a checklist to answer by hand. `pnpm showcase questions` prints the questions (`--json` for a program).

The finished brief has numbered requirements (R1, R2: must, should or nice) and numbered open questions (O1, O2: with a reason, an owner, an optional date and the assumption used meanwhile). The file repeats them in its `brief` block, with a coverage map: each requirement points to what builds it, or names a gap the format cannot express. `check` fails for a requirement with no result, never for an open question. In a file with a `brief`, it warns about a Metric whose arrival (channel and schedule) is not stated. It does not compare a ratio's values with its inputs, so make margins, rates and totals Derived or Total Metrics.

For the look, Claude looks up the company's site, shows you the colours, fonts and logo, and builds only after you agree. A Showcase with a real company's trademark stays private behind its Access Word. Everything else stays made up.

## Write the file

Work from the outside in. Run `pnpm showcase check <folder>` after each step.

1. **The brief.** Who they are, the Workspaces, people, numbers that matter, story, look, connections.
2. **The Organisation and its Theme.** `organisation.name`, and a `themes` entry with a colour, a font set and a logo.
3. **One Workspace.** `slug`, `name`, `industry`, `country`, `currency`, `timeZone`, `theme`.
4. **People.** Each has an `id` used everywhere else, a made-up name, an `.invalid` address and a `role`. An address belongs to one person in one Workspace, so a person in two Workspaces needs two, such as `ceo.fund@name.invalid` and `ceo.ops@name.invalid`. Say how they answer with `source` or `mix`.
5. **Metrics.** Use a Metric Catalog `key` when one fits. Otherwise declare `unit`, `aggregation`, `shape`, `from` and `to`. Add `owner`, Targets and projections where the story needs them.
6. **Dashboards and Decks**, from a Starter Kit template or declared widgets.
7. **Sharing.** Say nothing and everyone sees what is theirs. Write `shares` only for exceptions.
8. **Offers**, when one Workspace shows another's numbers.
9. **Work and history:** Workflows, Stand-ins, Alerts and `history`.
10. **More Workspaces** with a `forEach` loop when they share one shape.
11. **Connections** a person must make by hand, written as intent.

Copy words for closed lists (shapes, units, roles, templates, font sets and more) from `pnpm showcase vocabulary`. Do not invent them.

### Comments and the `meta` block

`//` and `/* */` comments are ignored wherever a space may stand. Trailing commas are not allowed. Line numbers in mistakes stay right.

The optional `meta` block names the file for people. The Runner ignores it:

```json
"meta": { "name": "Northwind Trading", "version": "1.2", "author": "Example Consulting", "licence": "Proprietary", "note": "Used in the March pitch." }
```

Use comments for the reasons: why a number looks like it does (the bad month and the question it came from), why a workaround (`// the format has no breakdown of this number; a total stands in`), why an Offer, a Guest or a Stand-in exists, and at the top of each Workspace which part of the brief it covers.

## See what the file builds

```bash
pnpm showcase explain northwind
```

You see the name, version and licence, the Workspaces, people, Metrics, Dashboards, Decks, Offers and Themes, and each connection only a person can make (`--json` for a program). `pnpm showcase diff <folder> <folder>` says in plain words what two folders build differently, for example `No difference: the two files build the same.`

## Make the handover document

The file and its comments are yours. The customer gets a second document made from the checked file.

1. Run `pnpm showcase handover northwind`.
2. It writes `northwind/handover.md`: what they are looking at (made up, noted on every section), how to look around (people, roles, and a tour when `meta.tour` lists 5 to 8 steps), where each number would come from in their company, what setting up the real Ziffr involves, next steps, and the author and licence.
3. Read it before it goes out. It never holds the brief, a seed, a comment or `meta.note`, and no sign-in links.

For a page to print or save as PDF:

```bash
pnpm showcase handover northwind --html --base https://showcase.ziffr.net > summary.html
```

The page takes the customer's Theme, and each "Change this" link opens a screen at `--base`. The address must be `https` with no path; without `--base` the links open nothing.

## Build and test it

With a Showcase Key, use `pnpm showcase run <folder>` as described in [Running Showcases with a Showcase Key](showcase-service.md#from-key-to-link-in-five-minutes).

On an Installation whose database you can reach from your machine, build as an admin instead. It needs an Installation Admin and Showcases switched on; widgets that show offered numbers also need Offers on. `--as` (or `--local`) picks this mode in the Ziffr repository; `gate`, `signin`, `word`, `words` and `revoke-word` are always local.

```bash
pnpm showcase doctor --local --as <admin email>              # facts: switches, database, admin, built app; changes nothing
pnpm showcase run northwind --as <admin email>               # draft loop: check, build, read back, a sign-in link for each made-up person
pnpm showcase gate northwind --as <admin email>              # before sharing: run, then a browser check of the built app
pnpm showcase verify northwind --as <admin email>            # name every difference; changes nothing
pnpm showcase teardown northwind --as <admin email>          # delete only what this Showcase made
```

- Sign-in links open once. Do not share them; give a prospect an Access Word.
- `--id <id>` names the Showcase. The default is the folder's name.
- Running again rebuilds only a Workspace whose content changed. `apply` builds and `reset` tears down and builds again.
- `signin <folder> <person> --as <admin email>` prints one more link. `word <folder> <person> --label <name> --as <admin email>` makes an Access Word (`--days`, default 30); `words` lists them and `revoke-word <folder> <word id>` ends one.
- `gate` rebuilds the app when the code changed (`REBUILD=1` forces it). It needs Playwright's browsers and port 3000 free. With `CONFORMANCE_WORKDIR` set to your Supabase folder it builds, starts and stops the app itself. `run --conformance` does the same. It ends with 1 on any difference.

A language model can write and check a file. A person runs it.

## Keep Showcases in git

Put a `ziffr-showcase.yml` at the repository root to name which folder is which Showcase:

```yaml
version: 1
showcases:
  - folder: northwind
    id: northwind
```

Run `pnpm showcase repo check`. You see `ziffr-showcase.yml is valid: 1 Showcase.` or each mistake with its fix (`--json` or `--format github` for a program). Each `id` is at most 20 characters, and there are at most 50 entries.

To apply from a CI job, and for Versions, rollback and holds, see [Running Showcases with a Showcase Key](showcase-service.md).

## Field reference

Every field of the file, generated from the schema. A field's description is the schema's own; the full lists of words are in `pnpm showcase vocabulary`.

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
| `base` | one of `ziffr-light`, `ziffr-dark`, `quiet`, `oslo`, `print` | A Theme Ziffr delivers to start from. Default ziffr-light. |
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
| `source` | one of `slack`, `mail`, `web_form`, `api`, `telegram`, `teams`, `whatsapp`, `import` | The channel this person's values arrive by. Default: the Metric's `source`, else web_form. |
| `mix` | list of objects, 1 to 7 items | A mix of channels for this person's generated values, such as 70% mail and 30% slack; the percents add up to 100. Drawn from the seed, so the same file gives the same mix. See `workspaces[].people[].mix[]`. |

#### `workspaces[].people[].mix[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `source` | one of `slack`, `mail`, `web_form`, `api`, `telegram`, `teams`, `whatsapp`, `import`; required | A channel. |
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
| `key` | one of 165 words, such as `absence-rate`, `active-contributors`, `active-subscriptions`, `amount-invoiced`, `aov`, `api-calls`, `arpa`, `arr` (`pnpm showcase vocabulary` lists all) | A Metric Catalog key. Leave it out to declare the Metric yourself with a name. |
| `pack` | one of 15 words, such as `ziffr/agency`, `ziffr/board-meeting`, `ziffr/customer-support`, `ziffr/finance`, `ziffr/fulfilment`, `ziffr/github-repository`, `ziffr/online-shop`, `ziffr/people` (`pnpm showcase vocabulary` lists all) | The Pack whose Catalog entry `key` names, when several Packs have that key. |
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
| `source` | one of `slack`, `mail`, `web_form`, `api`, `telegram`, `teams`, `whatsapp`, `import` | The channel this Metric's values arrive by. Default web_form. |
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
| `source` | one of `slack`, `mail`, `web_form`, `api`, `telegram`, `teams`, `whatsapp`, `import` | The channel this value arrived by. |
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
| `template` | one of 17 words, such as `agency-monthly`, `finance-monthly`, `forecast-weekly`, `github-builds-health`, `github-code-issues-pull-requests`, `github-overview`, `github-popularity-traffic-releases`, `operations-weekly` (`pnpm showcase vocabulary` lists all) | A Dashboard Template name. Either this or `widgets`. |
| `widgets` | list of objects, 1 to 24 items | The widgets of a declared Dashboard, each showing one Metric. See `workspaces[].dashboards[].widgets[]`. |
| `owner` | text, matching `^[a-z][a-z0-9-]{0,39}$` | The id of the person who owns it. Without one, the Workspace's Owner does. An owner who is a member or guest must see the Metrics on it. |

#### `workspaces[].dashboards[].widgets[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `metric` |  | A Metric id of this Workspace, or an offered reference `<workspace-slug>/<metric-id>` for a Metric another Workspace offers to this one. Instead of `metrics`. |
| `metrics` | list of objects, 1 to 12 items | Several Metrics for a view of several series (at most 12): ids of this Workspace or offered references. Instead of `metric`. |
| `view` | one of 30 words, such as `number`, `big-number`, `line`, `bars`, `gauge`, `table`, `forecast`, `correlation` (`pnpm showcase vocabulary` lists all) | Default number. A widget with an offered reference must use a view that can draw an offered Metric. |

#### `workspaces[].decks[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `name` | text, 1 to 80 characters; required | The Deck's name; Shares refer to it. |
| `template` | one of 16 words, such as `board-meeting-slides`, `forecast-meeting-deck`, `forecast-meeting-slides`, `month-end-report`, `monthly-billing-review`, `monthly-business-review`, `monthly-people-report`, `monthly-report` (`pnpm showcase vocabulary` lists all) | A Deck Template name. Either this or `widgets`. |
| `widgets` | list of objects, 1 to 24 items | The widgets of a declared Deck, each showing one Metric. See `workspaces[].decks[].widgets[]`. |
| `owner` | text, matching `^[a-z][a-z0-9-]{0,39}$` | The id of the person who owns it. Without one, the Workspace's Owner does. |

#### `workspaces[].decks[].widgets[]`

| Field | Holds | What it means |
| --- | --- | --- |
| `metric` |  | A Metric id of this Workspace, or an offered reference `<workspace-slug>/<metric-id>` for a Metric another Workspace offers to this one. Instead of `metrics`. |
| `metrics` | list of objects, 1 to 12 items | Several Metrics for a view of several series (at most 12): ids of this Workspace or offered references. Instead of `metric`. |
| `view` | one of 30 words, such as `number`, `big-number`, `line`, `bars`, `gauge`, `table`, `forecast`, `correlation` (`pnpm showcase vocabulary` lists all) | Default number. A widget with an offered reference must use a view that can draw an offered Metric. |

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
| `source` | one of `slack`, `mail`, `web_form`, `api`, `telegram`, `teams`, `whatsapp` | The channel it was answered by. Default web_form. |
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

### Channels

A person answers by `slack`, `mail`, `web_form`, `api`, `telegram`, `teams` or `whatsapp`. `source` gives a person one channel; `mix` splits their answers across up to seven, such as 60 percent Slack and 40 percent web form. A value's own `source` says how that one value arrived. The channel shows beside each value in a Metric's history and in the Prompts list.

Nothing is sent. A Slack channel, Teams team, Telegram chat or WhatsApp number needs a real connection made by hand: `connectors` states the intent and `explain` lists the steps.

### History

`history` writes what happened before: Prompts answered or still waiting (with reminders gone out), Approvals (approved, sent back or stuck) and comment threads with replies, questions or To-dos. A period is `periodsAgo` (0 is the newest); times are days after the period ended. The same file gives the same history every time. A moment that would still be in the future is set to the start of the day the Showcase was built, and building again on a later day does not rebuild a Workspace for that alone.

Workflows use a `template` (`reminders`, `approval`, `monthly-close`) or `steps`. They are intent only: nothing starts, and no Approval or message is made.

### Dashboards, Decks, Starter Kits and Feeds

- A Dashboard or Deck takes a Starter Kit `template`, or declared `widgets`, each showing one of the Workspace's Metrics in a view from the vocabulary.
- `packs` installs Ziffr's own Starter Kits, as the Starter Kits page would.
- `feeds` sets up simulated Feeds. A Feed has no key, so nothing can post to it.

### Owners and Shares

- A Metric, Dashboard or Deck may name an `owner`. A Workspace may list `shares` to a person or a Group, as viewer or editor.
- When the file says nothing, the first Owner or Admin owns everything, and everything is shared as viewer with every other person of the file, Guests included.
- `shares: []` shares nothing.
- `check` refuses an unknown person or Group, a second owner, a Share to the owner, and a member or guest `owner` of a Dashboard or Deck who cannot see its Metrics (by owning them, submitting them or a Share).
- Made-up history of a percentage stays between 0 and 100 unless the file goes past that. A Metric's `allowedMin` and `allowedMax` are kept.

### Offers and offered numbers

- An `offers` entry offers some of a Workspace's Metrics to other Workspaces of the Organisation. The receiving Workspace sets `acceptsOffers: true`.
- A Dashboard widget may show an offered number (see the fund example). Decks and analyses over offered Metrics are not described in the file: make them in the built Workspace.
- `allowCalculations: true` on an Offer (default false) lets the receiving Workspace calculate with it. A formula names it as `{<workspace-slug>/<metric-id>}`, such as `{alder-software/arr} / {alder-software/headcount}`. The Runner builds it as the made-up person who owns it.
- `check` refuses: a number whose Offer does not allow calculations; offering a calculated Metric on; an Alert on it; and using it on a Dashboard, Deck, Share, Connection, Feed, Total or Workflow.
- At most 10 offered numbers go into one Metric, and at most 200 such Metrics into a Workspace. `verify` lists calculated values under "not compared".

## Limits

| What | Limit |
| --- | --- |
| The file | 1,000,000 bytes |
| A logo | 150 KB |
| Workspaces | 50 |
| Metrics in all | 5,000 |

- Numbers come from a `shape` and a seed, or literal `values`. The same file always gives the same numbers.
- Workflows, connectors and Feed settings are intent only.
- A Derived Metric's formula names other Metrics of its Workspace by `id`, as `{gross-profit}`, and not another Derived Metric.
- `check` also refuses what the build would stop on, such as an address used in two Workspaces or an Alert whose `by` person cannot see the Metric.
- No real names, addresses, figures, keys or secrets. `check` refuses anything that looks like a secret.

## The four examples

| Example (`--from`) | What to learn from it |
| --- | --- |
| [`fund`](examples/showcases/fund/) | Six Workspaces from one loop, Offers to a fund that accepts them, a Theme with a logo, history, Workflows, a Stand-in and an Alert. |
| [`kestrel-precision`](examples/showcases/kestrel-precision/) | A manufacturer with five Workspaces, including outside partners, and 87 declared Metrics. |
| [`boreal-chemicals`](examples/showcases/boreal-chemicals/) | A regulated process-industry company with a plant, a laboratory and outside partners. |
| [`alpenflug-rescue`](examples/showcases/alpenflug-rescue/) | A small internal service: one Workspace, plain sharing and history. |

## The skill and the MCP check tool

Both let a language model write and check a file with no server, key or network.

**The skill `showcase-file`** tells a model how to turn a brief into a file and to repeat `check` until it is clean.

- Claude Code in this repository finds it at `.claude/skills/showcase-file/SKILL.md`.
- Elsewhere, `showcase skill install` writes a small skill to `.claude/skills/showcase-file` (`--user` for your home folder; `--force` replaces a file there). It runs `showcase skill print`, so it never needs installing again.
- For claude.ai or Claude Desktop, `showcase skill zip` writes `showcase-file-skill.zip`. Upload it under Customize, Skills, with code execution on. Make and upload it again after an update.
- `showcase skill version` shows which text is in use. With a Showcase Key, the text comes from the Showcase server; otherwise the packaged copy is used.

**The MCP tool `ziffr-showcase-mcp`** has `showcase_check`, `showcase_vocabulary` and `showcase_explain`. It reads no folder (so it does not look for logo files) and builds nothing. Add it to your assistant:

```json
{ "mcpServers": { "ziffr-showcase": { "command": "npx", "args": ["-y", "-p", "@ziffr/showcase", "ziffr-showcase-mcp"] } } }
```

## Related

- [Running Showcases with a Showcase Key](showcase-service.md)
- [Running a Showcase service yourself](showcase-self-hosted.md)
- [Showcases in Ziffr](../user-guide/24-showcases.md)
