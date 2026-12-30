# Ziffr with Docker

Run Ziffr with Docker Compose, on a laptop to try it or on a server for your team. [Running Ziffr yourself](../docs/guides/self-hosting.md) covers the settings of an Installation in more depth, the other way to run it (your own Supabase project), and [the license](../docs/guides/self-hosting.md#the-license) (run it for your own organisation, do not offer it to others as a service).

## Start

You need Docker with Compose 2.24 or newer, and about 1 GB of free memory (about 2 GB with [Automation](#automation-optional); see [How much memory and disk it needs](#how-much-memory-and-disk-it-needs)).

1. Make an empty folder, for example `ziffr`, and open a terminal in it.
2. Download the compose file and start:

```sh
curl -fsSL https://github.com/ziffr/ziffr/releases/latest/download/compose.yml -o compose.yml
docker compose up -d
```

3. Open http://localhost. Enter your address under **Work email** and click **Email me a link**.
4. Without a mail server, the link is in Mailpit at http://localhost:8025, which only this machine reaches. Click it.
5. Under **Set up your Workspace**, enter a **Workspace name**, for example `Northwind`, and click **Create Workspace**. You are its Owner.

**On a server.** Point a domain at it (an A or AAAA record), open ports 80 and 443, and add the domain to `.env` next to `compose.yml`:

```sh
echo "ZIFFR_DOMAIN=ziffr.example.com" >> .env
docker compose up -d
```

Ziffr is then at `https://ziffr.example.com`, with a certificate from Let's Encrypt that renews itself. Set a mail server too, before anyone else signs in.

**Or let the installer ask.** It asks for the folder, the domain, the mail server, whether to offer the demo and what your organisation is called, writes `.env` and starts Ziffr:

```sh
curl -fsSL https://github.com/ziffr/ziffr/releases/latest/download/install.sh | sh
```

## A developer stack

This stack includes n8n, which is not part of Ziffr and has its own terms: read [Automation](#automation-optional) first.

For building automations against a Ziffr of your own, one command sets up Ziffr, Automation with its MCP server and a mail inbox on this machine only:

```sh
curl -fsSLO https://github.com/ziffr/ziffr/releases/latest/download/dev-stack.sh && sh dev-stack.sh
```

**What you need first:**

- macOS or Linux, with Docker running and Compose 2.24 or newer, and `curl`.
- About 2 GB of free memory, since the stack runs Automation.
- `ssh-keygen` from OpenSSH 8.2 or newer, to check the downloads.
- A web browser. No mail server: sign-in emails land in a test mailbox on your machine.
- Optional: an AI assistant such as Claude Code, and Node.js 20 or newer. Without Node the stack helper runs in a container.

From a clone of the repository: `ZIFFR_IMAGE=ziffr:local sh docker/dev-stack.sh`, after building that image (see [Building the image yourself](#building-the-image-yourself)).

The script leads through it in the terminal, in four steps (five on a server): answer a few questions, install, sign in (then create your Workspace and become the administrator), connect your assistant. It first says what Ziffr and n8n are and under which licences they come, then asks whether to go on. A yes-or-no question takes only the words `yes`, `no` or `cancel`; there is no default, so Enter asks again. Every question takes `cancel`: before installing nothing is left behind, later what is installed stays, `sh dev-stack.sh` carries on where you left off and `sh dev-stack.sh remove` deletes it. The output of Docker and the installer goes to `setup.log` in the folder (`~/ziffr-dev`), readable by you alone and without passwords, keys, the setup code or sign-in links.

It asks for your email address and, twice, a password for n8n's owner. The password is not stored: only its hash goes into the settings file. It then asks whether your AI assistant may work with n8n, which means making an n8n API key for the [stack helper](https://www.npmjs.com/package/@ziffr/stack-helper). That key is full control of your Automation. It is written only to `~/.ziffr-stack-helper/settings.json`, readable by you alone. After a yes you choose how long it works: 30 days, 90 days, 1 year, or until you delete it (not offered on a server with a domain, where the key also works over the internet). `sh dev-stack.sh finish` asks again about anything you skipped, and also offers a new key when the old one has ended or was deleted. Without a terminal, set `ZIFFR_DEV_API_KEY=yes` and `ZIFFR_DEV_API_KEY_DAYS` to `30`, `90`, `365` or `never`; a `ZIFFR_DEV_API_KEY=yes` left set makes a new key on a later run without a terminal when the old one is missing, ended or deleted. You can also make one yourself:

```json
{ "targets": { "dev": { "n8nUrl": "http://localhost:5778", "n8nApiKey": "...", "ziffrUrl": "http://localhost:8180", "workspaceId": "..." } } }
```

Ziffr's ready-made automations (the templates of this release) are loaded into Automation: by `install.sh` and `update.sh` when it is on, and by `dev-stack.sh` on every start. They arrive tagged **Ziffr ready-made**, with this Ziffr's address filled in, and switched off (open one, connect it to your system and press **Publish** to use it), without any sign-in, and open to your assistant through MCP (an automation of your own that says `availableInMCP: false` stays closed). One that is there already is never overwritten, so your changes stay; one you deleted comes back on the next start. So an update adds the templates that are new; to take the newer version of one you already have, delete it (export it first if you changed it) and run `sh update.sh` again, or `sh dev-stack.sh`. A Feed Key or a sign-in is never set up for you: you make the Feed in Ziffr and add your sign-ins in Automation, then publish. Automations of your own lie in folders as `*.json` files and load the same way with `sh dev-stack.sh automations FOLDER...`.

On a server of your own, give two host names that point at it, with ports 80 and 443 open: `sh dev-stack.sh ziffr.example.com n8n.example.com`. It asks for your mail server as well (without one, sign-in links only reach the server's own inbox), and Automation's owner account is made before its address opens. The addresses are then public. Before you connect an assistant, sign in to `https://n8n.example.com` and, under **Settings → Instance-level MCP**, set **Allowed callback URLs** to **Only trusted URLs** and list your assistant's (for Claude Code `http://localhost/callback`); n8n allows every address until you do. Never approve a request you did not start. Then point the assistant on your own computer at `https://ziffr.example.com/mcp` and `https://n8n.example.com/mcp-server/http`. `ZIFFR_AUTOMATION_PUBLIC` given to the script is kept in its settings file.

The stack helper comes out of the image (`~/ziffr-dev/stack-helper`), so nothing is installed from npm. If Claude Code is there, the script offers to add both MCP servers and the helper to it; the settings for other assistants are saved, without a key, to `~/ziffr-dev/assistant-settings.json`. Allowing your assistant in (the consent screens), signing in to your source systems and a tunnel stay yours.

In the browser you then sign in to Ziffr, create your first Workspace (Ziffr asks for it right away), and become the administrator at `/installation` with the setup code the script shows at a terminal; the script offers to open the first page and ticks each of the three off as you do it. The emailed sign-in link works only in the browser where you entered your address; elsewhere, type the code from the same email. The addresses are `http://localhost:8180` (Ziffr), `:5778` (Automation) and `:8125` (mail); where one of them is taken on the first run, the next free one is used. Choose ports with `ZIFFR_HTTP_PORT` and the like on that run, another folder with `ZIFFR_DIR`. What is left to do is on Ziffr's Start-up page, `/installation/start`.

So that you can make, try and publish Starter Kits, the stack has Starter Kit drafts switched on, which another installation has not. Like every installation it is connected to the Marketplace, so **your server talks to `marketplace.ziffr.net`** (what it sends: [Starter Kits](../docs/user-guide/23-starter-kits.md#from-the-marketplace)). It also gets Ziffr's public Marketplace Keys, which are not a secret. A run of `sh dev-stack.sh` adds what the settings file (in the stack's folder) does not name yet, also to an existing stack, and keeps what it does. To switch the Marketplace off, use **Installation settings → Marketplace**, or set `ZIFFR_MARKETPLACE=off` in that file; for drafts set `ZIFFR_PACK_DRAFTS=0`. Then run `sh dev-stack.sh` again.

To delete the stack, run `sh dev-stack.sh remove`. It says what will be deleted, needs a typed `yes`, and then removes the containers, the volumes, the folder's set-up files, this stack's entry in the stack helper settings and, after a second `yes`, this stack's user-scope entries in Claude Code. The backups made before an update (`backups` in the folder, with your data and keys) are deleted only on a `yes` of their own. Files of your own in the folder stay, and so does the `automations` folder in it when it is not empty (it may hold the only copy of your work) and the stack helper's backups in `~/.ziffr-stack-helper/backups/dev`. It removes only a folder that `dev-stack.sh` set up, and stops if its `compose.yml` is missing. If it is stopped half way, run it again.

### Developer stack or compose install?

It is the same Ziffr from the same containers. The developer stack is the compose install, already set up for building things. To use Ziffr, take the compose install.

| | Developer stack | Compose install |
| --- | --- | --- |
| For | Building flows, Starter Kits or assistant setups | Using Ziffr |
| Ziffr and its database | The same | The same |
| Demo | Offered on `localhost`; off on a domain unless `ZIFFR_DEMO=1` | Offered on `localhost`; off on a domain unless `ZIFFR_DEMO=1` |
| Built-in test inbox (Mailpit) | Yes | Yes |
| Automation (runs on n8n) | Always on | Optional |
| Ready-made flows | Loaded for you, switched off | You import them |
| AI assistant | The script sets it up after your yes | You [set it up](#let-your-assistant-build-automations) |
| ngrok tunnel | Not offered by the script | [Optional](#a-tunnel-with-ngrok), without a domain |
| Reached at | `http://localhost:8180`, from this machine only. Or a server of your own with two host names | `http://localhost`, or `https` on your domain |

## What runs

| Service | What it does | Reachable |
| --- | --- | --- |
| `proxy` | Caddy: HTTPS, and the only way in. Of Auth it passes on only what a browser needs (the sign-in link, a provider's way in and back) | ports 80, 443 |
| `app` | Ziffr itself | inside only |
| `pages` | More processes that only draw pages; none unless `ZIFFR_PAGE_PROCESSES` is set ([below](#many-people-at-the-same-time)) | inside only |
| `db` | Postgres: all of Ziffr's data, in the `ziffr_db` volume | inside only |
| `auth` | Supabase Auth: sign-in links and providers | inside only (see `proxy`) |
| `rest` | PostgREST, which Ziffr's core reads and writes through | inside only |
| `init` | Makes the keys on the first start, then on every start writes each service a settings file only that service can read, then stops | none |
| `migrate` | Applies new migrations on every start and fills in the demo the first time, then stops | none |
| `clock` | Calls the [scheduled jobs](../docs/guides/jobs.md) on time; with the two Usage Feed keys set, also the Usage Feed daily at 05:00 UTC | none |
| `mail` | Mailpit: catches every email while no mail server is set. Anyone with a shell on the machine can read it | 127.0.0.1:8025 |

## How much memory and disk it needs

Measured in December 2026 with Docker on an Apple laptop (arm64), with a fresh Installation and a little use (first values, the scheduled jobs, 400 page and API requests; with Automation also 200 webhook calls). A large Installation needs more, mostly in `db`. The self-install test fails when the stack goes far above these figures.

| Memory | Idle | A minute after use | Highest seen |
|---|---|---|---|
| Ziffr without optional parts | 0.35 GB | 0.6 GB | 0.75 GB |
| with Automation | 0.7 GB | 1.05 GB | 1.1 GB |

After use, the largest parts are `db` (about 300 MB), `app` (about 190 MB, about 300 MB while busy) and, with Automation, `automation` (about 440 MB). The processor is all but idle when nobody uses it (under 1%).

The first download is about 620 MB, mostly the Ziffr image (175 MB) and PostgreSQL (370 MB). Automation adds about 310 MB, the PDF service about 1 GB. Your data comes on top: an empty database takes about 40 MB.

To stay this small, `compose.yml` switches PostgreSQL's compiler off (`jit`), limits PostgREST to 6 connections and 2 threads, limits the memory of the app's runtime to 768 MB, keeps n8n's record of past runs for 7 days (2,000 runs at most) and does not load n8n's own AI assistant and agents screens. Each can be changed in a `compose.override.yml`, for example `EXECUTIONS_DATA_MAX_AGE` (hours) or `N8N_DISABLED_MODULES` (empty to load everything) under `services: automation: environment:`.

**A server with little memory.** The app is not limited in memory. If you limit its container (`mem_limit`), give it 640 MiB or more, and at 640 MiB tell Node how much of it to use, in a `compose.override.yml` next to `compose.yml`:

```yaml
services:
  app:
    mem_limit: 640m
    environment:
      NODE_OPTIONS: --max-old-space-size=448
```

## Settings

All go in `.env` next to `compose.yml`, and all are optional. After changing one, run `docker compose up -d` again.

| Setting | What it is |
| --- | --- |
| `ZIFFR_DOMAIN` | The domain people reach Ziffr at, such as `ziffr.example.com`. Empty: `http://localhost` |
| `ZIFFR_ORGANISATION_NAME` | What your organisation is called, 1 to 80 characters without line breaks or tabs, in single quotes. The installer asks for it. Empty on a new Installation: "My organisation". Applied only while the organisation still has its first name, so a rename in Ziffr is kept; an Installation that already runs is not renamed |
| `ZIFFR_SMTP_URL`, `ZIFFR_MAIL_FROM` | Your mail server, as `'smtps://user:password@smtp.example.com:465'`, and the sender, as `'Ziffr <ziffr@example.com>'`, each in single quotes. Used for sign-in links too. Without them, emails go to Mailpit ([email](../docs/guides/email.md)), unless an Installation Admin sets a mail server on the Installation settings page; sign-in links always use these |
| `ZIFFR_INSTALLATION_ADMINS` | Addresses of the people who run this Installation, separated by commas; they open `/installation` without the setup code from `docker compose logs app`, run in the stack's folder ([Installation settings](../docs/guides/self-hosting.md#installation-settings)) |
| `ZIFFR_AUTH_PROVIDERS` and `SUPABASE_AUTH_EXTERNAL_*` | Sign-in with Google, Microsoft, GitHub or LinkedIn, as in `.env.example`. The provider's redirect address is `https://<your domain>/auth/v1/callback` |
| `ZIFFR_DEMO` | Whether visitors can try the demo without an account. On at `http://localhost`, off on a domain unless `ZIFFR_DEMO=1` |
| `ZIFFR_PAGE_VIEW_SCRIPT`, `ZIFFR_PAGE_VIEW_DOMAIN` | Count page views with your own Plausible-compatible analytics; off unless set ([page view script](../docs/guides/self-hosting.md#page-view-script)) |
| `ZIFFR_FEEDBACK_PROMPT` | `true` or `false`: whether signed-in people are asked now and then if they like Ziffr, with a link to the repository on GitHub. Empty: off here (on only for hosted Ziffr) |
| `ZIFFR_DEMO_ONLY` | `1` makes this Ziffr a public demo and nothing else: the login page offers only the demo, nobody can sign in or make an account, and the demo starts fresh every night at 03:30 UTC. See [below](#running-a-public-demo-that-visitors-may-change) |
| `ZIFFR_DEMO_CHANGES`, `ZIFFR_DEMO_ADDRESS_KEY` | Only with `ZIFFR_DEMO_ONLY=1`: `1` lets visitors change the demo, which starts fresh every 15 minutes after a change; the key (at least 32 characters, `openssl rand -hex 32`) is what their changes are counted under |
| `ZIFFR_SHOWCASE_ONLY` | `1` makes this Ziffr hold Showcases and nothing else (spec 0101, ADR 0021): no sign-up, no trial and no Workspace the Showcase Runner did not make, no mail (every message stays in the Outbox), and no call to any address outside, not even a name lookup. Set it on a Showcase Installation of its own, never beside real Workspaces. Sign-up in Auth is turned off, and Ziffr stops with an error if `ZIFFR_SMTP_URL`, any `SUPABASE_AUTH_EXTERNAL_*` provider or the Usage Feed keys (`ZIFFR_USAGE_KEY`, `ZIFFR_USAGE_FEED_KEY`) are set |
| `ZIFFR_USAGE_KEY`, `ZIFFR_USAGE_FEED_KEY` | Turn on the Usage Feed (spec 0031): the Installation's daily totals, sent into a Workspace of your own. A Usage Key from the Installation settings page and a Feed Key from that Workspace; with one missing nothing runs and nothing is sent. Only the clock reads them. `ZIFFR_USAGE_SOURCE_URL` and `ZIFFR_USAGE_FEED_URL` name another Installation to read or to send to. See [Usage](../docs/guides/usage.md) |
| `ZIFFR_ONE_DEFAULT_PER_PERSON` | `1`: each person may own only one Workspace on the default Workspace Limit |
| `ZIFFR_DEFAULT_METRICS_LIMIT` | The most Metrics a Workspace may hold unless it has a limit of its own (Archived Metrics not counted); unset means no limit. Also on the Installation settings page |
| `ZIFFR_DEFAULT_LIMIT_LABEL` | What the default limit is called, such as Standard; at most 30 characters |
| `ZIFFR_DELETE_UNUSED_AFTER_DAYS` | With a default limit: days without a sign-in or a value after which a Workspace on it is warned, and deleted 14 days later (30 to 3650; unset: never). Also on the Installation settings page |
| `ZIFFR_MARKETPLACE` | The Marketplace connection for Starter Kits (spec 0030): on unless `off`. While on, the server also sends a daily message with the Installation ID and the Ziffr version (spec 0070). `ZIFFR_MARKETPLACE_URL` names another Marketplace (https). Also switched at set-up and on the Installation settings page |
| `ZIFFR_DEFAULT_WORKSPACE_ALLOWANCE` | Hosted Installations only: the most Workspaces of an Organisation without a paid plan; unset means no limit |
| `ZIFFR_DEFAULT_PEOPLE_ALLOWANCE` | Hosted Installations only: the most people (Guests not counted) of an Organisation without a paid plan; unset means no limit |
| `ZIFFR_DEFAULT_GUEST_ALLOWANCE` | Hosted Installations only: the most Guests of an Organisation without a paid plan; unset means no limit |
| `ZIFFR_CLOUD_KEY`, `ZIFFR_CLOUD_URL` | Hosted Ziffr only: the secret that signs Ziffr Cloud's API calls and the Owners' handover (at least 32 characters, environment only), and where Owners are handed over to. Self-hosters leave them unset: trials exist only where the key is set |
| `ZIFFR_LIMIT_*` (listed in `.env.example`) | Sending limits (ticket #516): emails, chat messages, Alerts, values, calls, Webhooks, sign-in links, Contacts and Snapshots per day, hour or minute, each moved within a range and never switched off. Also on the Installation settings page |
| `ZIFFR_TURNSTILE_SITE_KEY`, `ZIFFR_TURNSTILE_SECRET` | Cloudflare Turnstile on the sign-in form: no link is sent before the server has checked the answer with Cloudflare. For any public Ziffr |
| `ZIFFR_SITE_URL`, `ZIFFR_PROXY_HOPS` | Only [behind a reverse proxy of your own](#behind-a-reverse-proxy-you-already-run): the address people reach, such as `https://ziffr.example.com`, and how many proxies add to `X-Forwarded-For` (yours and Caddy: `2`) |
| `ZIFFR_ADMIN_URL` | An address of its own for the Installation settings, which then answer only there; you restrict who reaches it ([how](../docs/guides/self-hosting.md#an-address-of-its-own-for-the-installation-settings)) |
| `ZIFFR_REMOTE_MCP` | The remote MCP Server at `https://<your domain>/mcp`, for assistants such as Claude.ai. On with a domain, off at `http://localhost`; `0` turns it off, `1` on |
| `ZIFFR_HTTP_PORT`, `ZIFFR_HTTPS_PORT`, `ZIFFR_MAIL_PORT` | Other ports on this machine, when 80, 443 or 8025 are taken |
| `ZIFFR_IMAGE` | Another image than the version `compose.yml` names, such as `ghcr.io/ziffr/ziffr:X.Y.Z` or one you built |
| `ZIFFR_PAGE_PROCESSES` | How many more processes draw the pages people open most, for many people at the same time ([below](#many-people-at-the-same-time)). Empty: none |
| `ZIFFR_TELEGRAM_BOT_TOKEN` | Messages and answers by Telegram, from a bot you made with @BotFather ([Telegram](../docs/guides/telegram.md)). Needs a domain, as Telegram sends answers over https |
| `ZIFFR_TEAMS_APP_ID`, `ZIFFR_TEAMS_APP_SECRET`, `ZIFFR_TEAMS_TENANT_ID` | Microsoft Teams with a bot of your own ([Microsoft Teams](../docs/guides/teams.md)). Needs all three and a domain |
| Slack, replies by email, `ZIFFR_USER_GUIDE_URL` | As in [`.env.example`](../.env.example) and their guides |
| `ZIFFR_JWT_SECRET`, `ZIFFR_DB_PASSWORD`, `ZIFFR_JOB_SECRET`, `ZIFFR_SECRETS_KEY`, `ZIFFR_AUTH_HOOK_SECRET` | Only if you keep keys in a secret store: a value set here wins over the one made on the first start. Set them before the first start; the database password cannot change this way afterwards. `ZIFFR_AUTH_HOOK_SECRET` signs Auth's Send Email Hook, through which Ziffr sends sign-in links with the mail server in effect; inside the stack the app answers to `host.docker.internal` for it, so that name does not reach this machine from the app |

## Behind a reverse proxy you already run

Use this when another proxy (Nginx Proxy Manager, Traefik, a load balancer) already holds ports 80 and 443. It handles HTTPS and sends requests to Ziffr's `proxy` over plain HTTP.

1. Leave `ZIFFR_DOMAIN` empty, so Caddy asks for no certificate.
2. Set `ZIFFR_SITE_URL=https://ziffr.example.com` and `ZIFFR_PROXY_HOPS=2`. Your proxy must pass the `Host` header on.
3. In a `compose.override.yml` next to `compose.yml`, publish Caddy's port only where your proxy reaches it, and nowhere on the internet:

```yaml
services:
  proxy:
    # A proxy running on this machine itself:
    ports: !override ["127.0.0.1:8930:80"]
    # A proxy in a Docker container: the gateway address of its network instead, here 172.19.0.1
    # (docker network inspect <its network> shows it).
    # ports: !override ["172.19.0.1:8930:80"]
```

4. Tell Caddy to trust your proxy. Add these lines to the global block at the top of the Caddyfile (in `compose.yml`, under `configs: caddyfile`; keep it in a `compose.override.yml` that replaces that config, so it survives an upgrade). Use `172.19.0.0/16` for a proxy in a Docker network, or `127.0.0.1/32` for one on this machine.

```caddyfile
servers {
	trusted_proxies static <your proxy's address or range>
	trusted_proxies_strict
}
```

If you replace the Caddyfile, keep this line in the block that forwards to `auth:9999`:

```caddyfile
reverse_proxy auth:9999 {
	header_up X-Ziffr-Client {client_ip}
}
```

5. Point your proxy at `http://127.0.0.1:8930` (or `http://172.19.0.1:8930`).

Why step 4: Caddy believes `X-Forwarded-For` only from proxies it trusts. Until then Ziffr finds no client address, and every limit that counts by address (sign-in links, the demo's limits) either skips it or refuses. Do not use a range wider than your proxy: whoever it covers can claim any address. A public demo also needs `ZIFFR_DEMO_ADDRESS_KEY`; where visitors may change the demo and no client address is found, the server log says once every 15 minutes `demo: no trusted client address: check ZIFFR_PROXY_HOPS`, and changes are refused as "The demo is busy".

**The scheme behind a proxy.** The Showcase API refuses a key over plain HTTP, and reads the scheme from the last entry of `X-Forwarded-Proto`. Your outer proxy must overwrite that header, not pass through what the caller sent, for example nginx `proxy_set_header X-Forwarded-Proto $scheme;`.

Do not put Caddy on your proxy's Docker network instead: Caddy finds the app, Auth and PostgREST by their short names (`app`, `auth`, `rest`), and a container of the same name on that network (Nginx Proxy Manager's is called `app`) would receive Ziffr's requests.

## Running a public demo that visitors may change

A demo-only Ziffr can let visitors try the everyday work. What they change is seen by every visitor and gone when the demo starts fresh, every 15 minutes after a change. Read the whole guide, with its checklist, first: [Running a public demo that visitors may change](../docs/guides/self-hosting.md#running-a-public-demo-that-visitors-may-change).

1. In the settings file next to `compose.yml`, set `ZIFFR_DEMO_ONLY=1`, `ZIFFR_DEMO_CHANGES=1`, `ZIFFR_DEMO_ADDRESS_KEY` (from `openssl rand -hex 32`) and, behind your own proxy, `ZIFFR_PROXY_HOPS=2` with Caddy trusting that proxy (above). Never on an Installation that holds real Workspaces: Ziffr refuses to open the demo to visitors while another Workspace exists.
2. Run `docker compose up -d`. The clock follows the two demo settings by itself.
3. Call the reset job once by hand so the database opens: `curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://<your domain>/api/jobs/demo-reset`

To go back, remove `ZIFFR_DEMO_CHANGES`, start again and call the job once more. A demo whose seed did not finish (every visit refused) is reset again at the next call.

## Many people at the same time

One process of Ziffr uses one processor core. Where many people work at the same moment and the server has cores to spare, let more processes draw pages: add `ZIFFR_PAGE_PROCESSES=1` to your settings file and run `docker compose up -d`.

- The proxy then shares the reading of Home, the list of Metrics, a Metric, the list of dashboards and a dashboard between them and `app`. Everything else stays with `app`: saving, the API, scheduled jobs, files, settings, searches and a Metric's Where used.
- One is right for a server with two cores and 4 GB of memory; with more cores, take at most the number of cores less two, as the database needs some too. Count about 600 MB of memory for each.
- Do not scale `app` itself (`--scale app=2`): it keeps the pace limits, the guard against a form sent twice and the jobs that are running in its own memory, so two of them would not know of each other.

To go back, remove the line (do not set it to `0`) and run `docker compose up -d`.

## PDF files made on the server (optional)

A small second service can turn a deck into a PDF on the server. You do not need it to print a deck or save it as PDF from the browser. Deck Mails and the deck file that the API and assistants give out use this service for PDF; without it they offer PowerPoint only.

To switch it on, add `COMPOSE_PROFILES=pdf` to your settings file and run `docker compose up -d`. Starting with `--profile pdf` alone is not enough, because Ziffr must be told as well.

- It runs `mcr.microsoft.com/playwright`, Microsoft's public image with a browser in it: about 1 GB to download, and up to 1 GB of memory while it makes a file.
- It has no access to the database and publishes no port. It sits on a network of its own with the app and no way out (`internal: true`), and knows one secret that Ziffr shares with it.
- It makes one PDF at a time, of at most 100 pages and 10 MB, and gives up after 45 seconds.
- The browser inside runs without Chromium's own sandbox, because the container has no rights to set one up. The container has no extra rights and a read-only file system, and only opens pages Ziffr draws itself. Still, one exploit of that browser would take over the service, so give it no way out, also where you run it another way.
- It uses only the fonts Ziffr serves itself. A deck in a Google font is set in a similar one, so a line may break differently than on screen.

To switch it off, remove the line, run `docker compose up -d --remove-orphans` and, if you like, delete the `pdf` volume.

## Automation (optional)

Automation is an automation tool of your own beside Ziffr, for flows that read numbers from your other systems and send them in, or act on Ziffr's Webhooks. It runs on [n8n](https://n8n.io).

> **n8n is not part of Ziffr.** Automation is n8n, which another company makes. Ziffr only sets it up beside itself, for your convenience; Docker downloads it from n8n's own registry. Ziffr's license does not cover it and gives you no rights to it. You use it under n8n's terms, its [Sustainable Use License](https://docs.n8n.io/sustainable-use-license/), and following them is your responsibility. In short, at the time of writing (December 2026): it is free for your own organisation's internal business use and for personal, non-commercial use; you may not sell it or offer it to others as a service; some features need a paid licence from n8n. Their text counts, not this summary. n8n can change its terms at any time: check the current ones on n8n's site, and that your use complies, before you switch it on and after upgrades.

It cannot be switched on with `ZIFFR_SHOWCASE_ONLY`, because n8n can send anything anywhere.

To switch it on, add to your settings file and run `docker compose up -d`:

```sh
COMPOSE_PROFILES=automation          # with the PDF service too: pdf,automation
```

The [installer](#start) asks for it and does all of this.

**Without a domain** it is at http://localhost:5678 on this machine only (from elsewhere: an SSH tunnel). Open it and create the owner account.

**With a domain** it has a host name of its own, `automation.<your domain>`: point that name at this machine too (an A or AAAA record). Any other name works, such as `automation.example.com` beside `app.example.com`: set `ZIFFR_AUTOMATION_DOMAIN`. Caddy gets its certificate. Whoever opens a new n8n first can claim its owner account, so Ziffr publishes it only once the owner account is set in the settings file. The installer writes both lines for you; by hand, make the hash of the password (it is asked for, not shown):

```sh
read -rs PW; printf %s "$PW" | docker compose run --rm -T --no-deps --entrypoint node automation -e "const b=require('/usr/local/lib/node_modules/n8n/node_modules/bcryptjs');let s='';process.stdin.on('data',(d)=>s+=d).on('end',()=>console.log(b.hashSync(s,10)))"
```

```sh
ZIFFR_AUTOMATION_OWNER_EMAIL='you@example.com'
ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH='$2b$10$...'     # in single quotes
```

These two lines are applied at every start: change the password by changing the hash, not in n8n. The password itself never goes in the settings: Ziffr does not start with `ZIFFR_AUTOMATION_OWNER_PASSWORD` there. Without them (and without `ZIFFR_AUTOMATION_OWNER=exists`) the editor stays at http://localhost:5678 on the server (an SSH tunnel). Webhooks and forms are public either way, unless `ZIFFR_AUTOMATION_PUBLIC=none`, see below.

**When the owner account already exists** (made on the server, or by whoever handed the server to you), and the settings do not hold its password, say so with `ZIFFR_AUTOMATION_OWNER=exists`. Ziffr looks into Automation's database first: without an owner account there, or with a database it cannot read, it does not start, and Automation does not either, so a new one is never open to whoever comes first. To recover, remove the line, run `docker compose up -d`, make the account on the server, then add the line again. Remove it also before you delete the Automation volume.

The owner account is never made through the public address: it answers 404 to n8n's set-up of the first account, with either way of saying who the owner is. After `n8n user-management:reset`, restart Automation and make the owner again on the server: with the two owner lines the start does it; otherwise remove `ZIFFR_AUTOMATION_OWNER=exists`, run `docker compose up -d`, open http://localhost:5678 (from elsewhere: an SSH tunnel), create the account, then add the line again.

**Another way to the editor** (a private network, a proxy of your own): set `ZIFFR_AUTOMATION_EDITOR_URL` to the address people open it at, such as `https://box.internal.example:8443`. Ziffr links there and n8n builds its own links from it; with `https` the sign-in cookie is secure. It opens nothing by itself: the way there is yours to set up, to port 5678 (`ZIFFR_AUTOMATION_PORT`), which listens on 127.0.0.1 only. Never give the public a way to port 5678: use it for the editor, over a private network only.

### Reaching the webhooks

A source system (a CRM, a shop) that reports a change calls a webhook of an Automation Template. Only the paths `/webhook/`, `/webhook-waiting/`, `/form/` and `/form-waiting/` need to be reachable; A template's webhook asks for a password or a signature and does nothing without it. **A webhook or form you built yourself without a login is public too, as soon as a domain is set**: on an existing install an upgrade opens it. Give each one a login, or close everything with `ZIFFR_AUTOMATION_PUBLIC=none` and run `docker compose up -d`. The address to paste into the source system is the Production URL of the node "Something changed" in n8n; Ziffr also shows it when you download a template, and the installer prints its start. Pick one way:

- **A server with a domain.** Point `automation.<your domain>` at this machine (an A or AAAA record) and open ports 443 and 80 in the firewall (80 for the certificate). Caddy does the HTTPS. The webhooks are public as soon as Automation runs, also before the owner account exists; the editor, the API, MCP and the owner set-up stay closed then.
- **A tunnel**, for a machine without a public address. It goes to the hooks-only port `http://127.0.0.1:5680` (`ZIFFR_AUTOMATION_HOOKS_PORT`), which answers 404 to everything else. Then set `ZIFFR_AUTOMATION_WEBHOOK_URL` to the tunnel's `https` address and run `docker compose up -d`, so that n8n shows the outside address.
  - **ngrok (the default).** Ziffr's stack runs it for you: [A tunnel with ngrok](#a-tunnel-with-ngrok), below. You install and start no program yourself.
  - **[Cloudflare Tunnel](https://developers.cloudflare.com/tunnel/) (the other choice),** run by you: a named tunnel, which needs a domain of yours at Cloudflare, whose service is `http://localhost:5680`. A quick tunnel (`cloudflared tunnel --url http://localhost:5680`) gets a new address on every start and is for trying only. The traffic passes Cloudflare.
  - [Tailscale Funnel](https://tailscale.com/docs/reference/tailscale-cli/funnel) works the same way: `tailscale funnel --bg 5680`.
- **A reverse proxy of your own.** Forward to `127.0.0.1:5680` and set `ZIFFR_AUTOMATION_WEBHOOK_URL`.
- **No way in.** Leave the templates on their schedule. Nothing else is needed.

Never tunnel to port 5678.

### A tunnel with ngrok

For a machine without a public address (a laptop, a server behind a router) whose source system must call a webhook. Off unless you switch it on.

**What it reaches.** Only `/webhook/`, `/webhook-waiting/`, `/form/` and `/form-waiting/`. ngrok runs in a container that shares a network with one small relay and nothing else of the stack; the relay passes on only to the hooks-only site, which answers 404 to the editor, its API, MCP and Ziffr. The tunnel has a port of its own on the proxy, served only while `tunnel` is on: a tunnel container left running after you switch it off reaches nothing. **This is not full isolation:** the ngrok container has a way out to the internet, and on Docker Desktop it can reach ports of your machine, also those published on 127.0.0.1 such as the editor's. So claim Automation's owner account before you open the tunnel. **The traffic passes ngrok:** HTTPS ends at ngrok, so ngrok can read what a source sends, including its password header. If that is not acceptable, do not use it.

**Free plan limits** ([ngrok's list](https://ngrok.com/docs/pricing-limits/free-plan-limits), checked December 2026; they can change): 1 GB of data out and 20,000 requests a month, 4,000 requests a minute, 3 endpoints online at once, one fixed "dev domain" that ngrok picks for you (your own domain name needs a paid plan). A browser opening a page, such as a form, first sees ngrok's warning page; a source system's calls and `curl` do not.

By hand, in this order:

1. **Make an account** at <https://dashboard.ngrok.com/signup> (free).
2. **Copy your authtoken** from <https://dashboard.ngrok.com/get-started/your-authtoken>. It is a secret: it goes into the settings file only, never into Ziffr, a chat or a repository.
3. **Note your dev domain** at <https://dashboard.ngrok.com/domains> (such as `name.ngrok-free.app`).
4. **Claim the owner account first**, if Automation has none yet: with only the `automation` profile running, open http://localhost:5678 and create it (or set the two `ZIFFR_AUTOMATION_OWNER_` lines above and run `docker compose up -d`). While there is no account, the stack refuses to start with `tunnel`, however you start it. Then **put the token and domain in** the settings file next to `compose.yml`, and add `tunnel` to the profiles you already have:

```sh
COMPOSE_PROFILES=automation,tunnel
NGROK_AUTHTOKEN=paste-your-token-here
NGROK_DOMAIN=name.ngrok-free.app
```

5. **Start:** `docker compose up -d --wait`. It fails if ngrok cannot connect; `docker compose logs tunnel` says why.
6. **Find the address:** `docker compose logs tunnel | grep url=`. It is `https://` and your dev domain, and `docker compose logs init` names it too. Ziffr and n8n now use it in the webhook addresses they show (a `ZIFFR_AUTOMATION_WEBHOOK_URL` you set yourself wins). If you left `NGROK_DOMAIN` out, ngrok uses your dev domain anyway: add the line with the address you found and run step 5 again.
7. **Give the source the address and the secret.** In n8n, open your template's workflow, give the node **Something changed** a long random path and make its credential "Ziffr change call" (Header Auth, name `Authorization`, value `Bearer`, a space and a long random word). Stripe and Shopify sign their calls instead: see the note "How it updates" in the workflow. Switch the node on and publish the workflow. Copy its **Production URL** into the source system, with the same header or signing secret.
8. **Send a test call** from any machine, with your address, path and word (for a workflow with the header):

```sh
curl -i -X POST https://name.ngrok-free.app/webhook/your-path -H "Authorization: Bearer $WEBHOOK_WORD"
curl -i https://name.ngrok-free.app/
```

The first answers 200 and a run appears under **Executions** in n8n; without the header it is refused. The second must answer 404.

9. **Switch off:** `docker compose --profile tunnel rm -sf tunnel tunnel-gate`, take `tunnel` out of `COMPOSE_PROFILES` and delete the two `NGROK_` lines, then `docker compose up -d`. To make the token worthless, reset it in ngrok's dashboard.

**The installer** (without a domain, when you say yes to Automation) asks for the token, finds the address itself and writes `NGROK_DOMAIN` for you; steps 1, 2, 7, 8 and 9 stay yours. Before it opens a tunnel it asks for the Automation owner's email address and password (`ZIFFR_AUTOMATION_OWNER_EMAIL` and `ZIFFR_AUTOMATION_OWNER_PASSWORD` without a terminal); without them there is no tunnel. An empty answer means no tunnel; if `NGROK_AUTHTOKEN` is already set in your shell it asks first, and no is the default. Without a terminal it opens a tunnel only with `NGROK_TUNNEL=yes` and `NGROK_AUTHTOKEN`.

| Setting | What it does |
|---|---|
| `ZIFFR_AUTOMATION_DOMAIN` | The host name. Default `automation.<ZIFFR_DOMAIN>`. |
| `ZIFFR_AUTOMATION_PUBLIC` | `all` (default): the editor and the webhooks are public, once the owner account is set or exists. `hooks`: only `/webhook/`, `/webhook-waiting/`, `/form/` and `/form-waiting/` are public; the editor is not. `none`: nothing is public, neither the editor nor webhooks nor forms, and the `tunnel` profile is refused. |
| `ZIFFR_AUTOMATION_MCP` | `on`: n8n's MCP server, for [your assistant](#let-your-assistant-build-automations). `off` or unset: it is off. |
| `ZIFFR_AUTOMATION_PORT` | The port on 127.0.0.1. Default `5678`. |
| `ZIFFR_AUTOMATION_OWNER_EMAIL`, `ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH` | The owner account, both or neither. |
| `ZIFFR_AUTOMATION_HOOKS_PORT` | The hooks-only port on 127.0.0.1. Default `5680`. |
| `ZIFFR_AUTOMATION_WEBHOOK_URL` | The `https` address webhooks are reached at, when a tunnel or proxy of your own is in front. |
| `NGROK_AUTHTOKEN`, `NGROK_DOMAIN` | With the `tunnel` profile: your ngrok token (required) and your dev domain. [A tunnel with ngrok](#a-tunnel-with-ngrok). |
| `ZIFFR_AUTOMATION_OWNER` | `exists`: the owner account is already in Automation (checked at every start). Unset by default. |
| `ZIFFR_AUTOMATION_EDITOR_URL` | Where people open the editor, if that is another way: an `http` or `https` address without user name, password or path. |

### Let your assistant build automations

An assistant on your computer (any program that speaks MCP, the open protocol for connecting tools) can build, change and run automations for you. For this Ziffr can switch n8n's own MCP server on, at `<Automation address>/mcp-server/http`.

**Switching it on and off.** `ZIFFR_AUTOMATION_MCP=on` in the settings file, then `docker compose up -d`; `off`, or no line, switches it off. The installer writes `on` into the settings of a new installation with Automation. An upgrade never switches it on: add the line yourself if you want it. The setting decides, not the switch in n8n's editor.

It answers only to a signed-in caller, and not at all from outside when the editor is not public (`ZIFFR_AUTOMATION_PUBLIC=hooks`). The Automation address is `https://automation.<your domain>`, or `http://localhost:5678` on the server itself (from elsewhere, an SSH tunnel: `ssh -L 5678:localhost:5678 you@server`).

1. Sign in to Automation as its owner.
2. **For what MCP cannot do** (import a file, create or delete stored sign-ins), create an n8n API key: **Settings → n8n API → Create an API key**. Give it an end date, for example 30 days.
3. **Put the key only into your assistant's settings on your own computer.** Never paste it into a chat, commit it to a repository or enter it in Ziffr.
4. Under **Settings → Instance-level MCP**, set **Allowed callback URLs** to **Only trusted URLs** (n8n allows every address until you do).
5. Connect the assistant to the MCP address. It signs you in through your browser, or, if it cannot, takes the access token shown on the same page. The n8n API key does not work there. Never approve a sign-in request you did not start yourself.
6. In Automation, allow MCP for each automation the assistant may read and run: the menu of the automation, **Enable MCP access**.

**What you give away.** The n8n API key is full control of that n8n: everything in it can be read, changed and deleted, and automations that use your stored sign-ins to other systems can be run. Over MCP the assistant reads and runs the automations you marked and can list the names of all of them. The marks do not limit what it can do otherwise: it can also build, publish and run new automations that use any stored sign-in you can use, and so send data, or the sign-in itself, elsewhere. Guard the MCP access token, and an assistant you signed in, like the API key.

**Taking it back.** Delete the key under **Settings → n8n API** (it also stops at its end date). Remove the assistant under **Settings → Instance-level MCP**, where you can also replace the access token, which has no end date of its own.

What each way can do, on the n8n version Ziffr ships (3.7.6):

| | MCP | n8n API (`/api/v1`, header `X-N8N-API-KEY`) |
|---|---|---|
| Create an automation | yes, from n8n's workflow code | yes, import its JSON |
| Edit, publish, unpublish | yes | yes |
| Run | yes: test it or execute a published one | no (needs a paid n8n licence); call its webhook instead |
| See past runs | yes | yes |
| Stored sign-ins (credentials) | list them, without secrets | create and delete them; secrets are never returned |
| Delete an automation | archive | yes |

What is set up for you:

- **From Ziffr to Automation.** A Webhook in Ziffr may point at `https://<the Automation name>/webhook/...`; the name is added to `ZIFFR_WEBHOOK_PRIVATE_HOSTS`, beside your own entries, and the call stays inside the stack. That way takes only the production addresses of webhooks and forms (`/webhook/`, `/webhook-waiting/`, `/form/`, `/form-waiting/`), not the editor's test addresses (`/webhook-test/`): use the Production URL. With a tunnel or a proxy of your own, n8n shows that outside address as the Production URL. For a Webhook from Ziffr, replace its host with `automation.internal` (with a domain, the Automation name) and keep the path, as in `https://automation.internal/webhook/your-path`, so the event stays inside the stack.
- **From Automation to Ziffr.** Automation Templates downloaded from this Ziffr carry an address n8n can reach: your domain (with `ZIFFR_HTTPS_PORT` when it is not 443), or, without a domain, `https://ziffr.internal:8443`, a name that exists only inside the stack. Use it too in a flow you build yourself. `http://localhost` does not work from inside n8n. The certificate of these internal names comes from Caddy's own authority, which only Ziffr and Automation trust.
- **Separation.** It runs as its own user on a network of its own with the proxy. It reaches neither the database, Auth, PostgREST nor the PDF service, and gets none of Ziffr's secrets. It does reach the internet, as flows need to.
- Usage data, version checks and templates fetched from n8n's servers are off.

Its data (flows, logins to other systems, accounts) is in the volume `ziffr_automation-data`. The key that encrypts the logins is in `ziffr_keys`, with Ziffr's keys. See [Backups](#backups).

Upgrade it with Ziffr: each release of `compose.yml` names the n8n version it was tried with. n8n changes its database on a newer version and cannot go back, so back up first.

To switch it off, remove `automation` from `COMPOSE_PROFILES`, then run `docker compose --profile automation rm -sf automation automation-gate automation-ca` and `docker compose up -d`. The volume is kept; if you want it gone, run `docker compose rm -f init` (the first step holds it too) and then `docker volume rm ziffr_automation-data`.

## Upgrading

**Update available.** A signed-in person sees this entry in the menu once a newer release is out, and an Installation Admin finds the command there. The server asks `https://github.com/ziffr/ziffr/releases/latest` at most once a day. GitHub sees this server's IP address, as with any request; no Ziffr address, version or data is sent. **Check for updates** in Installation settings, or `ZIFFR_UPDATE_CHECK=false`, switches it off.

**A developer stack** is updated by running its one command again: `curl -fsSLO https://github.com/ziffr/ziffr/releases/latest/download/dev-stack.sh && sh dev-stack.sh`. It backs up into the `backups` folder first (with `update.sh`), keeps your data, and never moves a stack back to an older release.

**`docker compose pull` alone does not update Ziffr.** `compose.yml` names the version it starts, and it changes between releases. Use `update.sh`, in the folder of `compose.yml`:

```sh
sh update.sh --check   # the running and the newest version
sh update.sh           # update to the newest release
sh update.sh X.Y.Z     # or to a release you name
```

The installer puts `update.sh` next to `compose.yml`. An Installation that does not have it gets it with:

```sh
curl -fsSLO https://github.com/ziffr/ziffr/releases/latest/download/update.sh
```

Before you update, read the notes of every release between yours and the new one (up to 0.11.0 in [CHANGELOG.md](../CHANGELOG.md)); yours are under "For self-hosters". Ziffr shows **Update available** in the menu when a newer release is out, unless you switch that off (see **Update available** above). You can also watch the repository's releases on GitHub, or subscribe to `https://github.com/ziffr/ziffr/releases.atom`.

What `update.sh` does:

1. Takes the new release's own `update.sh`, when it differs, and continues with it.
2. Names any service that is not healthy already, then [backs up](#backups) the database, the keys and, with Automation on, its data into `backups/<date and time>/`, readable by you alone. It first checks that there is as much free space as the database takes, reads the whole dump back, and gives the folder its final name only when every check has passed. If a backup fails, it stops and changes nothing. Automation stops for a moment.
3. Downloads the release's `compose.yml`, checks that Docker Compose accepts it with your `compose.override.yml`, and downloads the images.
4. Keeps the old file as `compose.yml.previous`, starts the new version and waits until it is healthy.

An update is kept when the database was migrated and the app runs the new version and is healthy: a sick optional service, such as the tunnel, is named and does not undo it. A long migration is waited for. If Ziffr itself does not start, the old `compose.yml` is put back and the old version started (`compose.yml.previous` is only gone back to when it is from this update: the file `.update-in-progress` marks one that was cut off). The database is not rolled back: migrations only add, so the version before works with it. Each database records its Minimum Version, the oldest release that still works with it, and an older release's `migrate` step leaves a newer database alone when that allows it. A release from before this rule refuses a newer database; `update.sh` then leaves its `migrate` step out of the restored `compose.yml` and says so, and the next successful update brings it back. It does this only when the database's Minimum Version allows the older release; if it does not, or cannot be read, the older release is not started and the message says so. By hand it is the same: set `command: ["true"]` on the `migrate` service before you start such a release again. Never run `supabase migration repair --status reverted` to make an old release accept the database: the next update would run those migrations again and fail.

If you stop it half way (Ctrl-C, a lost SSH connection), `compose.yml` is whole and checked, and it says whether `docker compose up -d --wait` or running `sh update.sh` again finishes the job. Automation is different: n8n changes its own data and cannot go back, so if a release brought a newer n8n and the update failed, restore its data from the backup.

It never changes your settings file or `compose.override.yml`, and never goes to an older version. `ZIFFR_UPDATE_WAIT` is how many seconds it waits for the new version (900). Old backups stay until you delete them.

By hand it is the same steps: back up, download the release's `compose.yml` (`https://github.com/ziffr/ziffr/releases/download/vX.Y.Z/compose.yml`) over yours, then `docker compose pull` and `docker compose up -d`. `migrate` applies the new migrations before the new app starts.

## Checking downloads

A release's `compose.yml` names the Ziffr image by version and digest, and the other images by tag and digest, so a tag pushed again changes nothing that starts.

A release is signed: its `release.json` names the version and the SHA-256 of `compose.yml`, `install.sh`, `dev-stack.sh`, `restore.sh` and `update.sh`, and `release.json.sig` is its signature. Once a release is signed, its `install.sh`, `dev-stack.sh` and `update.sh` check what they download against it and stop when something does not match. They need `ssh-keygen` from OpenSSH 8.2 or newer; on a machine without it, `ZIFFR_SKIP_VERIFY=1` goes on without the check. A compose file from an address you set in `ZIFFR_COMPOSE_URL` is not checked. Releases made before signing began carry no `release.json`, and their scripts check nothing.

The script you start yourself is not checked by itself. To check it by hand, download it with `release.json` and `release.json.sig` of the same release, take `docker/release-signers` from the repository, and run:

```sh
ssh-keygen -Y verify -f release-signers -I ziffr-release -n ziffr-release -s release.json.sig < release.json
sha256sum install.sh   # must be the value release.json names
```

If `update.sh` says the signature is not Ziffr's after the signing key was changed, download the newest `update.sh` by hand and run it.

### Signing releases (maintainers)

GitHub holds no signing key. The release workflow sends `release.json` to a signing program, whose address is the repository variable `ZIFFR_SIGNER_URL`, and identifies itself with the job's OIDC token (audience `ziffr-signer`, environment `release-signing`, which allows only `main`). It checks the signature against `docker/release-signers` before attaching it. While both that file and the variable are missing, releases are not signed and their scripts check nothing; with only one of them, the release stops.

## Backups

`sh update.sh` takes these backups before every update. Everything is in two volumes: `ziffr_db` (the data) and `ziffr_keys` (the keys made on the first start). Back up both. Without the keys a restored database still opens, but everyone signs in again, stored Slack tokens can no longer be read, and data sealed with a Workspace Key is lost. Keep the keys apart from the dump. Both commands run while Ziffr does:

```sh
docker compose exec -T db pg_dump -U postgres -d postgres --format custom > ziffr-$(date +%F).dump
docker compose exec -T db tar czf - -C /keys . > ziffr-keys-$(date +%F).tgz
```

With [Automation](#automation-optional) switched on, back up its volume too, with it stopped for the moment:

```sh
docker compose stop automation
docker compose cp automation:/home/node/.n8n/. - | gzip > ziffr-automation-$(date +%F).tgz
docker compose start automation
```

It opens only with the keys of the same Installation (`ziffr_keys`). To put it back on a new machine, before the first start of `automation`: `docker volume create ziffr_automation-data`, then unpack the archive into it:

```sh
docker run --rm -i --network none -v ziffr_automation-data:/data alpine@sha256:49340b346798875b5592e5d420241f2f9cfba5f47e62ebb1446a1b34734e898f tar xzf - -C /data < ziffr-automation-2026-12-01.tgz
```

### Restoring a backup

Restore into a new install or onto the one you have, from the folder of `compose.yml`.

1. On a new machine, put the keys back and start only the database, with your file names:

```sh
docker volume create ziffr_keys
docker run --rm -i --network none -v ziffr_keys:/keys alpine@sha256:49340b346798875b5592e5d420241f2f9cfba5f47e62ebb1446a1b34734e898f tar xzf - -C /keys < ziffr-keys-2026-12-01.tgz
docker compose up -d --wait db
```

2. Download the script attached to the release you run and run it:

```sh
curl -fsSLO https://github.com/ziffr/ziffr/releases/download/vX.Y.Z/restore.sh
sh restore.sh ziffr-2026-12-01.dump
```

3. A database Ziffr has used is first saved to `ziffr-before-restore-<date and time>.dump` and then emptied (its volume is made anew), so that nothing a newer release added stays behind to stop the next update. The script restores the dump into the empty database, checks that `pg_restore` reported no error, that row level security and its policies are back and that there are as many people and Metrics as the backup holds, and only then starts the app again. It ends with a plain sentence that says it worked, or what is wrong; in that case Ziffr stays stopped and the sentence names the dump of the database as it was.
4. Sign in and open a Metric you know. Or count: `docker compose exec -T db psql -U postgres -d postgres -Atc "select count(*) from public.metrics"`.

If the database already holds Metrics or people, the script stops and changes nothing, because a restore replaces them. Run it again with `--yes` if that is what you want. It also refuses a missing file, and a file that is not a dump or holds no sign-in data or Metrics. It starts the database itself if it is not running. A backup from before anyone signed in restores as well.

**Do not restore as `postgres`.** The script restores as `supabase_admin`, the database's own superuser. As `postgres` it looks as if it worked but silently loses the sign-in data and most tables.

Try a restore once, on a spare machine or folder, before you rely on the backup. The dump can also move to a Supabase project of your own: both use the same migration history.

## Stopping and removing

`docker compose stop` stops Ziffr, and `docker compose up -d` starts it again with everything as it was. `docker compose down -v` removes it **with all its data and keys**.

## Before you invite anyone

- [ ] `ZIFFR_DOMAIN` set, and `https://` works
- [ ] A mail server set, with SPF and DKIM for the sender's domain; a sign-in link and an invitation reach a real inbox
- [ ] Backups of `ziffr_db` and `ziffr_keys`, and one restore tried
- [ ] The demo off (the default on a domain), unless you set `ZIFFR_DEMO=1` to offer it; a demo that visitors may change only as a demo-only Ziffr, with the [checklist](../docs/guides/self-hosting.md#before-you-open-it-a-checklist) done
- [ ] The Workspace's time zone and run hour set under **Workspace → Settings → General**; after the run hour, the Workflows page shows a run "by the clock"

## Building the image yourself

From the repository root: `docker build -f docker/Dockerfile -t ziffr .`, then `ZIFFR_IMAGE=ziffr docker compose -f docker/compose.yml up -d`. `sh docker/smoke-test.sh` checks a running stack from outside, as each release does.

## Related

- [Running Ziffr yourself](../docs/guides/self-hosting.md)
- [Scheduled jobs](../docs/guides/jobs.md)
- [Email](../docs/guides/email.md)
