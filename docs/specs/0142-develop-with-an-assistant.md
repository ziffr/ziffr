# 0142: Develop with an assistant, then move the work

> **2026-12-29:** the owner removed every "signed in recently" requirement, together with the second factor. The current session is enough; where this spec asks for a recent sign-in or a code, read that. Role checks, typed names, rate limits and audit lines stay.

**Status:** in progress. Approved by the owner 2026-12-28. Tracking issue: #3807. Keys and what an assistant may do get a security review.

## Why

A partner, a Ziffr developer or a customer's developer runs their own stack with Ziffr and the bundled automation tool (n8n). They want to say what they need and have their assistant build it in both: Workspaces, Metrics, dashboards, Feeds, automations and the links between them. Then they move the work to where it runs.

Today an assistant can build much of the Ziffr side, but cannot create a Feed or its key, and nothing connects it to the bundled n8n.

## What we want

1. **Develop** on one's own stack by talking to an assistant. Nothing a developer can do in n8n is out of reach.
2. **Test and sign off** on that stack: Promotion between its Workspaces (spec 0136), with automations connected to Metrics so the whole way of a number is proven.
3. **Move** the work: the Workspace to hosted Ziffr, or the Workspace and the automations to another self-hosted stack.
4. **Choose the assistant.** Partners and customers use the assistant they like, the way they like. None is preferred or required.

5. **Stay small.** The self-hosted stack uses as little memory, processor and disk as it can.

Building by hand on the live server with the normal sign-in stays as it is.

Not part of this spec: Promotion between Installations.

## 1. Connecting an assistant to a stack

| To | How |
| --- | --- |
| Ziffr | its MCP Server, as today, with the person's own access |
| n8n: build, change, test and publish automations | n8n's own MCP server, switched on by the self-install |
| n8n: what that cannot do (import a file, create or delete a credential) | n8n's public API, with a key the owner makes once |
| Feeds and moving | a small local MCP server of ours, the **stack helper** |

- The self-install switches n8n's MCP server on and says, in one guided step, how to make the API key and where to put it. The key lives in the assistant's settings on the developer's machine, never in a chat, a repository or Ziffr.
- The assistant acts as the n8n owner. A second n8n user would not see the owner's automations in the free edition.
- No shell access and no database changes. Everything goes through MCP or an API, so a chat client without a terminal can do the whole job.
- Signing in to another system (OAuth) is always the person's click. The assistant gives the steps.

**What this gives away, said in the guide:** the n8n API key is full control of that n8n, including running automations that use its stored sign-ins. The guide recommends an end date and says how to revoke it. n8n's MCP server only reaches automations marked for it.

### Open to any assistant (a requirement, not a hope)

- **Open standards only.** Everything is reachable through MCP or a documented HTTP API. No step needs a feature of one vendor.
- **Guidance travels with the servers.** What an assistant should know (how to build a Feed, how to move work) is offered as MCP prompts and plain text files, the same for all. A package for one vendor, such as a Claude skill, may wrap that text but never holds anything extra.
- **The stack helper also works by hand.** Each of its actions is a command too, so a developer can script it or use no assistant at all.
- **Our words stay neutral.** Screens and guides say "your assistant"; named products appear only as examples with what was tried.
- **Tried, not assumed.** Before release the whole way is run with at least: one Claude client, one assistant of another vendor, and one local model. The guide says which worked, which did not, and on what date.

| Assistant | Expectation |
| --- | --- |
| Claude Code, or another paid coding agent | needs that vendor's plan or API credit |
| A free chat client that runs local MCP servers | works within its limits |
| A local model with an MCP client | can connect; quality with long, multi-step work is untested |

A weaker model may get a step wrong. The safeguards therefore sit in Ziffr and the stack helper (confirmations, shown differences, put back), never in the assistant's instructions alone.

## 2. A Feed, confirmed once

An assistant still never makes a key, and never sees one.

1. The stack helper starts: it creates a secret verifier that stays with it, and the assistant **proposes** a Feed: name, Metrics, the figure each one takes, schedule and template. Proposing creates nothing.
2. The helper opens Ziffr's confirm page in the person's browser. The person who proposed it confirms there, signed in.
3. Ziffr makes the Feed, adds it as Submitter, and returns a one-time code to the helper's own address on this machine (`127.0.0.1`). The code does not pass through the chat or a tool result.
4. The helper exchanges code and verifier for a **keyless** template and, separately, the Feed Key. It puts the key into an n8n credential and the template into n8n.

