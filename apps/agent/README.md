# @ziffr/agent: the Ziffr Sales Agent service

A small Node 22 service behind the website's chat widget (spec `docs/specs/0099-sales-agent.md`). It answers from Ziffr's published docs, offers next steps, and can store an address a visitor leaves in the form.

## Leaving an address (`POST /lead`)

- **Purposes:** `followup` (default, optional note) and `stay_in_touch` (needs `consent: true` and the current `consentTextId`).
- **Consent:** the sentence lives in `content/consent.json`. The row stores its id, the exact text and the time. The service sends no mail to visitors; the owner gets one summary mail a day (below).
- **Address checks** (`src/email-check.ts`): format, disposable domains (`content/disposable-domains.txt`), suspicious and gibberish shapes, then MX (else A/AAAA) with a 2 s timeout. Disposable and suspicious addresses answer the generic `invalid_email`; a domain that takes no mail, and any internal or reserved name (never looked up), answer the same `invalid_email`; the lookup uses public DNS servers only (`DNS_SERVERS`, default 1.1.1.1 and 8.8.8.8); a DNS timeout accepts the address with `mx_checked = 0`.
- Refresh the disposable list rarely, by hand: `pnpm --filter @ziffr/agent build:disposable` (downloads once, commit the result).

## English only for launch

The system prompt says: always answer in English. For a visitor who writes another language the first reply ends with the sentence in `content/language-note.md` (edit or empty it, `LANGUAGE_NOTE_FILE` overrides the path, restart to pick it up). "Stay in touch" is never offered to such a visitor (its consent sentence is English only): enforced in code from the model's `visitor_wrote_non_english` flag on `suggest_next_step` and a script check (over 30% of letters outside Latin-1), stored per session. Prompt only: answering in English, the note once on the first reply, and spotting German, French or Spanish (only the model's flag sees those). Test pack: `pnpm --filter @ziffr/agent eval lang` (4 questions, real model, needs `ANTHROPIC_API_KEY` in that command only).

## On/off switch

The file `OFF` (`SWITCH_FILE`, default `/data/OFF`, next to the database) turns the chat off with no restart: `POST /session`, `/chat` and `/lead` then answer `503 {"enabled":false}` with no model call, Turnstile call or database write, and the website hides the chat button. `GET /status` answers `{"enabled":true|false}` (no token, CORS for the allowed origins, no-store, 120 a minute per address). The daily lead digest is unaffected.

- In the container: `docker compose exec agent sh scripts/agent-switch.sh off` (also `on`, `status`).
- On the host, against the volume: `SWITCH_FILE=<path to the volume>/OFF apps/agent/scripts/agent-switch.sh off`.
- The script exits 1 when the folder of the switch file does not exist (a wrong path must not report ON). The service treats only a missing file as ON; any other result, such as a symlink loop or an unreadable folder, is OFF.
- The daily spend cap is separate: when it trips mid-conversation the visitor sees the friendly hand-off, not "off".

## Scripts

All read `DB_PATH` (default `data/agent.sqlite`).

