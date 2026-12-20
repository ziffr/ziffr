# Access Keys

An Access Key is a secret that lets a program or an AI assistant work in one Workspace for you. It sees no more than you see, and only what you tick when you make it. Use one for your own script, for the [API](api.md) or for an assistant on your own computer through the [MCP Server](mcp.md).

In the app: your own keys are under **Your settings → Access Keys**. Owners and Admins see every key of the Workspace under **Connections → Going out → Access Keys**.

## Make a key

1. Open **Your settings → Access Keys**.
2. Give it a **Name** you will recognise, such as "Shop export".
3. Tick only what the program needs, for example **Read metrics** or **Submit values**. The full list of options is in [Access Keys](../user-guide/16-workspace-settings.md#access-keys).
4. Set **Until**, the last day it works (at most a year ahead).
5. Choose **Create key**. Copy the secret now: it is shown once.
6. Put it where the program can read it, never in a shared document or a web page.

## Use it

Send it in the `Authorization` header: `Authorization: Bearer <your key>`. The first call is in [Making a first call](api.md#making-a-first-call).

## Limits and care

- About 60 calls a minute for each key.
- One key per program, with the smallest set of options it needs. Keys that change who sees what (such as **Manage View Links**) are never ticked for you by default.
- A key stops when it ends, when you revoke it or when you leave the Workspace. Revoke it at once if in doubt.
- **Recent calls** on a key shows its Access Log: what it asked for and the result, never what it sent.
- A Guest cannot make keys. The demo has none.
- In a Trial Workspace at most two keys work at a time.
- For a system that sends numbers on a schedule, a Feed with its own Feed Key is better than your personal key: it keeps working when you leave. See [Feeds](feeds.md).

## Related

- All the ways out: [Ways in and out](ways-in-and-out.md).
