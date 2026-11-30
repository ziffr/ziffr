---
"@ziffr/web": minor
---

An assistant connected to Ziffr now gets its rules in full: they are shorter, so that apps such as Claude Code no longer cut them off, and rules about one action stand with that action. When you ask something vague or new, such as "where do I start?", the assistant can fetch one of Ziffr's ready-made requests itself, follow its steps and ask only for what you have not said yet.

Developers: the MCP Server has a new read-only tool, `get_starter`. The server instructions and every tool description are at most 2,000 characters.
