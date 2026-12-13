---
"@ziffr/web": minor
---

The owner of a dashboard or deck now sees every Metric on it, also one an Editor added. So an Editor who adds a Metric that someone would newly see is asked first ("3 people will also see this Metric. Add it?"). Programs and assistants send `confirmReveal: true` (`confirm_reveal` in MCP) to say yes; without it the request is refused with the number of people.