The code alone is useless, so a stranger or the assistant cannot redeem it. Where the browser cannot reach the helper, the person types the code into the helper's own prompt.

### What the build must meet (design review, 2026-12-28)

- **Propose:** its own scope, `feeds:propose`, ticked separately; `feeds:write` stays closed to assistants. The person must be an Owner or Admin.
- **Confirm:** only the proposer, on screen, with the second factor where required; refused for anything acting through a key, including a key's creator; never through `confirm_proposal`. Role, Metrics and template are checked again, and a change since display refuses.
- **Create:** all or nothing, once on a double click. The key is made when claimed, so an unclaimed code leaves no live key.
- **Code:** at least 128 random bits, stored as a hash, bound to proposal, Workspace, person and verifier; 10 minutes; used once. Never in a log, the Audit Log, an email or the proposal's status. A new code needs another click and cancels the old one.
- **Claim:** its own `POST` endpoint, not stored by anything in between; refuses Access Keys and assistant tokens; the confirmer must still be Owner or Admin. Every failure answers the same. A lost answer means revoking that key and confirming again.
- **Helper:** Ziffr's and n8n's addresses come from its own settings, never from a tool argument; HTTPS or this machine only; no redirects. No tool result or error holds code, verifier or key. The n8n credential is limited to Ziffr's host where n8n supports it.
- **Confirm screen:** Workspace, the connection that proposed, Feed (new or existing), every Metric with its figure and current Submitters, schedule with time zone, template, sheet location, the key's end date, and "this lets a program write values to these Metrics". Proposed text is plain text and marked as the assistant's.
- **Limits:** 10 open and 30 proposals a day per person, expiry after 7 days, at most 50 Metrics; claims limited per address and per proposal.
- **Audit:** proposed, confirmed, declined, new code, claimed, claim failed, key created; no secrets. The confirmer is told when a claim succeeds.
- **Demo and trial:** the demo refuses every step; a trial's Feed and key limits apply before anything is made.

An assistant with full n8n access could still make n8n send a stored credential elsewhere. The guide says so.

## 3. Moving

### The Workspace

| Way | Carries | Limits |
| --- | --- | --- |
| Workspace Export (spec 0111) | definitions, values, people | makes a new Workspace; no Feeds; into hosted Ziffr an operator imports it |
| Starter Kit offered to a Workspace (spec 0005) | definitions | an update does not change Metrics and dashboards already made from it |
| **New: the assistant applies the definitions** | definitions | what MCP cannot write (see ticket 2) |

The new way needs no new transfer format: the assistant is connected to both stacks, reads the development Workspace and writes the live one through Ziffr's MCP Server, with the person's permissions there.

- It moves what Promotion calls definitions (spec 0136, "What moves and what stays"). Values, people, Shares, Feed Keys and sign-ins never move.
- Parts are matched by slug, or by name where there is no slug. A part that matches is changed, never copied. An unclear match is asked, not guessed.
- Before writing, the person sees what is new, changed and the same, and says yes once.
- What could not be written is listed. Nothing is left out silently.

The Workspace Export stays the way to move values and history.

### Automations (self-hosted target only)

- The stack helper **exports** a development automation to a file: no secrets, no credential ids, and the development settings marked as such.
- On the target it **creates** the automation, or **overwrites** the one it made before. No second copy.
- Overwriting keeps the live values of the **Settings** node, the live credentials of each node, the schedule and whether it is switched on. A new node that needs a credential is named, and the automation stays off until it has one.
- The previous live version is saved to a file first, and one command puts it back.
- If someone changed the live automation by hand, the helper shows the difference and asks.
- A node that now sends a kept credential to another host is shown and needs its own yes.

Automations offered with a Starter Kit keep their own, stricter rule (never overwrite a changed or switched-on one). That path does not change.

### Linking again

Names and ids differ between stacks. The developer's folder holds a **link file** per target: which development Metric and automation is which live one, and each Feed's Metrics, figures, schedule and template. It holds no key, value or sign-in.

On a move the helper proposes the links, asks only about what it cannot match, proposes the Feeds (section 2) and finishes with Ziffr's **Check my setup**.

## 4. As small as it can be

The stack today asks for about 1 GB of free memory without its optional parts (`docker/README.md`). This work must not grow it.

