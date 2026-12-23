---
"@ziffr/web": minor
---

Values for many Hierarchy cells (Business): **Send values from a file** takes a CSV or workbook with a row per item and number, shows what each row would do and names what it refuses, then records. Only Submitters send values: you can send for the cells you are named under **Who submits** on, Owners and Admins included.

Programs and assistants can read a Hierarchy with `GET /api/v1/hierarchies` and `GET /api/v1/hierarchies/items/{itemId}`, the SDK's `hierarchies()` and `hierarchyItem()`, and the MCP tools `list_hierarchies` and `get_hierarchy_item`, with exactly the access of the key's creator. Ask Ziffr in the app and in chat apps cannot look up Hierarchies yet.
