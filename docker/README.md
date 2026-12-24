# Ziffr with Docker

Ziffr is source-available: you can run it yourself, on a laptop to try it or on a server for your team. This folder holds everything for that with Docker Compose ([spec 0015](../docs/specs/0015-docker-self-hosting.md)). [Running Ziffr yourself](../docs/guides/self-hosting.md) covers the same ground in more depth, and the other way: your own Supabase project. The license (Business Source License 1.1: run it for your own organisation, do not offer it to others as a service) is explained in [The license](../docs/guides/self-hosting.md#the-license).

## Start

You need Docker with Compose 2.24 or newer, and about 1 GB of free memory.

The app is not limited in memory. If you limit its container (`mem_limit`), give it 640 MiB or more, and at 640 MiB tell Node how much of it to use, in a `compose.override.yml` next to `compose.yml`:

```yaml
services:
  app:
    mem_limit: 640m
    environment:
      NODE_OPTIONS: --max-old-space-size=448
```

```sh
curl -fsSL https://github.com/ziffr/ziffr/releases/latest/download/compose.yml -o compose.yml
docker compose up -d
```

Open http://localhost, sign in with your email address, and create a workspace: you are its Owner. Without a mail server, the sign-in link lands in Mailpit at http://localhost:8025, which only this machine reaches.

On a server, point a domain at it (an A or AAAA record), open ports 80 and 443, and put the domain in `.env` next to `compose.yml`:

```sh
echo "ZIFFR_DOMAIN=ziffr.example.com" >> .env
docker compose up -d
```

Ziffr is then at `https://ziffr.example.com`, with a certificate from Let's Encrypt that renews itself.

Or let the installer ask for the folder, the domain and the mail server, write `.env` and start it:

```sh
curl -fsSL https://github.com/ziffr/ziffr/releases/latest/download/install.sh | sh
```

## What runs

| Service | What it does | Reachable |
| --- | --- | --- |
| `proxy` | Caddy: HTTPS, and the only way in. Of Auth it passes on only what a browser needs (the sign-in link, a provider's way in and back) | ports 80, 443 |
| `app` | Ziffr itself | inside only |
| `db` | Postgres: all of Ziffr's data, in the `ziffr_db` volume | inside only |
| `auth` | Supabase Auth: sign-in links and providers | inside only (see `proxy`) |
| `rest` | PostgREST, which Ziffr's core reads and writes through | inside only |
| `init` | Makes the keys on the first start, then on every start writes each service a settings file only that service can read, then stops | — |
| `migrate` | Applies new migrations on every start and fills in the demo the first time, then stops | — |
| `clock` | Calls the jobs: Workflows every hour, emails due every five minutes, the demo's seed nightly (every 15 minutes where visitors may change it), the Showcase jobs every 15 seconds where `ZIFFR_SHOWCASES` is on (a bare 404, and no log line, where it is not); with the two Usage Feed keys set, also starts the Usage Feed daily at 05:00 UTC | — |
| `mail` | Mailpit: catches every email while no mail server is set. Anyone with a shell on the machine can read it, so on a server set a mail server before anyone else signs in | 127.0.0.1:8025 |

## Settings

All go in `.env` next to `compose.yml`, and all are optional. After changing one, run `docker compose up -d` again.

| Setting | What it is |
| --- | --- |
| `ZIFFR_DOMAIN` | The domain people reach Ziffr at, such as `ziffr.example.com`. Empty: `http://localhost` |
| `ZIFFR_ORGANISATION_NAME` | What your organisation is called, 1 to 80 characters without line breaks or tabs, in single quotes. The installer asks for it. Empty on a new Installation: "My organisation". Applied only while the organisation still has its first name, so a rename in Ziffr is kept; an Installation that already runs is not renamed |
| `ZIFFR_SMTP_URL`, `ZIFFR_MAIL_FROM` | Your mail server, as `'smtps://user:password@smtp.example.com:465'`, and the sender, as `'Ziffr <ziffr@example.com>'`. Used for sign-in links too. Put them in single quotes. Without them, emails go to Mailpit ([email](../docs/guides/email.md)), unless an Installation Admin sets a mail server on the Installation settings page; sign-in links always use these |
| `ZIFFR_INSTALLATION_ADMINS` | Addresses of the people who run this Installation, separated by commas; they open `/installation` without the setup code from `docker compose logs app` ([Installation settings](../docs/guides/self-hosting.md#installation-settings)) |
| `ZIFFR_AUTH_PROVIDERS` and `SUPABASE_AUTH_EXTERNAL_*` | Sign-in with Google, Microsoft, GitHub or LinkedIn, as in `.env.example`. The provider's redirect address is `https://<your domain>/auth/v1/callback` |
| `ZIFFR_DEMO` | Whether visitors can try the demo without an account. On at `http://localhost`, off on a domain unless `ZIFFR_DEMO=1` |
| `ZIFFR_PAGE_VIEW_SCRIPT`, `ZIFFR_PAGE_VIEW_DOMAIN` | Count page views with your own Plausible-compatible analytics; off unless set ([page view script](../docs/guides/self-hosting.md#page-view-script)) |
| `ZIFFR_FEEDBACK_PROMPT` | `true` or `false`: whether signed-in people are asked now and then if they like Ziffr, with a link to the repository on GitHub. Empty: off here (on only for hosted Ziffr) |
| `ZIFFR_DEMO_ONLY` | `1` makes this Ziffr a public demo and nothing else: the login page offers only the demo, nobody can sign in or make an account, and the demo starts fresh every night at 03:30 UTC. With `ZIFFR_DEMO_CHANGES=1` as well, visitors may change the demo (see [Running a public demo that visitors may change](#running-a-public-demo-that-visitors-may-change)) |
| `ZIFFR_SHOWCASE_ONLY` | `1` makes this Ziffr hold Showcases and nothing else (spec 0101, ADR 0021): no sign-up, no trial and no Workspace the Showcase Runner did not make, no mail (every message stays in the Outbox), and no call to any address outside, not even a name lookup. Set it on a Showcase Installation of its own, never beside real Workspaces; auth must send no mail either: with this on, `docker/init.mjs` turns sign-up in Auth off (`GOTRUE_DISABLE_SIGNUP`) and stops with an error if `ZIFFR_SMTP_URL`, any `SUPABASE_AUTH_EXTERNAL_*` provider or the Usage Feed keys (`ZIFFR_USAGE_KEY`, `ZIFFR_USAGE_FEED_KEY`) are set |
| `ZIFFR_DEMO_CHANGES`, `ZIFFR_DEMO_ADDRESS_KEY` | Only with `ZIFFR_DEMO_ONLY=1`: `1` lets visitors change the demo, which starts fresh every 15 minutes after a change; the key (at least 32 characters, `openssl rand -hex 32`) is what their changes are counted under. The init step passes them to the clock |
| `ZIFFR_USAGE_KEY`, `ZIFFR_USAGE_FEED_KEY` | Turn on the Usage Feed (spec 0031): the Installation's daily totals, sent into a Workspace of your own. A Usage Key from the Installation Settings page and a Feed Key from that Workspace; both are needed, and with one missing nothing runs and nothing is sent. Only the clock reads them. `ZIFFR_USAGE_SOURCE_URL` and `ZIFFR_USAGE_FEED_URL` name another Installation to read or to send to. See [Usage](../docs/guides/usage.md) |
| `ZIFFR_ONE_DEFAULT_PER_PERSON` | `1`: each person may own only one Workspace on the default Workspace Limit |
| `ZIFFR_DEFAULT_METRICS_LIMIT` | The most Metrics a Workspace may hold unless it has a limit of its own (Archived Metrics not counted); unset means no limit. Also on the Installation Settings page |
| `ZIFFR_MARKETPLACE` | `on` connects to the Marketplace for Packs (spec 0030); off unless set. `ZIFFR_MARKETPLACE_URL` names another Marketplace (https). Also on the Installation Settings page |
| `ZIFFR_DEFAULT_LIMIT_LABEL` | What the default limit is called, such as Standard; at most 30 characters |
| `ZIFFR_DEFAULT_WORKSPACE_ALLOWANCE` | Hosted Installations only: the most Workspaces of an Organisation without a paid plan; unset means no limit |
| `ZIFFR_DEFAULT_PEOPLE_ALLOWANCE` | Hosted Installations only: the most people (Guests not counted) of an Organisation without a paid plan; unset means no limit |
| `ZIFFR_DEFAULT_GUEST_ALLOWANCE` | Hosted Installations only: the most Guests of an Organisation without a paid plan; unset means no limit |
| `ZIFFR_CLOUD_KEY`, `ZIFFR_CLOUD_URL` | Hosted Ziffr only: the secret that signs Ziffr Cloud's API calls and the Owners' handover (at least 32 characters, environment only), and where Owners are handed over to. Self-hosters leave them unset: trials exist only where the key is set |
| `ZIFFR_LIMIT_*` (15 variables, listed in `.env.example`) | Sending limits (ticket #516): emails, chat messages, Alerts, values, calls, Webhooks, sign-in links, Contacts and Snapshots per day, hour or minute, each moved within a range and never switched off. Also on the Installation Settings page |
| `ZIFFR_DELETE_UNUSED_AFTER_DAYS` | With a default limit: days without a sign-in or a value after which a Workspace on it is warned, and deleted 14 days later (30 to 3650; unset: never). Also on the Installation Settings page |
| `ZIFFR_TURNSTILE_SITE_KEY`, `ZIFFR_TURNSTILE_SECRET` | Cloudflare Turnstile on the sign-in form: no link is sent before the server has checked the answer with Cloudflare. For any public Ziffr |
| `ZIFFR_ADMIN_MFA` | `required` makes every Installation Admin enrol an authenticator app and give a code before any page of the panel opens; `off` (the default) does not. Authenticator apps can be set up either way. On Ziffr's own hosted service it is always required |
| `ZIFFR_SITE_URL`, `ZIFFR_PROXY_HOPS` | Only behind a reverse proxy of your own (see below): the address people reach, such as `https://ziffr.example.com`, and how many proxies add to `X-Forwarded-For` (yours and Caddy: `2`) |
| `ZIFFR_ADMIN_URL` | An address of its own for the Installation settings, which then answer only there; you restrict who reaches it ([how](../docs/guides/self-hosting.md#an-address-of-its-own-for-the-installation-settings)) |
| `ZIFFR_REMOTE_MCP` | The remote MCP Server at `https://<your domain>/mcp`, for assistants such as Claude.ai. On with a domain, off at `http://localhost`; `0` turns it off, `1` on |
| `ZIFFR_HTTP_PORT`, `ZIFFR_HTTPS_PORT`, `ZIFFR_MAIL_PORT` | Other ports on this machine, when 80, 443 or 8025 are taken |
| `ZIFFR_IMAGE` | Another image than the version `compose.yml` names, such as `ghcr.io/ziffr/ziffr:X.Y.Z` or one you built |
| `ZIFFR_TELEGRAM_BOT_TOKEN` | Messages and answers by Telegram, from a bot you made with @BotFather ([Telegram](../docs/guides/telegram.md)). Needs a domain, as Telegram sends answers over https |
| `ZIFFR_TEAMS_APP_ID`, `ZIFFR_TEAMS_APP_SECRET`, `ZIFFR_TEAMS_TENANT_ID` | Microsoft Teams with a bot of your own ([Microsoft Teams](../docs/guides/teams.md)). Needs all three and a domain |
| Slack, replies by email, `ZIFFR_USER_GUIDE_URL` | As in [`.env.example`](../.env.example) and their guides |
| `ZIFFR_JWT_SECRET`, `ZIFFR_DB_PASSWORD`, `ZIFFR_JOB_SECRET`, `ZIFFR_SECRETS_KEY`, `ZIFFR_AUTH_HOOK_SECRET` (signs Auth's Send Email Hook, through which Ziffr sends sign-in links with the mail server in effect; inside the stack the app answers to `host.docker.internal` for it, so that name does not reach this machine from the app) | Only if you keep keys in a secret store instead: a value set here wins over the one made on the first start. Set them before the first start; the database password cannot change afterwards this way |

## Behind a reverse proxy you already run

When another proxy already holds ports 80 and 443 (Nginx Proxy Manager, Traefik, a load balancer), let it handle HTTPS and send requests on to Ziffr's `proxy` over plain HTTP. Leave `ZIFFR_DOMAIN` empty, so Caddy asks for no certificate, and set `ZIFFR_SITE_URL=https://ziffr.example.com` and `ZIFFR_PROXY_HOPS=2`. Your proxy must pass the `Host` header on. Then, in a `compose.override.yml` next to `compose.yml`, publish Caddy's port only where your proxy reaches it, and nowhere on the internet:

```yaml
services:
  proxy:
    # A proxy running on this machine itself:
    ports: !override ["127.0.0.1:8930:80"]
    # A proxy in a Docker container: the gateway address of its network instead, here 172.19.0.1
    # (docker network inspect <its network> shows it).
    # ports: !override ["172.19.0.1:8930:80"]
```

**The client address behind two proxies.** Caddy believes an `X-Forwarded-For` header only from proxies it is told to trust; from any other it replaces the header with the address it sees, which is your proxy's. Until Caddy trusts your proxy, `ZIFFR_PROXY_HOPS=2` finds no client address (the header has one entry) and every limit that counts by address (sign-in links, and the demo's limits) either skips it or refuses. Tell Caddy which proxy to trust by adding `servers { trusted_proxies static <your proxy's address or range> }` to the global block at the top of the Caddyfile (in `compose.yml`, under `configs: caddyfile`; keep it in a `compose.override.yml` that replaces that config, so it survives an upgrade), for example `trusted_proxies static 172.19.0.0/16` for a proxy in a Docker network, or `127.0.0.1/32` for one on this machine. Then Caddy keeps your proxy's header and adds its own entry, and `ZIFFR_PROXY_HOPS=2` is right. Do not use a range wider than your proxy: whoever it covers can claim any address. A public demo (`ZIFFR_DEMO_ONLY=1`) also needs `ZIFFR_DEMO_ADDRESS_KEY`, a secret of at least 32 characters (`openssl rand -hex 32`); where visitors may change the demo and no client address can be found, the server log says once every 15 minutes, `demo: no trusted client address: check ZIFFR_PROXY_HOPS`, and visitors' changes are refused as "The demo is busy".

**The scheme behind a proxy.** The Showcase API refuses a key over plain HTTP, and it reads the scheme from the last entry of `X-Forwarded-Proto`. Your outer proxy must overwrite that header, not pass through what the caller sent, for example nginx `proxy_set_header X-Forwarded-Proto $scheme;`.

Your proxy then forwards to `http://127.0.0.1:8930` (or `http://172.19.0.1:8930`). Do not put Caddy on your proxy's Docker network instead: Caddy finds the app, Auth and PostgREST by their short names (`app`, `auth`, `rest`), and a container of the same name on that network (Nginx Proxy Manager's is called `app`) would receive Ziffr's requests.

## Running a public demo that visitors may change

A demo-only Ziffr (`ZIFFR_DEMO_ONLY=1`) can let visitors try the everyday work: what they change is seen by every visitor and gone when the demo starts fresh, every 15 minutes after a change. The whole guide, with the measuring scripts, what to watch, how to switch it off and a checklist, is [Running a public demo that visitors may change](../docs/guides/self-hosting.md#running-a-public-demo-that-visitors-may-change). With Docker Compose, three things are yours to set:

- In the settings file next to `compose.yml`: `ZIFFR_DEMO_ONLY=1`, `ZIFFR_DEMO_CHANGES=1`, `ZIFFR_DEMO_ADDRESS_KEY` (from `openssl rand -hex 32`), and, behind a proxy of your own, `ZIFFR_PROXY_HOPS=2` with Caddy trusting that proxy (above). Never on an Installation that holds real Workspaces: the core refuses to open the demo to visitors, and the database refuses their writes, while a Workspace other than the demo exists, and a demo-only Ziffr takes no new Workspace.
- **The clock follows the same two settings.** The init step writes both settings from the settings file into the clock's own file, so the 15-minute schedule follows them without anything more from you. A demo whose seed did not finish (a step failed, so every visit is refused) is reset again at the next call, not left closed until the next day.

- After `docker compose up -d`, call the reset job once by hand so the database opens (`curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://<your domain>/api/jobs/demo-reset`); and to go back, remove `ZIFFR_DEMO_CHANGES` from both places, start again and call it once more.

## PDF files made on the server (optional)

A small second service can turn a deck into a PDF on the server. It is off unless you switch it on, and you do not need it to print a deck or save it as PDF from the browser. Ziffr does not yet offer these files to anyone: assistants and Deck Mails will use the service in a later release.

To switch it on, add `COMPOSE_PROFILES=pdf` to your settings file and run `docker compose up -d`. Starting with `--profile pdf` alone is not enough, because Ziffr must be told as well.

- It runs `mcr.microsoft.com/playwright`, Microsoft's public image with a browser in it: about 1 GB to download, and up to 1 GB of memory while it makes a file.
- It has no access to the database and publishes no port. It sits on a network of its own with the app and no way out, and knows one secret that Ziffr makes and shares with it.
- It makes one PDF at a time, of at most 100 pages and 10 MB, and gives up after 45 seconds.
- The browser inside runs without Chromium's own sandbox, because the container has no rights to set one up. The container itself has no extra rights, a read-only file system and no way out, and only ever opens pages Ziffr draws itself. Still, one exploit of that browser would take over the whole service. Give it a network with no way out, as the bundled compose file does (`internal: true`), also where you run it another way.
- It can use only the fonts Ziffr serves itself. A deck in a Google font is set in a similar one, so a line may break differently than on screen.

To switch it off, remove the line, run `docker compose up -d --remove-orphans` and, if you like, delete the `pdf` volume.

## Upgrading

The newest release is named on [docs.ziffr.net](https://docs.ziffr.net) and in its small file [version.json](https://docs.ziffr.net/version.json) (number, day and link to the notes), and is the one marked Latest on the [Releases page](https://github.com/ziffr/ziffr/releases/latest). Ziffr never calls home to tell you about it: watch the repository's releases on GitHub, or subscribe to `https://github.com/ziffr/ziffr/releases.atom`, to hear about each one, and read "For self-hosters" in its notes before you upgrade.

Read the notes of every release between your version and the new one on the [Releases page](https://github.com/ziffr/ziffr/releases) (up to 0.11.0 in [CHANGELOG.md](../CHANGELOG.md)); notes for you are under "For self-hosters". The Installation settings page says which release runs. Then download the new version's `compose.yml` (each release has it attached) and start again:

```sh
curl -fsSL https://github.com/ziffr/ziffr/releases/download/vX.Y.Z/compose.yml -o compose.yml
docker compose pull
docker compose up -d
```

`migrate` applies the new migrations before the new app starts. Migrations only add, so nothing is taken away from the version before.

## Backups

Everything is in two volumes: `ziffr_db` (the data) and `ziffr_keys` (the keys made on the first start). Back up both. Without the keys a restored database still opens, but everyone signs in again and stored Slack tokens can no longer be read. A database dump that runs while Ziffr does:

```sh
docker compose exec -T db pg_dump -U postgres -d postgres --format custom > ziffr-$(date +%F).dump
docker run --rm -v ziffr_keys:/keys -v "$PWD":/out alpine tar czf /out/ziffr-keys-$(date +%F).tgz -C /keys .
```

### Restoring a backup

Restore into a new install or onto the one you have, from the folder of `compose.yml`, with the database running. On a new machine, first put the keys back, then start only the database:

```sh
docker volume create ziffr_keys
docker run --rm -v ziffr_keys:/keys -v "$PWD":/in:ro alpine tar xzf /in/ziffr-keys-2026-12-01.tgz -C /keys
docker compose up -d --wait db
```

Then restore the dump with the script that comes with Ziffr. Download the copy attached to the release you run (`curl -fsSLO https://github.com/ziffr/ziffr/releases/download/vX.Y.Z/restore.sh`, with your version for `X.Y.Z`) and run it:

```sh
sh restore.sh ziffr-2026-12-01.dump
```

The script stops the app, restores the dump, checks that the sign-in data and the Metrics are back, and starts the app again. It ends with a plain sentence that says it worked, or says what is missing. It refuses a missing file, a file that is not a dump, and a database that is not running. If the database already holds Metrics it stops and changes nothing, because a restore replaces them; run it again with `--yes` if that is what you want.

Why it matters: the script restores as `supabase_admin`, the database's own superuser. A restore as the `postgres` role looks as if it worked but silently loses the sign-in data and most tables, with hundreds of errors that are easy to miss. Do not restore as `postgres`.

To check by hand, sign in and open a Metric you know. Or count: `docker compose exec -T db psql -U postgres -d postgres -Atc "select count(*) from public.metrics"`.

Try a restore once, on a spare machine or folder, before you rely on the backup: a backup nobody has restored is a hope, not a backup. The dump can also move to a Supabase project of your own: both use the same migration history.

## Stopping and removing

`docker compose stop` stops Ziffr, and `docker compose up -d` starts it again with everything as it was. `docker compose down -v` removes it **with all its data and keys**.

## Before you invite anyone

- [ ] `ZIFFR_DOMAIN` set, and `https://` works
- [ ] A mail server set, with SPF and DKIM for the sender's domain; a sign-in link and an invitation reach a real inbox
- [ ] Backups of `ziffr_db` and `ziffr_keys`, and one restore tried
- [ ] The demo off (the default on a domain), unless you set `ZIFFR_DEMO=1` to offer it; a demo that visitors may change only as a demo-only Ziffr, with the [checklist](../docs/guides/self-hosting.md#before-you-open-it-a-checklist) done
- [ ] The workspace's time zone and run hour set on the Team page; after the run hour, the Workflows page shows a run "by the clock"

## Building the image yourself

From the repository root: `docker build -f docker/Dockerfile -t ziffr .`, then `ZIFFR_IMAGE=ziffr docker compose -f docker/compose.yml up -d`. `sh docker/smoke-test.sh` checks a running stack from outside, as each release does.
