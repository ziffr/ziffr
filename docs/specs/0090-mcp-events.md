# 0090 MCP Events: Ziffr tells a connected assistant

**Status:** draft. **Tracking issue:** none yet.

Written on 2026-12-07. The facts about the extension and its clients are from that day and move quickly: check them again before building.

## Problem

A connected assistant hears nothing from Ziffr. It only learns that a Task was given to its person, or that an Alert fired, when the person asks. A Personal Webhook (spec 0037) can reach a program, but the person has to build the receiving side themselves.

## What exists outside

- [SEP-3415, the Events extension](https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/seps/3415-events-extension.md) (`io.modelcontextprotocol/events`) is marked Final; the extension itself is still labelled draft or beta. It has three delivery modes: poll, push and webhook.
- [ChatGPT supports it](https://developers.openai.com/plugins/build/mcp-events), webhook delivery only, in Work chats on the web, in the desktop app's cloud Work chats and with dots. It accepts servers that connect with `initialize`, so the 2026-07-28 protocol revision is not needed.
- No Claude support was found. Claude Code has an open feature request.
- No released support in the TypeScript SDK was found.

## User stories

1. As a person, I tell my assistant "when someone asks me something in Ziffr, prepare an answer", once.
2. As them, I tell it "when my revenue Alert fires, look into why".
3. As them, I see in Ziffr what my assistant is told about, and I end it there.
4. As an Owner, I decide whether this is allowed in my Workspace.
5. As someone whose access changes, I know my assistant stops hearing at once.

## Decision proposed

Build **webhook delivery only**, as a second kind of Personal Webhook that the assistant itself sets up over `/mcp`. No new rule about who may see what: every send asks the same question a Personal Webhook asks (`personalWebhookMayHear`), as the person, at that moment.

### Events in the first version

| Event | When | Arguments | Payload |
|---|---|---|---|
| `action.created` | A Task or Question is given to the person | Workspace | Workspace id, Action id, kind, link |
| `alert.fired` | One of the person's own Alerts fires | Workspace | Workspace id, Metric id, period, link |

`value.recorded` and `value.unusual` follow only if the first two are used. "A value is due or missing" does not exist as an event today and needs its own design.

### No words in the payload

The payload carries ids and a link, never the text of a Question, a comment, a Metric's name or a value. The assistant reads those with the existing tools.

Why: the event can start work with nobody watching, and the assistant may hold write scopes. Text written by a colleague must not arrive as the thing that starts that work. It also keeps numbers out of the receiver's logs. This narrows the risk, it does not remove it, because the assistant still reads the text afterwards.

### Subscriptions

- `events/list`, `events/subscribe` and `events/unsubscribe` on `/mcp`, only for a connection of the kind `assistant`.
- A subscription belongs to that connection's Access Key. Revoked key, removal from the Workspace, ended trial or demo: no further send.
- It expires unless refreshed. Longest grant: 24 hours. "No expiry" is not granted.
- A connection with several Workspaces (spec 0089) names the Workspace by id in each subscription.
- Limits per person and per Workspace, like Personal Webhooks.

### Sending

- Reuse the webhook send queue, retries, send log and address checks (https only, public address, no redirect, judged at every send).
- New: [Standard Webhooks](https://www.standardwebhooks.com/) signing with the secret the client supplies (`whsec_`, 24 to 64 bytes). Our `sha256=` header stays for existing Webhooks.
- New: the signed verification challenge before the first event.
- Send the `terminated` notice when access ends. ChatGPT ignores it today.

### Not in this version

Poll and push delivery, local `packages/mcp` over stdio, Workspace Webhooks as MCP events, subscriptions made with a program's Access Key.

## Open questions

1. **Owner switch:** the same switch as Personal Webhooks, or one of its own? Proposed: its own, off by default, because the receiver is an AI service.
2. **Scope at consent:** does connecting an assistant include being told, or is it a separate tick? Proposed: a separate tick.
3. **Name:** the glossary has no word for this, and avoids "subscription" and "trigger" for Webhooks. Proposed: **Assistant Webhook**.
4. **When:** now for ChatGPT, or wait until Claude supports it? Proposed: do ticket 1 now, decide the rest on its result.

## Tickets

1. **Trial run:** on a throwaway branch, connect ChatGPT to a test Installation and deliver one hand-sent event. Answers: does our sign-in work with ChatGPT, can SDK 1.32.2 advertise the capability and answer `events/*`, and which capability shape does ChatGPT read (the guide's `events` or the SEP's extension id)? Done when each has a written answer.
2. Subscriptions: table, core operations, the three methods, expiry and limits. Blocked by 1.
3. Sending: signing, verification, `action.created`, with tests that a lost Share, a revoked key or a left Workspace stops sending. Blocked by 2.
4. `alert.fired`. Blocked by 3.
5. Settings and consent screens, Audit Log entries, glossary, user guide. Blocked by 3.

Tickets 2 to 5 change who is told what: each needs a security review.

## Done when

A person connects ChatGPT, asks to be told about Questions, a colleague asks one, and ChatGPT starts work on it. Taking away that person's access stops the next send. Existing Webhooks and connections behave as before.
