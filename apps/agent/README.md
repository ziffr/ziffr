# @ziffr/agent: the Ziffr Sales Agent service

A small Node 22 service behind the website's chat widget (spec `docs/specs/0099-sales-agent.md`). It answers from Ziffr's published docs, offers next steps, and can store an address a visitor leaves in the form.

## Leaving an address (`POST /lead`)

- **Purposes:** `followup` (default, optional note) and `stay_in_touch` (needs `consent: true` and the current `consentTextId`).
- **Consent:** the sentence lives in `content/consent.json`. The row stores its id, the exact text and the time. The service sends no mail to visitors; the owner gets one summary mail a day (below).
- **Address checks** (`src/email-check.ts`): format, disposable domains (`content/disposable-domains.txt`), suspicious and gibberish shapes, then MX (else A/AAAA) with a 2 s timeout. Disposable and suspicious addresses answer the generic `invalid_email`; a domain that takes no mail, and any internal or reserved name (never looked up), answer the same `invalid_email`; the lookup uses public DNS servers only (`DNS_SERVERS`, default 1.1.1.1 and 8.8.8.8); a DNS timeout accepts the address with `mx_checked = 0`.
- Refresh the disposable list rarely, by hand: `pnpm --filter @ziffr/agent build:disposable` (downloads once, commit the result).

## Scripts

All read `DB_PATH` (default `data/agent.sqlite`).

- `pnpm --filter @ziffr/agent leads:export [--all]` prints CSV to stdout: consented `stay_in_touch` rows by default, `--all` adds follow-up rows.
- `pnpm --filter @ziffr/agent leads:forget <email>` deletes every row of that address and prints how many.
- `pnpm --filter @ziffr/agent videos:refresh` reads each film's length from YouTube into `content/videos.json` (keeps the old value and warns on failure; fails only if no film could be read).
- `pnpm --filter @ziffr/agent leads:digest` sends the owner ONE plain-text mail about leads not yet reported (column `notified_at`, NULL for old rows), then marks exactly the listed rows. No new lead means no mail. If sending fails nothing is marked and the exit code is 1, so the next run retries (no duplicates, no loss). At most 50 leads are listed; the rest come the next day. Settings (environment, never in the repository): `ZIFFR_SMTP_URL` (the app's own mail setting, e.g. `smtps://user:pass@host`), `AGENT_MAIL_FROM` (default `hello@ziffr.net`; must be an `@ziffr.net` address, else it refuses to start), `AGENT_DIGEST_TO` (one address). Visitor text appears only in the body, as plain single-line text. Run it once a day from one scheduler; see the cron line in `compose.snippet.yml`.

**Deploy:** no new mail login and no new Turnstile secret are needed. `compose.snippet.yml` has two services and loads the app's existing mode-600 files with `env_file` and absolute paths, each only where needed: the public chat service `agent` loads only `/home/admin/docker/ziffr-app/turnstile.settings` (`ZIFFR_TURNSTILE_SECRET`, the name the app reads) and never sees the mail login; the daily digest runs as its own short-lived container `agent-digest` (profile `digest`, started by cron with `docker compose --profile digest run --rm agent-digest`) that loads only `/home/admin/docker/ziffr-app/smtp.settings` (`ZIFFR_SMTP_URL`) plus the agent's database volume (read-write, it marks rows). Only `AGENT_DIGEST_TO` (and, if wanted, `AGENT_MAIL_FROM`) is set for the digest. Turnstile answers are also checked for `hostname` (`TURNSTILE_HOSTNAMES`, default `ziffr.net,www.ziffr.net`; `localhost` only with `DEV_TURNSTILE_HOSTNAMES=1`) and `action` `agent-chat`; anything else is refused like an invalid token. The video list is always read from `content/videos.json` (there is no copy under `build/`; `VIDEOS_FILE` may override). Nothing is deployed from here.
