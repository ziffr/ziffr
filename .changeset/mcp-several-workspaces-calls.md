---
"@ziffr/web": minor
"@ziffr/mcp": minor
---

An assistant connected to several Workspaces at once can now use all of them in one conversation. Two new tools, list_workspaces and set_workspace, appear for it, and every tool takes a `workspace` argument: reading may name a Workspace by name or id (or use the default), but every change must name its Workspace by id, and a change without one is refused with the list of Workspaces it may change. Each answer says which Workspace it comes from, each call is checked as you in that Workspace at that moment, and losing your role in one Workspace stops only calls to it. A connection to one Workspace and Access Keys see the same tools as before.
