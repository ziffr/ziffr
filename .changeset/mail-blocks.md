---
"@ziffr/web": minor
---

Ziffr can learn from Amazon SES that a mail bounced for good or was reported as spam, and then sends no more mail to that address; sign-in links and codes a person asks for still arrive. Owners and Admins see that mail to a person does not arrive where their own Workspace's mail caused it, and an Installation Admin can lift the block. Self-hosters: nothing changes unless you set the Amazon SNS topic (see the email guide).
