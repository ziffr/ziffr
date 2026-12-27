---
"@ziffr/web": patch
---

Over the API and MCP, a new Metric no longer reports a period from before it existed, which nobody was asked for, as due. Moving a Workflow's question day now moves a default Due Date so that it stays after the question; a Due Date you chose is kept and you are told if it falls before the question.
