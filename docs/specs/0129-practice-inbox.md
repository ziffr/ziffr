# 0129: The Practice Inbox

**Status:** accepted, 2026-12-22 (owner's brief). Replaces the "Send to yourself" ways of spec 0063 (the Practice Workspace).

## Why

A Practice Workspace let messages reach the person by email and chat apps, which needed set-up, borrowed connections and long explanations. Simpler and safer: nothing leaves a Practice Workspace.

## Decisions

- A Practice Workspace sends nothing and connects nothing: no real email or chat message, no chat link, no Access Key or Token use, no Webhook or Workflow send. Real sending in other Workspaces is unchanged.
- Everything it would send goes to its **Inbox** (GLOSSARY), a page only there and only for the person it was made for. Email and Chat are separate tabs with unread counts.
- The person answers an email from within the Inbox, and writes to Ziffr in the chat. Both go through the same reading as a real reply or chat message, with the person proven by being signed in. What Ziffr says back comes into the same place.
- The sample Prompt, Round-up, Alert and **Show me** buttons sit on the Inbox page and deliver into it.
- **Connections** in a Practice Workspace is one line with a link to the Inbox. All text about linking, borrowing or `/workspace` is removed.

## Data and security

- Table `practice_inbox`, rows sealed with the Workspace Key (`SEALED_COLUMNS`) and listed by the re-encryption job. It copies the person's own Deliveries when listed and keeps the newest 500.
- Core operations take the actor first and refuse a key, a Guest, a Showcase, the demo and anyone but the person the Practice Workspace was made for. The audit kind `practice.inbox_reply` holds no address or body.
- The database allows a Practice Workspace only the tables it needs (`practice_allows`).
- Existing Practice Workspaces: `scripts/close-practice-chat-ways.mjs` revokes a Slack install at Slack and clears chat links, connections and switches. Removing a Practice Workspace revokes its own Slack install first.
