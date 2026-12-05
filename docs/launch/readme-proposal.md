# Proposed README

A proposal to replace the repository's `README.md`. Links are written relative to `docs/launch/`; when you copy this text over `README.md`, remove the leading `../../` from every link. Changes against the current README: a "What a BI tool leaves open" section, a shorter "What it does" grouped by input, record and output, and a "Contribute" section with the easiest ways in. Nothing else was invented: every claim comes from the current README, the LICENSE and CONTRIBUTING.md. Before using it, make sure `good first issue` has open issues (today it has none).

---

# Ziffr

[![Latest release](https://img.shields.io/github/v/release/ziffr/ziffr?label=release)](https://github.com/ziffr/ziffr/releases/latest)
[![License: BSL 1.1](https://img.shields.io/badge/license-BSL%201.1-blue)](../../LICENSE)
[![Good first issues](https://img.shields.io/github/issues/ziffr/ziffr/good%20first%20issue?label=good%20first%20issues)](https://github.com/ziffr/ziffr/labels/good%20first%20issue)

**Ziffr keeps the record of your numbers.** Paperless keeps your documents; Ziffr keeps your numbers. Define the numbers you care about. Ziffr asks people for them when they are due, or people and systems send them in on their own. Every value is kept with its history, where it came from and what people said about it, so a person or an AI assistant can look up any number from any month, without a data warehouse or a BI system. For one person, a team or a business.

- **Ask once, keep it.** A Workflow asks the right people each period, reminds whoever forgets, has unusual values approved and locks the period. People answer where they already are: a form link, an email reply, Slack or Telegram. No account needed.
- **Look it up, also for agents.** Search for "cost august" and get the value, how it came to be and the discussion about it. An AI assistant reads the same numbers through the MCP server, with the rights of its person, instead of running a live query on every question.
- **Yours to run.** Two commands start it with Docker. Or try the hosted demo. Source-available, with every version turning AGPL after three years.

![A dashboard in Ziffr: revenue, margin, cost and support tickets for October, each against its target, with a cost trend and forecast](../images/dashboard.webp)

Ziffr is in its `0.x` releases: used and tested, but names and settings may still change between versions. See the [releases](https://github.com/ziffr/ziffr/releases) for what each version brought, and the [Preview](https://github.com/ziffr/ziffr/releases/tag/preview) for what is coming in the next one.

## What a BI tool leaves open

A business intelligence tool draws charts from data that is already in a database. Ziffr is for the numbers that are not: cost from the accountant, headcount from HR, churn from a spreadsheet.

| A BI tool | Ziffr |
| --- | --- |
| Shows numbers. | Also asks people for them, reminds them and escalates when a value is late. |
| Shows today's value. | Keeps who sent each value, when, through which Source, and what happened to it: replaced, corrected, approved, locked. |
| Has no place for the question. | A Thread on the value itself, or a reply to the email. |
| Needs a data warehouse first. | Starts with a sentence in a message. |

Ziffr is not a replacement for your charts. It has dashboards, decks and analyses, and it can sit next to your BI tool as the place where the numbers live.

## What it does

**Numbers in.** Define Metrics from scratch or from the [Metric Catalog](../../docs/user-guide/01-what-ziffr-is.md), with targets and a Submission Rule. Values come in through each Submitter's personal form link, by email replies, in [Telegram](../../docs/guides/telegram.md) or Slack, in a sentence such as "KW 46: 2" (in six languages), from a pasted spreadsheet, through the [API](../../docs/guides/api.md), through a [Feed](../../docs/guides/feeds.md) from a CRM or a data warehouse, or from an AI assistant through the [MCP server](../../docs/guides/mcp.md). Workflows run on their own each morning ([scheduled jobs](../../docs/guides/jobs.md)).

**The record.** Every value keeps who sent it, when, through which Source and what happened to it. Questions and tasks on a value are answered in a Thread or by replying to the email. Search (⌘K) finds a value by words such as "churn march 2026". By default nothing is ever deleted; a Retention per Metric can condense or delete old values, only when you turn it on.

**Numbers out.** Drag-and-drop dashboards, Snapshots that fix a dashboard to one period, an Analysis Canvas (forecast, correlation, drivers), comparisons against earlier periods and targets, and decks exported to PowerPoint or PDF. Alerts tell a person when a value reaches a share of its target, crosses a number, changes more than expected or is not in on time. Signed Webhooks and ready-made n8n templates carry questions and tasks to other tools. View Links share a view with people outside.

**Made to extend.** [Packs](../../docs/guides/packs.md) bundle Metrics, dashboards, Workflows and more for others to install. [View Designs](../../docs/guides/view-designs.md) and [Analysis Recipes](../../docs/guides/analysis-recipes.md) are plain files Ziffr checks and draws with its own renderer.

**Teams.** Workspaces with Owners, Admins, Members and Guests; sharing with people and Groups; invitations by email or link; an Audit Log of who changed who sees what.

**For programs and assistants.** A versioned REST API with Access Keys, limits and an Access Log, a TypeScript SDK ([`@ziffr/sdk`](https://www.npmjs.com/package/@ziffr/sdk)) and an MCP server ([`@ziffr/mcp`](https://www.npmjs.com/package/@ziffr/mcp), or `/mcp` on your own Ziffr for Claude.ai). Feeds send values from your own systems with [`@ziffr/feed-kit`](https://www.npmjs.com/package/@ziffr/feed-kit) and [`@ziffr/feed-sql`](https://www.npmjs.com/package/@ziffr/feed-sql).

| | |
| --- | --- |
| ![A Period Record: Cost for August 2026, submitted by email, corrected after a question and locked, with the Thread about it](../images/record.webp) | ![A Workflow: ask, remind, escalate, check unusual values, approve, and close the period](../images/workflow.webp) |
| **The record of one value**: who sent it, the Correction, the lock and the Thread | **A Workflow** that asks for each value, reminds, checks and has it approved |
| ![Search finds the value of a Metric for a period by words](../images/search.webp) | ![The Analysis Canvas: the drivers of cost ranked by correlation, with a scatter plot](../images/analyze.webp) |
| **Search** finds a value by words, such as "cost august" | **The Analysis Canvas**: forecast, correlation and drivers |

The screenshots show the demo's made-up online shop.

## Try it

**The demo.** Open **[demo.ziffr.net](https://demo.ziffr.net)**, nothing to install. "Try the demo" opens a made-up 15-person online shop, without an account; everyone shares it, and it starts fresh every night. "Try it for real" makes a trial Workspace of your own for 30 days. The guided tour (bottom right) walks through defining a Metric, capturing a value, building a dashboard, asking a question, analysing, and making a deck.

**On your own servers.** Run it with Docker:

```sh skip="installs Ziffr with Docker"
curl -fsSL https://github.com/ziffr/ziffr/releases/latest/download/compose.yml -o compose.yml
docker compose up -d                       # http://localhost; set ZIFFR_DOMAIN in .env for https on your domain
```

[docker/README.md](../../docker/README.md) has the settings, upgrades and backups. [Running Ziffr yourself](../../docs/guides/self-hosting.md) also covers running it against your own Supabase project, with a checklist for production.

**The user guide.** [docs/user-guide](../../docs/user-guide/01-what-ziffr-is.md) explains Ziffr without technical words. The app shows it at `/guide`.

## Contribute

Pull requests are welcome. These are the easiest ways in, from smallest to biggest:

1. **Write a Pack.** One JSON file, no code, with a checker (`@ziffr/pack`). See [Writing a Pack](../../docs/guides/packs.md).
2. **Write a Feed** for a system Ziffr does not cover yet. See [Feeds](../../docs/guides/feeds.md).
3. **Write a View Design or an Analysis Recipe.** Plain files Ziffr checks and draws itself.
4. **Pick a [`good first issue`](https://github.com/ziffr/ziffr/labels/good%20first%20issue).** They are small and say how to check they are done. Comment before you start.
5. **Something bigger?** Open an issue or a [Discussion](https://github.com/ziffr/ziffr/discussions) first.

Your first pull request asks you to accept the [CLA](../../CLA.md) with one click. [CONTRIBUTING.md](../../CONTRIBUTING.md) and [AGENTS.md](../../AGENTS.md) are the standards; [GLOSSARY.md](../../GLOSSARY.md) is the vocabulary. Bigger changes start as a spec in [docs/specs](../specs/README.md); hard-to-reverse decisions are in [docs/adr](../adr). How Ziffr is secured: [docs/security/threat-model.md](../security/threat-model.md).

```sh skip="runs CI's checks"
pnpm typecheck && pnpm lint && pnpm test   # what CI runs on every pull request
pnpm --filter @ziffr/core test:db          # the core against the local database
```

## Not there yet

- WhatsApp and ticket systems are simulated Connectors: the Connectors and Sources pages let you play the other side. Email and Slack are real.
- Analyses, Views and Sources are built in; the seams for plugging in others are marked in `apps/web/src/analyses`, `views` and `sources`.
- The slide editor uses tldraw, which has a license of its own: on an `https://` address decks show only with a [license key from tldraw](https://tldraw.dev/pricing), and free layouts on dashboards are offered only with a key, entered on the Installation settings page ([how](../../docs/guides/self-hosting.md#the-slide-editors-license)).

## License

Ziffr is **source-available** under the [Business Source License 1.1](../../LICENSE): use it, change it and run it yourself, also commercially inside your organisation; offering it to others as a hosted or managed service is reserved. Consultants may set it up and support it for a client, but not run it for them ([ADR 0009](../adr/0009-no-managed-service-by-others.md)). Each version becomes AGPL-3.0 three years after release. The SDK, the MCP server, the feed kit, the SQL, GitHub and usage Feeds, the Pack format, the extension kit, figures and the design tokens are MIT, and the connector kit will be. The MIT license does not cover the Ziffr mark, wordmark or name ([trademark note](../../packages/design-tokens/brand/TRADEMARK.md)). Why: [ADR 0002](../adr/0002-source-available-license.md).
