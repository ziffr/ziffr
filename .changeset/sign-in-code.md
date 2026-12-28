---
"@ziffr/web": minor
---

The sign-in email now carries a 6-digit code next to its link, and the sign-in page lets you type it, which helps when you read email on another device. The code is made by Ziffr, so it is in the email where Ziffr sends it.

Everyone who hosts Ziffr: update the Compose file with the app, or set the email OTP length to 10, also if you do not use the code. If you replaced the Caddyfile, keep `header_up X-Ziffr-Client {client_ip}` in the block that forwards to `auth:9999`, and behind a proxy of your own add `trusted_proxies_strict` next to `trusted_proxies`.
