---
"@ziffr/web": minor
---

Programs can now make a Workflow from a Workflow Template and run a Workflow now through the API, the SDK and the MCP Server (`list_workflow_templates`, `create_workflow_from_template`, `run_workflow`). Running one now sends the Prompts and reminders to the people it asks, so it has a key scope of its own, "Run Workflows now": only a program's own Access Key of an Owner or Admin can hold it, an assistant's connection never. It runs at most once a day, the same run the schedule makes, and the Audit Log names the key. A template that asks for Approvers needs "Name who approves and who is told" too.
