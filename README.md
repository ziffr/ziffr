# Ziffr

[![Latest release](https://img.shields.io/github/v/release/ziffr/ziffr?label=release)](https://github.com/ziffr/ziffr/releases/latest)
[![License: BSL 1.1](https://img.shields.io/badge/license-BSL%201.1-blue)](LICENSE)
[![Good first issues](https://img.shields.io/github/issues/ziffr/ziffr/good%20first%20issue?label=good%20first%20issues)](https://github.com/ziffr/ziffr/labels/good%20first%20issue)

**Ziffr keeps the record of your numbers.** Paperless keeps your documents; Ziffr keeps your numbers. Define the numbers you care about. Ziffr asks people for them when they are due, or people and systems send them in on their own. Every value is kept with its history, where it came from and what people said about it, so a person or an AI assistant can look up any number from any month, without a data warehouse or a BI system. For one person, a team or a business.

- **Ask once, keep it.** A Workflow asks the right people each period, reminds whoever forgets, has unusual values approved and can lock the period. People answer where they already are: a form link, an email reply, Slack, Telegram or Microsoft Teams. No account needed.
- **Look it up, also for agents.** Search for "cost august" and get the value, how it came to be and the discussion about it. An AI assistant reads the same numbers through the MCP server, with the rights of its person, instead of running a live query on every question.
- **Yours to run.** Two commands start it with Docker. Source-available, with every version turning AGPL after three years.

Ziffr is in its `0.x` releases: used and tested, but names and settings may still change between versions. See the [releases](https://github.com/ziffr/ziffr/releases) for what each version brought, and the [Preview](https://github.com/ziffr/ziffr/releases/tag/preview) for what is coming in the next one.

![A dashboard in Ziffr: revenue, margin, cost and support tickets, marked on target or too high, with a cost trend, its notes and forecast and a table of revenue by month](docs/images/dashboard.webp)

## What it does

- **Collecting.** Define Metrics from scratch or from the Metric Catalog, with targets, Polarity and a In-period Aggregation. Values come in through each Submitter's personal form link, by email replies, by replying in [Slack](docs/guides/slack.md), [Telegram](docs/guides/telegram.md) or [Microsoft Teams](docs/guides/teams.md), in a sentence such as "KW 46: 2" (in six languages), from a pasted or dropped spreadsheet, through the [API](docs/guides/api.md), from another system such as a CRM or a data warehouse through a [Feed](docs/guides/feeds.md), or from an AI assistant, such as Claude.ai, through the [MCP server](docs/guides/mcp.md). Contacts without an account submit too.
- **Workflows.** Ask Submitters when a period closes, remind before the Due Date, ask a Stand-in or tell the owner when a value is late, have Unusual Values approved, and lock the period if you want that. They run on their own once a day, at 08:00 in the workspace's time zone unless you choose another hour ([scheduled jobs](docs/guides/jobs.md)).
- **The record.** Every value keeps who sent it, when, through which Source and what happened to it: replaced, Correction proposed and accepted, approved, locked. Questions and tasks on a value are answered in a Thread or by replying to the email. Search (⌘K) finds a value by words such as "churn march 2026". In a Workspace you keep, Ziffr deletes no value on its own; a Retention per Metric can condense or delete old values, only when you turn it on.
- **Seeing the numbers.** Drag-and-drop dashboards of Widgets and Findings, read as a grid or top to bottom, Snapshots that fix a dashboard to one period, an Analysis Canvas (forecast, correlation, drivers), comparisons against earlier periods and targets, and decks exported to PowerPoint or PDF.
- **Telling you.** Alerts tell a person when a value reaches a share of its target, crosses a number, changes more than expected or is not in on time. Signed Webhooks and ready-made n8n templates carry questions and tasks to other tools.
- **Your own Views and Analyses, without code.** [View Designs](docs/guides/view-designs.md) and [Analysis Recipes](docs/guides/analysis-recipes.md) are plain files Ziffr checks and draws with its own renderer and verified functions. [Packs](docs/guides/packs.md) bundle Metrics, dashboards, Workflows and more for others to install.
- **Teams.** Workspaces with Owners, Admins, Members and Guests; sharing with people and Groups; invitations by email or link; handover when someone leaves; View Links for people outside; an Audit Log of who changed who sees what.
- **For programs and assistants.** A versioned REST API with Access Keys, limits and an Access Log, a TypeScript SDK ([`@ziffr/sdk`](https://www.npmjs.com/package/@ziffr/sdk)) and an MCP server ([`@ziffr/mcp`](https://www.npmjs.com/package/@ziffr/mcp), or `/mcp` on your own Ziffr for Claude.ai). Feeds send values from your own systems with [`@ziffr/feed-kit`](https://www.npmjs.com/package/@ziffr/feed-kit) and [`@ziffr/feed-sql`](https://www.npmjs.com/package/@ziffr/feed-sql).

| | |
| --- | --- |
| ![A Period Record: Cost for September 2026, submitted by email, corrected after a question and locked, with the Thread about it](docs/images/record.webp) | ![A Workflow: its due date and the steps ask, remind, escalate and check, beside the Metrics on it and where each stands](docs/images/workflow.webp) |
| **The record of one value**: who sent it, the Correction, the lock and the Thread | **A Workflow** that asks for each value, reminds, checks and has it approved |
| ![Search for "cost september" finds the values of Cost and Cost per order for September 2026, and both Metrics](docs/images/search.webp) | ![The Analysis Canvas answering "What moves Cost?": the change in cost against what the fit expects, the share of Revenue and Support tickets, and the finding in plain words](docs/images/analyze.webp) |
| **Search** finds a value by words, such as "cost september" | **The Analysis Canvas**: forecast, correlation and drivers |

The screenshots show the demo's made-up online shop.

## Try it

Three ways in. Only [changing Ziffr itself](#contributing) needs a clone of this repository.

### Look

**[demo.ziffr.net](https://demo.ziffr.net)**, nothing to install. "Try the demo" opens a made-up 15-person online shop, without an account; everyone shares it, and what visitors change is gone within 15 minutes. Its data is generated relative to today, so last month's cost spike stays last month. Switch between its people with "Viewing as". The guided tour on Home walks through looking at a dashboard, seeing what others see, analysing, opening a deck, capturing a value and defining a Metric. For a Workspace of your own, [hosted Ziffr](https://app.ziffr.net) has a 14-day trial.

**The user guide.** [docs/user-guide](docs/user-guide/01-what-ziffr-is.md) explains Ziffr without technical words: what it is, its ideas, how it is built and connected, templates, getting started, how numbers are kept, the screens one by one, and a glossary taken from GLOSSARY.md. The app shows it at `/guide`.

### Build for Ziffr

The developer stack is Ziffr, Automation and a mail inbox on your own machine, for building automations, Feeds, Packs or programs against Ziffr. One command:

```sh skip="sets up a developer stack with Docker"
curl -fsSLO https://github.com/ziffr/ziffr/releases/latest/download/dev-stack.sh && sh dev-stack.sh
```

You need Docker with Compose 2.24 or newer, `curl`, and about 2 GB of free memory. No Node and no clone. It asks a few questions and leads you to the first sign-in. More: [A developer stack](docker/README.md#a-developer-stack).

### Starter Kits and the Marketplace

A Starter Kit is a ready-made setup in one file: Metrics, dashboards, decks and Workflows, with no code. You can browse the [Marketplace](https://marketplace.ziffr.net) without an account. To publish your own, make a draft under **My Starter Kits** and choose **Publish**, on the developer stack or on app.ziffr.net. You need an email address and an authenticator app; the Marketplace mails its code to you itself, so it does not arrive in the developer stack's mail inbox. More: [Marketplace guide](docs/guides/marketplace-guide.md).

### Run it for real

```sh skip="installs Ziffr with Docker"
curl -fsSL https://github.com/ziffr/ziffr/releases/latest/download/compose.yml -o compose.yml
docker compose up -d                       # http://localhost; set ZIFFR_DOMAIN in .env for https on your domain
```

You need Docker with Compose 2.24 or newer and about 1 GB of free memory, about 2 GB with Automation. [docker/README.md](docker/README.md) has the settings, upgrades and backups. [Running Ziffr yourself](docs/guides/self-hosting.md) also covers running it against your own Supabase project, with a checklist for production.

### Developer stack or compose install?

It is the same Ziffr from the same containers. The developer stack is the compose install, already set up for building things. To use Ziffr, take the compose install; to build flows, Starter Kits or assistant setups, take the developer stack. The compose install also has a [guided installer](docker/README.md#start), `install.sh`, that asks for its settings.

| | Developer stack | Compose install |
| --- | --- | --- |
| For | Building flows, Starter Kits or assistant setups | Using Ziffr |
| Ziffr and its database | The same | The same |
| Demo | Offered on `localhost`; off on a domain unless `ZIFFR_DEMO=1` | Offered on `localhost`; off on a domain unless `ZIFFR_DEMO=1` |
| Built-in test inbox (Mailpit) | Yes | Yes |
| Automation (runs on n8n) | Always on | Optional |
| Ready-made flows | Loaded for you, switched off | You import them |
| AI assistant | The script sets it up after your yes | You [set it up](docker/README.md#let-your-assistant-build-automations) |
| ngrok tunnel | Not offered by the script | [Optional](docker/README.md#a-tunnel-with-ngrok), without a domain |
| Reached at | `http://localhost:8180`, from this machine only. Or a server of your own with two host names | `http://localhost`, or `https` on your domain |

## Not there yet

- [WhatsApp](docs/guides/whatsapp.md) is a preview that whoever runs Ziffr switches on, and it has not yet been tried with a real Meta account.

## Contributing

To change Ziffr itself you need a clone and:

- Node 22 or newer.
- pnpm 10, which `corepack enable` provides (on Node 25 and newer, run `npm install -g corepack` first).
- Docker, running.
- The Supabase CLI, version 2.116.0. `pnpm install` brings it (`pnpm exec supabase` runs it).

```sh skip="starts the whole development setup"
git clone https://github.com/ziffr/ziffr.git && cd ziffr
pnpm install
pnpm prototype          # local Supabase (ports 554xx) and your code on http://localhost:3000
pnpm prototype:reset    # wipe the local database and re-seed the demo
pnpm prototype:stop     # stop local Supabase
```

To have Ziffr's own mail land in the local test inbox at http://127.0.0.1:55424, copy `.env.example` to `.env.local` and set `ZIFFR_SMTP_URL=smtp://127.0.0.1:55425` and `ZIFFR_MAIL_FROM`.

Before you push:

```sh skip="runs CI's checks"
pnpm typecheck && pnpm lint && pnpm test
pnpm --filter @ziffr/core test:db          # needs the local Supabase
```

Start with [CONTRIBUTING.md](CONTRIBUTING.md). [AGENTS.md](AGENTS.md) has the rules for coding agents, [GLOSSARY.md](GLOSSARY.md) the words Ziffr uses, `docs/specs/` what was built and why, `docs/adr/` the decisions, and [the threat model](docs/security/threat-model.md) who may see what.

## License

Ziffr is **source-available** under the [Business Source License 1.1](LICENSE): use it, change it and run it yourself, also commercially inside your organisation; offering it to others as a hosted or managed service is reserved. Consultants may set it up and support it for a client, but not run it for them ([ADR 0009](docs/adr/0009-no-managed-service-by-others.md)). Each version becomes AGPL-3.0 three years after release. The paid features in [`ee/`](ee/README.md), such as Release Lists, are not under the BSL but under a [license of their own](ee/LICENSE), whose text is still to be written: until then it grants no right beyond reading that code. The SDK, the MCP server, the feed kit, the SQL, GitHub and usage Feeds, the Pack format, the extension kit, figures and the design tokens are MIT, and the connector kit will be. The MIT license does not cover the Ziffr mark, wordmark or name ([trademark note](packages/design-tokens/brand/TRADEMARK.md)). Why: [ADR 0002](docs/adr/0002-source-available-license.md).
