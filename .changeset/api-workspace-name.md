---
"@ziffr/web": minor
"@ziffr/mcp": minor
---

The API and MCP now say which Workspace a key belongs to (its id and name) and read its settings: `GET /api/v1/workspace` and `get_workspace` answer with the App Look, the settings members see, and, for keys of Owners and Admins, the settings only they see. Read only; no secrets, billing details or other people's data.
