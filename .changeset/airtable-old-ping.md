---
"@ziffr/web": patch
---

The Airtable workflow for a Feed now ignores an old change message sent again, so it cannot use up your base's request limit, and the template list says that updating on change needs the token scope webhook:manage too.
