---
"@ziffr/web": minor
---

A Showcase File can now state an allowed range (`allowedMin`, `allowedMax`) for a Metric, and building the Showcase gives the Metric that range. A Total takes none, and a range the Metric's own targets lie outside of is left out; the build report says how many were left off. The interview that writes a Showcase File asks for the allowed range of a number when the person knows it.
