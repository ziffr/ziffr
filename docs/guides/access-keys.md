# Access Keys

An Access Key is a secret that lets your program or AI assistant work in one Workspace for you. It sees no more than you see, and only what you tick. Use one for your own script, for the [API](api.md), or for an assistant through the [MCP Server](mcp.md).

## Make a key

Example: a key for Northwind's shop export.

1. Open **[Your settings → Access Keys](https://app.ziffr.net/settings/keys)**.
2. In **Name**, write what it is for, such as "Shop export".
3. Under **What it may do**, tick only what the program needs, such as **Read metrics** and **Submit values**. Every option is explained in [Access Keys](../user-guide/27-connections-and-data.md#access-keys).
4. Check **Until**, the last day it works. It starts at 90 days ahead and can be at most a year.
5. Press **Create key**.
6. Under **Copy it now; it is not shown again**, copy the key and keep it where your program reads it. Never put it in a shared document or a web page.

The key appears under **Your keys** with its options, its end date and "No calls yet".

## Use the key

Send it in the `Authorization` header:

```sh skip="needs a real Access Key"
curl -H "Authorization: Bearer $ZIFFR_ACCESS_KEY" https://app.ziffr.net/api/v1/metrics/revenue/observations
```

The answer lists the values of Revenue, one item for each period. The next steps are in [Making a first call](api.md#making-a-first-call).

## Stop a key

Press **Revoke** beside it under **Your keys**. Owners and Admins see every key of the Workspace under **[Connections → Going out → Access Keys](https://app.ziffr.net/connectors/going-out/keys)**.

## Limits

- About 60 calls a minute for each key.
- A key stops when it ends, when you revoke it or when you leave the Workspace.
- **Recent calls** on a key shows its Access Log: what it asked for and the result, never what it sent.
- A Guest cannot make keys. The demo and a Practice Workspace have none.
- In a Trial Workspace at most two keys work at a time.
- Make one key for each program. Options that change who sees what, such as **Manage View Links**, are never ticked for you.
- For a system that sends numbers on a schedule, use a [Feed](feeds.md) with its own Feed Key. It keeps working when you leave.

## Related

- All the ways out: [Ways in and out](ways-in-and-out.md).
