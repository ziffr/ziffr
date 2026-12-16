---
"@ziffr/web": minor
---

A Metric can now be hidden from lists and pickers and still be used in calculated Metrics. Switch on "Hide from lists" on the Metric page or on the New Metric form: the Metric then leaves the Metrics list (it moves to a "Hidden" block that its owner and the Workspace Owners can open from the Tag row), Search, the widget pickers and Heads-ups, while its values keep coming in and the calculated Metrics built on it keep working. Hiding is refused while the Metric is shared, drawn on a dashboard or deck, or offered, and the message says which. In the API and MCP, hidden Metrics now stay out of the API and MCP Metric lists, and the answer says how many were left out. Programs can ask for them with `include_hidden`, and every Metric shows whether it is hidden. A Workspace Export and its import keep the switch.
