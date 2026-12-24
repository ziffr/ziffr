---
"@ziffr/web": minor
"@ziffr/mcp": minor
"@ziffr/sdk": minor
---

The API and MCP now say which Workspace a key belongs to (its id and name) and read its settings: `GET /api/v1/workspace` and `get_workspace` answer with the App Look, the settings members see, and, for keys of Owners and Admins, the settings only they see. No secrets, billing details or other people's data.

Owners and Admins can also change those settings through the API (`PATCH /api/v1/workspace`), the SDK and MCP (`update_workspace_settings`), with the new scope **Change Workspace settings**. No key or assistant has it until you tick it.
