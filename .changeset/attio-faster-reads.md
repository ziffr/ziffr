---
"@ziffr/web": minor
---

The Attio forecast template is faster with many deals: it asks Attio only for deals closing in the span the figures need (this Fiscal Year up to today for won and lost, this and next quarter for open ones) and reads won, lost and open deals at the same time. A run over about 10,000 deals takes about 30 seconds. A figure that returns to a value it had earlier the same day (a deleted deal) is now recorded again: each run sends under its own key.
