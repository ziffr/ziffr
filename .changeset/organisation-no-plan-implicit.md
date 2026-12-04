---
"@ziffr/web": patch
---

Developers: Ziffr Cloud cannot book a plan for an Organisation that holds the demo or Workspaces without an Owner (it answers 409), and the handover leaves that Organisation's id out; the demo and Practice Workspaces keep following the Billing Owner's account.
