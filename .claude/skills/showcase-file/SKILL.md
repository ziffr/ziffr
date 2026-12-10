---
name: showcase-file
description: Write or change a Ziffr Showcase File (showcase.json plus brief.md): a made-up Organisation with Workspaces, people, Metrics, Dashboards, Decks and history. Use when asked to make, extend or fix a Showcase, a demo company or a sector file.
---

# Writing a Showcase File

A Showcase File is a folder (`showcase.json`, `brief.md`, `logo/`) that the Showcase Runner builds into a made-up business. You write and check the file; a person runs it.

## Steps

1. Read `docs/guides/showcases.md` (the format, the order, the field reference, the limits). The schema is `packages/showcase/schema/showcase.schema.json`.
2. Run `pnpm showcase vocabulary`. Take every shape, unit, role, channel, Pack and template word from it.
3. Start from the closest example: `pnpm showcase new <folder> --from fund|kestrel-precision|boreal-chemicals|alpenflug-rescue`. It writes a brief to fill in, a header comment and a `meta` block.
4. Write `brief.md` first: who they are, Workspaces, people, numbers that matter, the story, the look, the connections.
5. Then write `showcase.json` to match the brief, from the outside in: Organisation and Theme, one Workspace, people, Metrics, Dashboards and Decks, Offers, history. Use a `forEach` loop for Workspaces of one shape.
6. Run `pnpm showcase check <folder>` and fix every mistake it lists until it is clean. Use its did-you-mean.
7. Run `pnpm showcase explain <folder>` and read it against the brief: counts, Owners and Shares, and the connections a person must make.
8. Hand the folder to a person to run: `pnpm showcase run <folder> --as <admin email>`. Do not run it yourself; it needs an Installation Admin and a database. `pnpm showcase doctor` says why a run will not start, and whether the built app is stale. Tell the person to draft with `run` and to finish with `pnpm showcase gate <folder> --as <admin email>` (the browser check of the built app) before the Showcase is shared.

## Rules

- Comments (`//`, `/* */`) are allowed; trailing commas are not. Fill the `meta` block (name, version, author, licence). The file belongs to its author: it stays in their own private git repository; only the format and tools are MIT.
- Made-up everything: no real people, companies, figures or addresses. Every address ends in `.invalid`.
- Never write a secret, key, token or password. Feeds and Connectors are intent only; the file holds no key.
- A Derived Metric's formula names Metrics by `id`: `{gross-profit}`.
- Metrics owned and shared: say nothing and everyone sees their Workspace; write `shares` only for exceptions.
- Offers between Workspaces are built. An offered Metric on a widget, Deck or analysis is not built yet: do not write it.
- Workflows, Alerts and `history` are records; nothing is sent.
- Use GLOSSARY words: Workspace, Organisation, Metric, Offer, Share, Owner, Approver, Stand-in, Prompt, Theme, Pack.
- Limits: file at most 1,000,000 bytes, logo at most 150 KB (PNG or JPEG), at most 50 Workspaces, 5,000 Metrics in all.

## Checklist before you hand over

- [ ] `brief.md` is written and the file matches it.
- [ ] `pnpm showcase check <folder>` is clean.
- [ ] `explain` reads as the brief says.
- [ ] No real names, no secrets, every address `.invalid`.
- [ ] `meta` is filled in; no offered Metric on a widget.
- [ ] You told the person what to connect by hand and which command to run.
