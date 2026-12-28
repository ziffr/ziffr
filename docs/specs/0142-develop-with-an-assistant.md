# 0142: Develop with an assistant, then move the work

**Status:** draft, 2026-12-28. Nothing is built. Needs a security review before building (keys and what an assistant may do).

## Why

A partner, a Ziffr developer or a customer's developer runs their own stack with Ziffr and the bundled automation tool (n8n). They want to say what they need and have their assistant build it in both: Workspaces, Metrics, dashboards, Feeds, automations and the links between them. Then they move the work to where it runs.

Today an assistant can build much of the Ziffr side, but cannot create a Feed or its key, and nothing connects it to the bundled n8n.

## What we want

1. **Develop** on one's own stack by talking to an assistant. Nothing a developer can do in n8n is out of reach.
2. **Test and sign off** on that stack: Promotion between its Workspaces (spec 0136), with automations connected to Metrics so the whole way of a number is proven.
3. **Move** the work: the Workspace to hosted Ziffr, or the Workspace and the automations to another self-hosted stack.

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

### Which assistants

Any client that speaks MCP. The stack helper must not depend on one vendor.

| Assistant | Expectation |
| --- | --- |
| Claude Code | needs a paid Claude plan or API credit |
| Claude Desktop, free account | local MCP servers work; usage limits apply |
| A local model with an MCP client | can connect; quality with long, multi-step work is untested |

Ticket 7 tries each and the guide says what really worked.

## 2. A Feed, confirmed once

An assistant still never makes a key on its own.

1. The assistant **proposes** a Feed: name, Metrics, the figure each one takes, schedule and template.
2. The person sees it in Ziffr and confirms once.
3. Ziffr makes the Feed, adds it as Submitter and hands out a **one-time claim code** that runs out after 10 minutes.
4. The stack helper exchanges the code for the filled template and writes it straight into n8n, with the Feed Key in an n8n credential.

The key never appears in the conversation. This matters most with a cloud model. Only Owners and Admins can confirm, as for Feeds today.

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

## How we know it is done

On two fresh self-hosted stacks, with an assistant and no shell on either server:

1. From one sentence, a Workspace with Metrics, a dashboard, a Feed and an automation is built on the first, and a test value arrives.
2. It is moved to the second; a value arrives there after one confirmation per Feed and the person's own sign-ins.
3. A change to the automation and to a Metric is moved again. Both change in place, live settings and sign-ins stay, and the old automation can be put back.
4. The Workspace part alone is moved to a Workspace on a hosted-style Installation.

## Tickets

1. Self-install: n8n's MCP server on, API key step, guide. Check on the bundled n8n version what MCP and the API can each do.
2. Gap list: every definition of spec 0136 against what Ziffr's MCP Server and API can read and write; add what is missing, each core operation with its database test.
3. Feed proposal, confirm screen and claim code (core, API, MCP, app). Security review.
4. Stack helper: import a template, claim a Feed, create credentials.
5. Stack helper: export, create, overwrite and put back automations; the link file.
6. Moving a Workspace's definitions: the compare and apply flow, as a skill for the assistant.
7. Guides: connecting, developing, moving; try the three kinds of assistant.

## Open questions

1. **Stack helper:** our own small one (proposed: it is what keeps keys out of the chat and keeps live settings on overwrite), or an existing community n8n MCP server plus instructions?
2. **First move to hosted Ziffr with history:** the Workspace Export needs an operator there. Is definitions-only enough for now (proposed)?
3. **Plans:** is the assistant-driven move free (proposed: yes, it only uses what the person may already do)?
4. **n8n's license:** partners developing for customers on their own n8n needs checking with n8n before the guide says so.