- `pnpm --filter @ziffr/agent leads:export [--all]` prints CSV to stdout: consented `stay_in_touch` rows by default, `--all` adds follow-up rows.
- `pnpm --filter @ziffr/agent leads:forget <email>` deletes every row of that address and prints how many.
- `pnpm --filter @ziffr/agent videos:refresh` reads each film's length from YouTube into `content/videos.json` (keeps the old value and warns on failure; fails only if no film could be read).
- `pnpm --filter @ziffr/agent leads:digest` sends the owner ONE plain-text mail about leads not yet reported (column `notified_at`, NULL for old rows), then marks exactly the listed rows. No new lead means no mail. If sending fails nothing is marked and the exit code is 1, so the next run retries (no duplicates, no loss). At most 50 leads are listed; the rest come the next day. Settings (environment, never in the repository): `ZIFFR_SMTP_URL` (the app's own mail setting, e.g. `smtps://user:pass@host`), `AGENT_MAIL_FROM` (default `hello@ziffr.net`; must be an `@ziffr.net` address, else it refuses to start), `AGENT_DIGEST_TO` (one address). Visitor text appears only in the body, as plain single-line text. Run it once a day from one scheduler; see the cron line in `compose.snippet.yml`. The mail also says "Chat agent spend yesterday: $0.12 of $5.00 (2%)" (the cap comes from `DAILY_CAP_USD`; set the same value as for the chat service). When the spend passed 50% or 80% of the cap, the daily cap was reached or the kill switch was on, the service writes an alert row (table `alerts`, once per kind and day, with the time) and the next mail lists it, marked ATTENTION for the cap and the kill switch. With no new lead the mail is sent ONLY when such an event is waiting.
- `pnpm --filter @ziffr/agent leads:notify` is the long-running instant mail (compose service `agent-notify`): every `NOTIFY_INTERVAL_SECONDS` (default 20, min 5) it sends ONE plain-text mail per new lead (subject `New Ziffr chat lead: <domain>`), then marks the lead in its own columns `instant_at` / `instant_state`; the daily digest is independent and still lists every lead. A failed send marks nothing and retries with backoff up to 15 minutes. Flood guard: at most `NOTIFY_MAX_PER_HOUR` (default 20) instant mails per rolling hour; beyond that one "more leads are waiting" mail an hour and the rest wait for the daily summary. Same settings as the digest. Logs hold counts and error codes only, never an address or text. Stops cleanly on SIGTERM.

**Deploy:** no new mail login and no new Turnstile secret are needed. `compose.snippet.yml` has three services (`agent`, `agent-digest`, and the always-on `agent-notify`, which like the digest loads only `smtp.settings`; start it with `docker compose up -d agent-notify`) and loads the app's existing mode-600 files with `env_file` and absolute paths, each only where needed: the public chat service `agent` loads only `/home/admin/docker/ziffr-app/turnstile.settings` (`ZIFFR_TURNSTILE_SECRET`, the name the app reads) and never sees the mail login; the daily digest runs as its own short-lived container `agent-digest` (profile `digest`, started by cron with `docker compose --profile digest run --rm agent-digest`) that loads only `/home/admin/docker/ziffr-app/smtp.settings` (`ZIFFR_SMTP_URL`) plus the agent's database volume (read-write, it marks rows). Only `AGENT_DIGEST_TO` (and, if wanted, `AGENT_MAIL_FROM`) is set for the digest. Turnstile answers are also checked for `hostname` (`TURNSTILE_HOSTNAMES`, default `ziffr.net,www.ziffr.net`; `localhost` only with `DEV_TURNSTILE_HOSTNAMES=1`) and `action` `agent-chat`; anything else is refused like an invalid token. The video list is always read from `content/videos.json` (there is no copy under `build/`; `VIDEOS_FILE` may override). Nothing is deployed from here.

## Deploy: network and trusted proxy (step by step, for the owner)

The service must see each visitor's real address (the limits are per address) and must not be reachable by anyone who could write `X-Forwarded-For` themselves. So **no port is published on the host**, the service listens on `0.0.0.0` inside its container, and the only way in is a private Docker network with a fixed subnet and exactly two members. The server's Docker address pools are exhausted, so the subnet is fixed by hand.

1. Network `agent-proxy`: subnet `10.205.0.0/24`, gateway `10.205.0.1`. First check that nothing uses it: `docker network inspect $(docker network ls -q) --format '{{range .IPAM.Config}}{{.Subnet}} {{end}}'`. If it is taken, pick another free `/24` and change it here and in `compose.snippet.yml`.
2. Fixed addresses: the Nginx Proxy Manager container is `10.205.0.2`, the service is `10.205.0.10` (alias `ziffr-agent`). `TRUSTED_PROXIES=10.205.0.2`, that single address only.
3. Start the service from the compose file; this also creates `agent-proxy`: `docker compose up -d agent`.
4. Attach Nginx Proxy Manager to the network with its fixed address. Either in NPM's own compose file (survives re-creation): under its service `networks: { agent-proxy: { ipv4_address: 10.205.0.2 } }` and at the top level `networks: { agent-proxy: { external: true } }`, then `docker compose up -d` there; or once by hand: `docker network connect --ip 10.205.0.2 agent-proxy <npm-container-name>` (lost when that container is re-created).
5. In Nginx Proxy Manager add the proxy host `agent.ziffr.net`: scheme `http`, forward host `ziffr-agent` (the alias, same as the service name `agent` on that network), port `8787`, then request a certificate and force SSL. The proxy sets `X-Forwarded-For` itself.
6. Check: `curl https://agent.ziffr.net/health` answers `{"ok":true}`; `docker ps` shows no published port for the service (no `0.0.0.0:<port>->8787`); `docker inspect <container> --format '{{.State.Health.Status}}'` says `healthy`.

What protects this: the service refuses to start when `HOST` is not a loopback address and `TRUSTED_PROXIES` is empty (`ALLOW_NO_TRUSTED_PROXY=1` overrides it on purpose); nobody else is on `agent-proxy`, so nobody else can reach the service or pose as the proxy. **Never add a `ports:` entry and never put another container on `agent-proxy`.** Both services run read-only (only `/tmp` in memory and the `/data` volume are writable), with all capabilities dropped, `no-new-privileges`, a memory limit and a process limit. The image creates `/data` owned by `node`, so the named volume starts writable. Verified locally with Docker: the service starts and turns healthy, `/data` is writable, and a request from an untrusted peer with a forged `X-Forwarded-For` is counted by its own address.

Numeric settings (`PORT`, `DAILY_CAP_USD`, `SESSION_TOKEN_CAP`) must be real numbers above zero; a typo such as `5usd` stops the start with a message instead of silently removing a cap.
