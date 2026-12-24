# 0137 Documentation structure: one set per reader

Status: built 2026-12-23. Builds on the structure review parked on 2026-12-11 and replaces its grouping.

## The problem

The docs site has 11 groups named after parts of the product (API, SDK, MCP, Feeds, Webhooks, Packs and Themes). A reader arrives with a job ("get our CRM numbers in", "invite my team", "publish a Pack") and has to guess which group holds it. The user guide's largest chapters mix several jobs: Metrics, Workspace settings and Dashboards are each 700 to 1,100 lines.

## The sets

One set per reader. Each page belongs to exactly one.

| Set | Reader | Answers | Holds |
| --- | --- | --- | --- |
| **Start here** | Anyone new | What is this, how do I get my first number, where do I practise, how do I … | What Ziffr is, Getting started, the Practice Workspace, a task finder |
| **User guide** | People who give, read and share numbers | How do I do it on screen | Metrics, values, Workflows, Dashboards, Analyze, decks, Actions, hierarchies, Release Lists, your settings |
| **Integration guide** | Whoever connects a system or a tool | Which way in or out, with a worked example | A route chooser, one section per way in and out, links to the deep pages (API, MCP, Feeds, Webhooks, chat apps, email, exports, templates) |
| **Admin guide** | Workspace and Organisation Owners and Admins | How do I run it for my team | People and roles, who sees what, channels, plans and billing, records and retention, Organisations, moving |
| **Marketplace guide** | People who use or publish Packs | How do I get a Pack, make one, publish one | Find and set up, Starter Kits, create, publish, review, Showcases, themes and view designs in Packs |
| **Self-hosting** | Whoever runs the server | How do I install and keep it running | Install, settings, email, jobs, usage, upgrades, the Installation admin |
| **Reference** | Developers and auditors | What exactly exists | REST API, MCP tools, SDK, schemas, methods, how numbers are judged, security |
| **Contribute and brand** | Contributors | How do I help | As today |

## Decisions

1. **Guides route, deep pages explain.** The integration, admin and marketplace guides are short paths through the job with one example each. Detail stays in one place and is linked, never copied, so it cannot drift apart.
2. **The user guide stays `docs/user-guide`.** The app shows it at `/guide` and the Help panel, and CI ties each chapter to the screens it describes. Splitting a chapter means splitting its `screens:` and `covers:` lines with it.
3. **No published address dies.** The app, the Tips by email and outside pages link to `docs.ziffr.net`. Every moved page gets a redirect.
4. **Examples come from the Northwind demo company**, which every person has as their Practice Workspace.
5. **No screenshots.** Links to the live page instead.

## Work

1. Bring today's pages up to date with what shipped (done first, so nothing stale is moved).
2. Write the integration, admin and marketplace guides, and the Start here pages with the task finder.
3. Revamp the user guide: split the three large chapters into job-sized chapters, put the chapters in the order a new person needs them.
4. Regroup the docs site into the sets above, with redirects.
