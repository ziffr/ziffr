---
name: showcase-file
description: Write or change a Ziffr Showcase File (showcase.json plus brief.md): a made-up Organisation with Workspaces, people, Metrics, Dashboards, Decks and history. Use when asked to make, extend or fix a Showcase, a demo company or a sector file.
---

# Writing a Showcase File

A Showcase File is a folder (`showcase.json`, `brief.md`, `logo/`) that the Showcase Runner builds into a made-up business. You write and check the file; a person runs it.

## INTERVIEW MODE

Use this mode when the person says "interview me" or "grill me", or has no brief yet. You ask; they answer; the brief comes out of the answers. Do not expect a finished brief.

1. Read the questions: `packages/showcase/src/brief-questions.ts` (or run `pnpm showcase questions --json`). They are in the order to ask: who, Workspaces, people, numbers, story, work, look, connections. 14 core questions; the follow-ups (`askIf`) apply only when an earlier answer says so (more than one Workspace, outside partners, a regulated business).
2. If the person pastes research text (a website, call notes), read it first and pre-fill every answer it gives (`research` says what to look for). Say what you took from it, ask them to confirm those in one go, and then ask only about the gaps.
3. Ask one question at a time, in its plain words. With each question, offer the recommended answer for the sector closest to theirs (`suggested`) so they can say "yes" or change a word. Say in a few words why you ask (`why`).
4. Challenge a vague answer once, with the question's `challenge` or your own: "What range is normal for OEE, and what would a bad month look like?" A number needs a unit, a range and a bad month; a threshold needs a value and a direction.
5. Skip a follow-up whose condition is not met. Skip a core question the research text already answers fully. Stop when you know enough to write all eight sections; do not ask for the sake of asking.
6. Play the brief back in about 10 lines (one for each section) and ask the person to confirm or correct it.
7. Only then write `brief.md` into the folder (`pnpm showcase new <folder> --from <closest example>` makes the folder). Use the section headings of the sector briefs under `docs/guides/examples/showcases/`.
8. Only after the person confirms the brief, draft `showcase.json` (the Steps above), run `pnpm showcase check <folder>` until it is clean, run `pnpm showcase explain <folder>`, and hand the folder over to run: `pnpm showcase run`.

Rules of the interview: never invent a real person, company, address or figure (every address ends in `.invalid`; made-up names only); a suggested answer is a suggestion, not an answer, until the person agrees; WhatsApp is not a stored channel, so Telegram stands in; an offered Metric on a widget (`"<workspace>/<metric>"`) passes `check` and `explain`, but the Runner does not build it yet (spec 0100), so say so and keep the chart in the sending Workspace. A person without Claude gets the same questions from `pnpm showcase new <folder> --interview` (writes `brief-interview.md`).

## Steps

0. No brief yet, or asked to interview? Use INTERVIEW MODE above first.
1. Read `docs/guides/showcases.md` (the format, the order, the field reference, the limits). The schema is `packages/showcase/schema/showcase.schema.json`.
2. Run `pnpm showcase vocabulary`. Take every shape, unit, role, channel, Pack and template word from it.
3. Start from the closest example: `pnpm showcase new <folder> --from fund|kestrel-precision|boreal-chemicals|alpenflug-rescue`. It writes a brief to fill in, a header comment and a `meta` block.
4. Write `brief.md` first: who they are, Workspaces, people, numbers that matter, the story, the look, the connections.
5. Then write `showcase.json` to match the brief, from the outside in: Organisation and Theme, one Workspace, people, Metrics, Dashboards and Decks, Offers, history. Use a `forEach` loop for Workspaces of one shape.
6. Run `pnpm showcase check <folder>` and fix every mistake it lists until it is clean. Use its did-you-mean.
7. Run `pnpm showcase explain <folder>` and read it against the brief: counts, Owners and Shares, and the connections a person must make.
8. Hand the folder to a person to run: `pnpm showcase run <folder> --as <admin email>`. Do not run it yourself; it needs an Installation Admin and a database. `pnpm showcase doctor` says why a run will not start, and whether the built app is stale. Tell the person to draft with `run` and to finish with `pnpm showcase gate <folder> --as <admin email>` (the browser check of the built app) before the Showcase is shared.

9. After `explain` is clean, run `pnpm showcase handover <folder>`: it writes `handover.md`, the customer-facing document (what they are looking at, people and what each sees, where each number would come from, what setting up involves, next steps, author and licence). Add a `meta.tour` list (5 to 8 steps, written for the customer) for a guided tour. Read it once: it must hold no seed, comment, `meta.note`, workaround or sales intent. Never send `brief.md` or `showcase.json` as the handover.

## Rules

- Comments rule: comments are allowed in `showcase.json` and every non-obvious choice carries a one-line "why" comment tied to the brief: workarounds for known format limits (`// WhatsApp is not a stored channel yet; Telegram stands in`), story hooks (`// brief: the moulding plant is the problem child: scrap rises from month 14`), number choices (seed, range, seasonality, the bad month and the question it came from), structure choices (why an Offer exists, why a person is a Guest, why an Approver has a Stand-in), and at the top of each Workspace a pointer to the brief section it implements. See the four examples. Comments never change meaning, and the handover never prints them.
- Comments (`//`, `/* */`) are allowed; trailing commas are not. Fill the `meta` block (name, version, author, licence). The file belongs to its author: it stays in their own private git repository; only the format and tools are MIT.
- Made-up everything: no real people, companies, figures or addresses. Every address ends in `.invalid`.
- Never write a secret, key, token or password. Feeds and Connectors are intent only; the file holds no key.
- A Derived Metric's formula names Metrics by `id`: `{gross-profit}`.
- Metrics owned and shared: say nothing and everyone sees their Workspace; write `shares` only for exceptions.
- Offers between Workspaces are built. An offered Metric on a widget (`"<workspace>/<metric>"`) is built by the Runner on a Dashboard widget (spec 0100): the Offer must exist and the receiving Workspace must be a member; see the Fund example. Decks and analyses are not built yet.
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
