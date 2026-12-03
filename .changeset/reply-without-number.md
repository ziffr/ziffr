---
"@ziffr/core": patch
---

A reply by email that holds no number now gets an answer that says what was expected ("Answer with just the number, for example 12.5") and carries the same reply address, so a second try arrives. Before, that answer had no reply address and the second reply was lost. A number such as 2000 beside a greeting, a signature or a word like "about" or "EUR" is now read as the value instead of as the year 2000.
