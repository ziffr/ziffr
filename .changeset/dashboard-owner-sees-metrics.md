---
"@ziffr/web": minor
---

The owner of a dashboard or deck now sees every Metric on it, also one an Editor added. So an Editor who adds a Metric that someone would newly see is asked first ("3 people will also see this Metric. Add it?"). Programs and assistants send `confirmReveal: true` (`confirm_reveal` in MCP) to say yes; without it the request is refused with the number of people.

Handing a dashboard or deck to someone who cannot see all its Metrics is refused ("It shows Metrics Ann cannot see. Share those first."), and so is removing a person whose items would go to such a successor. "Fix the list" on a dashboard asks first, too.