- **No new service on the server.** The stack helper runs on the developer's machine, and only while it is used. n8n's MCP server is part of the n8n that already runs.
- **Optional stays optional.** The automation tool and the PDF maker stay switched off unless chosen. A local model is never part of the stack.
- **Measure first.** Idle and working memory, processor and download size are measured per service, with and without automations, on a clean machine.
- **Then cut.** Go through the measurements: settings of the database and the app, what n8n loads and keeps (execution history above all), image sizes, and services that can start only when needed.
- **Then hold the line.** The measured figures become the stated requirement and a budget that the self-install test checks, so a later change that exceeds it fails.

Safety is not traded for size: nothing that protects data or keys is dropped to save memory.

## 5. Automations in the Marketplace

A Starter Kit's automations are listed, downloaded and installed with it (owner, 2026-12-28). This is the format the Marketplace and the partner portal are built against.

### The file

`ziffr.pack/9` is `ziffr.pack/8` plus `flows`: 1 to 30 entries `{ "file": "weekly.json", "sha256": "<64 hex>" }`. `file` is the name under `flows/`, each once (ignoring case); `sha256` is over the flow's exact text in UTF-8. The file states `"ziffr": ">=0.59"`, so an older Ziffr refuses it in words. The Marketplace signs the SHA-256 of the file, so the signature covers every flow listed. Earlier formats carry no flows and keep working.

### Travelling

The flows travel beside the file as `[{ "file", "text" }]`:

| Where | How |
| --- | --- |
| Hand-over (`POST publish`) | An extra field `flows`: the array as JSON, in UTF-8, in base64url. Only for a /9 file |
| Version answer and signed download | An extra field `flows`: the array |

Limits: 30 flows, 512 KiB each, 2 MiB together. A receiver holds them to the file with `checkCarriedFlows` (`@ziffr/pack/carried-flows`): exactly the listed names, each with its hash, and the rules of `check-kit` (no credentials, no run data, no secret, no personal address). **The Marketplace runs it on every Hand-over and upload**, before it keeps or signs anything; `readHandOver` holds the transport only.

### Held for a person

The Marketplace builds each flow's report with `flowReport` and decides with `heldFlows` (`@ziffr/pack/flow-hold`): a listing is held when a report flags anything (another destination, a copy, code, an address it cannot tell, a step it does not know), unless the same publisher’s earlier approved version of this Starter Kit had the same flow. An update goes through unheld only if the flagged automation is unchanged: its name, destinations, flags, installed steps (where they sit on the canvas and their ids aside), wiring and settings. A model's second opinion may only add warnings. No automation is called safe.

### Installing

Ziffr checks the signature, then the flows against the file, shows the same report as for a Kit Offer and installs only after the person confirmed the flows. They are downloaded and put in with `install-flows`, switched off and without credentials.

## How we know it is done

On two fresh self-hosted stacks, with an assistant and no shell on either server:

1. From one sentence, a Workspace with Metrics, a dashboard, a Feed and an automation is built on the first, and a test value arrives.
2. It is moved to the second; a value arrives there after one confirmation per Feed and the person's own sign-ins.
3. A change to the automation and to a Metric is moved again. Both change in place, live settings and sign-ins stay, and the old automation can be put back.
4. The Workspace part alone is moved to a Workspace on a hosted-style Installation.
5. The stack's resource use is measured before and after, is no higher with this work, and the README states it with and without automations.

## Tickets

1. Self-install: n8n's MCP server on, API key step, guide. Check on the bundled n8n version what MCP and the API can each do.
2. Gap list: every definition of spec 0136 against what Ziffr's MCP Server and API can read and write; add what is missing, each core operation with its database test.
3. Feed proposal, confirm screen and claim code (core, API, MCP, app). Security review.
4. Stack helper: import a template, claim a Feed, create credentials.
5. Stack helper: export, create, overwrite and put back automations; the link file.
6. Moving a Workspace's definitions: the compare and apply flow, as an MCP prompt and plain text any assistant can follow.
7. Guides: connecting, developing, moving; the guidance as MCP prompts and plain text; the runs with Claude, another vendor and a local model.
8. Footprint: measure, cut, state the requirement and check it in the self-install test.

## Decided (owner, 2026-12-28)

1. The stack helper is **our own**, so keys stay out of the chat and live settings survive an overwrite.
2. Into hosted Ziffr, moving **definitions only** is enough for now. History still goes by Workspace Export and an operator.
3. Moving with an assistant is **free**: it only uses what the person may already do.
4. The assistant is the **person's choice**.

## Open

- **n8n's license:** whether partners may develop for customers on their own n8n is asked of n8n before the guide says so.
