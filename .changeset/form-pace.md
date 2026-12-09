---
"@ziffr/web": patch
---

The web form is lighter on the server. A person sending values from a Metric's page may send 30 a minute and two at once; past that the form says "Slow down a little: try again in N seconds" and records nothing. The 30 can be changed under Installation settings, Sending limits.
