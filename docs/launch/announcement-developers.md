# Launch announcement: for developers

Draft for Hacker News (Show HN), Reddit and dev.to. For the version for people who work with numbers see [announcement-business.md](announcement-business.md). Replace the `[…]` before publishing.

---

# Show HN: Ziffr, a record for your numbers with a REST API, MCP and Feeds (source-available)

Ziffr stores the values of the numbers a team cares about, per period, with history and provenance. People or systems send values in. Everyone else reads, shares and discusses them. Think Paperless, but for numbers instead of documents.

It is not a BI tool. A BI tool draws charts from data that is already in a database. Ziffr covers the numbers that are not: cost from the accountant, headcount from HR, churn from a spreadsheet. It asks for them, keeps every value with who sent it and what happened to it, and lets people discuss a value where it lives. It has dashboards, decks and analyses too, but the record is the point.

## What is in it

- **Input:** a form link per person, email replies, Slack, Telegram, Microsoft Teams (in preview), a sentence such as "KW 46: 2", a pasted spreadsheet, the REST API, Feeds, and MCP.
- **Workflows:** ask, remind, escalate to a Stand-in, hold unusual values for approval, lock the period. They run on their own each morning in the Workspace's time zone.
- **The record:** every value keeps its Source, its history and its Thread. Search finds "churn march 2026".
- **Output:** dashboards, Snapshots that fix a dashboard to a period, decks as PowerPoint or PDF, Alerts, signed webhooks, ready-made n8n templates, View Links.
- **Packs:** found on the Marketplace or passed on as a file. One file that adds Metrics, dashboards, Workflows and more. No code in it, and it has a checker.

## For programs and assistants

- A versioned REST API with Access Keys, limits and an Access Log.
- `@ziffr/sdk`, the TypeScript client.
- `@ziffr/mcp`, an MCP server, or `/mcp` on your own Ziffr for Claude.ai. The assistant works with the rights of its person.
- Feeds send values from your own systems: `@ziffr/feed-kit`, and `@ziffr/feed-sql` for SQL sources.
- One core. The UI, the API and MCP all call the same functions, which take the acting person first and check the Workspace and permissions themselves. Nothing queries the database on its own.

## Run it

```sh
curl -fsSL https://github.com/ziffr/ziffr/releases/latest/download/compose.yml -o compose.yml
docker compose up -d
```

Or try it first: [demo.ziffr.net](https://demo.ziffr.net) needs no account. [Describe the hosted offer at ziffr.net: to be filled in.] The self-hosting guide also covers running Ziffr against your own Supabase project.

## The license, plainly

Ziffr is source-available under the Business Source License 1.1. It is not open source. Each version turns AGPL after three years. The client libraries and kits (SDK, MCP, Feed kit, Pack kit) are MIT. You can run it in production, also commercially, inside your own organisation. Consultants may set it up and support it for a client, but not run it for them. You may not offer it to third parties as a hosted or managed service. The reasoning is in `docs/adr/0002-source-available-license.md`.

## Pull requests are welcome

These are the easiest ways in, from smallest to biggest:

1. **Write a Pack.** One JSON file, no code. Check it on your machine with the same checks Ziffr uses (`@ziffr/pack`). See `docs/guides/packs.md`.
2. **Write a Feed** for a system we do not cover yet. See `docs/guides/feeds.md`.
3. **Write a View Design or an Analysis Recipe.** Plain files that Ziffr checks and draws with its own renderer.
4. **Pick a `good first issue`.** They are small and say how to check that they are done. Comment on one before you start, so two people do not do the same work.
5. **Something bigger?** Open an issue or a Discussion first. A new concept starts with its words in `GLOSSARY.md`.

What to expect: the first pull request asks you to accept the [CLA](https://github.com/ziffr/ziffr/blob/main/CLA.md) with one click. Typecheck and lint must pass, and a new operation in the core needs a test against the database. `CONTRIBUTING.md` has the rest.

## Where it stands

Ziffr is at 0.x: used and tested, but names and settings may still change between versions. Not there yet: WhatsApp and ticket systems are simulated Connectors.

**[Repository](https://github.com/ziffr/ziffr)** · **[Demo](https://demo.ziffr.net)** · **[Contributing](https://github.com/ziffr/ziffr/blob/main/CONTRIBUTING.md)**
