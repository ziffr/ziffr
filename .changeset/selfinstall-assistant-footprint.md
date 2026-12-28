---
"@ziffr/web": minor
---

Self-hosters: with `ZIFFR_AUTOMATION_MCP=on`, n8n's MCP server is switched on, so an assistant on your computer can build automations once you give it access (docker/README.md, "Let your assistant build automations"). New installations with Automation get the setting from the installer; an upgrade leaves it off. The setting decides: without it, MCP access that you switched on in n8n's editor is switched off.

Self-hosters: the stack uses noticeably less memory, and its figures are in docker/README.md. Automation now keeps its record of past runs for 7 days (2,000 runs at most), so older run history is removed after the upgrade (your values in Ziffr are not touched), and n8n's own AI assistant and agents screens are no longer loaded; both can be changed in compose.override.yml.
