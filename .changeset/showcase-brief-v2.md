---
"@ziffr/showcase": minor
---

A Showcase can now be built from a brief made in a dialog. The interview is 15 topics with at most three follow-ups each, and the brief ends as numbered requirements and open questions. A new `brief` block in the file holds them with a coverage map, and `showcase check` fails for a requirement with no result, never for an open question. It also warns, without failing, about a Metric whose arrival is not stated. The skill now covers the theme from the company site, how each number arrives and calculated Metrics.
