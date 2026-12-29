# Running Ziffr yourself

Install Ziffr on your own machines, set it up, upgrade it and back it up. Do this if your team wants to keep its numbers on its own servers.

There are two ways. Both end with the same [checklist](#before-you-invite-anyone).

- **[With Docker](#with-docker)** (start here): one file, two commands, everything inside. Settings, upgrades and backups are in [docker/README.md](../../docker/README.md).
- **[With your own Supabase project](#with-your-own-supabase-project)**: if you already run Supabase or want a hosted one, with the app on a Node server of your choice.

## Developer stack or compose install?

It is the same Ziffr from the same containers. The developer stack is the compose install, already set up for building things. To use Ziffr, take the compose install; to build flows, Starter Kits or assistant setups, take the developer stack. The compose install also has a [guided installer](../../docker/README.md#start), `install.sh`, that asks for its settings.

To only look, install nothing: use [the demo](https://demo.ziffr.net) or the trial on [app.ziffr.net](https://app.ziffr.net). To build something that works with Ziffr, the developer stack is one command and needs Docker with Compose 2.24 or newer, `curl` and about 2 GB of free memory:

```sh skip="sets up a developer stack with Docker"
curl -fsSLO https://github.com/ziffr/ziffr/releases/latest/download/dev-stack.sh && sh dev-stack.sh
```

To keep your organisation's numbers, use the compose install, [below](#with-docker). What differs ([A developer stack](../../docker/README.md#a-developer-stack) has the details):

| | Developer stack | Compose install |
| --- | --- | --- |
| For | Building flows, Starter Kits or assistant setups | Using Ziffr |
| Ziffr and its database | The same | The same |
| Demo | Offered on `localhost`; off on a domain unless `ZIFFR_DEMO=1` | Offered on `localhost`; off on a domain unless `ZIFFR_DEMO=1` |
| Built-in test inbox (Mailpit) | Yes | Yes |
| Automation (runs on n8n) | Always on | Optional |
| Ready-made flows | Loaded for you, switched off | You import them |
| AI assistant | The script sets it up after your yes | You [set it up](../../docker/README.md#let-your-assistant-build-automations) |
| ngrok tunnel | Not offered by the script | [Optional](../../docker/README.md#a-tunnel-with-ngrok), without a domain |
| Reached at | `http://localhost:8180`, from this machine only. Or a server of your own with two host names | `http://localhost`, or `https` on your domain |

Neither needs a clone of the repository. To change Ziffr's own code you do: see [CONTRIBUTING.md](../../CONTRIBUTING.md#running-it).

## The license

Ziffr is under the [Business Source License 1.1](../../LICENSE), which makes the code source-available, not open source. In short:

- **You may** run it yourself, change it, and use it in production for your own organisation, also commercially.
- **You may not** offer it to others as a hosted or managed service. A consultant may set it up and support it for a client who uses it for its own business, but may not run or manage it for the client on an ongoing basis ([ADR 0009](../adr/0009-no-managed-service-by-others.md)).
- **Each version becomes AGPL-3.0** three years after its release.
- **The paid features in [`ee/`](../../ee/README.md)** have a license of their own, whose text is still to be written. Until then it grants no right beyond reading that code.
- The SDK, the MCP server and the other packages for programs are MIT, but the license does not cover the Ziffr name or mark.

The license text decides; this is only the short version. Questions about a use that is not clear: ask before you set it up.

## With Docker

You need Docker with Compose 2.24 or newer, and about 1 GB of free memory, about 2 GB with Automation. Measured on a fresh Installation: about 0.35 GB idle and 0.6 GB after use without optional parts, 0.7 GB and 1.05 GB with Automation; the first download is about 620 MB, Automation adds 310 MB. The figures per part and the settings that keep it small: [docker/README.md](../../docker/README.md#how-much-memory-and-disk-it-needs).

1. In an empty folder, download the compose file and start:

```sh skip="installs Ziffr with Docker"
curl -fsSL https://github.com/ziffr/ziffr/releases/latest/download/compose.yml -o compose.yml
docker compose up -d
```

2. Open http://localhost. Enter your address under **Work email** and click **Email me a link**.
3. Without a mail server the link lands in Mailpit, at http://localhost:8025. Click it.
4. Under **Set up your Workspace**, enter a **Workspace name**, such as `Northwind`, and click **Create Workspace**. You are its Owner.
5. To run the Installation from the page too, open `/installation`, enter the **Setup code** (in the folder with `compose.yml`, run `docker compose logs app`) and click **Claim**. See [Installation settings](#installation-settings).

**On a server,** point a domain at it, open ports 80 and 443, and put `ZIFFR_DOMAIN=ziffr.example.com` in a `.env` file next to `compose.yml`. Ziffr is then at `https://ziffr.example.com` with a certificate from Let's Encrypt. Your mail server goes in the same file as `ZIFFR_SMTP_URL` and `ZIFFR_MAIL_FROM`.

**Or let the installer ask** for the folder, the domain, the mail server, the demo and what your organisation is called:

```sh skip="installs Ziffr with Docker"
curl -fsSL https://github.com/ziffr/ziffr/releases/latest/download/install.sh | sh
```

The organisation name (1 to 80 characters, no line breaks or tabs) is the one people see in Ziffr. Press Enter to skip it and it is called "My organisation". With the commands above, set `ZIFFR_ORGANISATION_NAME='Acme GmbH'` in `.env` instead. It is applied only while the organisation still has its first name, so a rename in Ziffr is never overwritten.

The stack makes its own keys on the first start, applies the migrations on every start and calls the [scheduled jobs](jobs.md), so steps 1 to 5 below are done for you.

**Automation (optional).** The stack can run an automation tool of its own beside Ziffr, for flows that send numbers in and receive Ziffr's Webhooks. It runs on n8n. **n8n is not part of Ziffr**: another company makes it, Ziffr only sets it up for your convenience, and Ziffr's license gives you no rights to it. You use it under n8n's [Sustainable Use License](https://docs.n8n.io/sustainable-use-license/), and following it is your responsibility. n8n can change its terms at any time: check the current ones on n8n's site, and that your use complies, before you switch it on and after upgrades. ([What that means](../../docker/README.md#automation-optional).) The installer asks "Also run Automation?"; by hand, add `COMPOSE_PROFILES=automation` to the settings file and, on a domain, point `automation.<your domain>` at the machine. A source system can start a flow by calling its webhook: with a domain the webhook paths are public on their own (also ones you made without a login; `ZIFFR_AUTOMATION_PUBLIC=none` closes them), and without one a hooks-only port serves a tunnel ([Reaching the webhooks](../../docker/README.md#reaching-the-webhooks)). The default tunnel is ngrok, which the stack can run itself ([below](#a-tunnel-to-the-webhooks-ngrok)); Cloudflare Tunnel is the other choice. How to switch it on and off, its owner account, its settings, backup and upgrade: [docker/README.md](../../docker/README.md#automation-optional). With `ZIFFR_AUTOMATION_MCP=on` the stack switches n8n's MCP server on, so an assistant on your computer can build automations for you (the installer writes it for a new installation; an upgrade never switches it on, and `off` or no line keeps it off); how to give it access, what that gives away and how to take it back: [docker/README.md](../../docker/README.md#let-your-assistant-build-automations). Without Docker's stack, run your own automation tool as in [step 7](#7-wire-an-automation-tool-on-the-same-server-optional). The installer takes `ZIFFR_AUTOMATION=1`, `ZIFFR_AUTOMATION_OWNER_EMAIL` and `ZIFFR_AUTOMATION_OWNER_PASSWORD` without a terminal; `ZIFFR_AUTOMATION_DOMAIN` names its host. On a server whose Automation already has its owner account, `ZIFFR_AUTOMATION_OWNER=exists` publishes the editor (it is checked, and nothing starts without the account); `ZIFFR_AUTOMATION_EDITOR_URL` is the address people open the editor at when that is another way, such as `https` over a private network.

### A tunnel to the webhooks (ngrok)

Off unless you switch it on, for a Docker machine without a public address; `ZIFFR_AUTOMATION_PUBLIC=none` refuses it, and so does an Automation without its owner account. It reaches Automation's webhooks and forms only, never its editor, API, MCP or Ziffr. The traffic passes ngrok, which can read it. The free plan allows 1 GB of data out and 20,000 requests a month (checked December 2026). By hand, in this order:

1. Make a free account at ngrok.com.
2. Copy the authtoken from its dashboard.
3. Note your fixed dev domain there.
4. Put `COMPOSE_PROFILES=automation,tunnel`, `NGROK_AUTHTOKEN` and `NGROK_DOMAIN` in the settings file.
5. Run `docker compose up -d --wait`.
6. Read the address with `docker compose logs tunnel | grep url=`.
7. Paste the workflow's webhook address and its secret into the source system.
8. Send a test call.
9. Switch it off when you no longer need it.

Each step with its exact command, all limits, and Cloudflare Tunnel instead: [A tunnel with ngrok](../../docker/README.md#a-tunnel-with-ngrok).

## With your own Supabase project

Use this if you already run Supabase or want a hosted one. Ziffr is a Next.js app on top of a Supabase project (Postgres and its sign-in service), and you run the app on a Node server of your choice. Work through the six steps in order, then the [checklist](#before-you-invite-anyone).

### What you run

| Part | What it is | Needed |
| --- | --- | --- |
| The app | `apps/web`, a Next.js server on Node 22 | yes |
| Supabase | Postgres with Ziffr's migrations, and Supabase Auth for sign-in links and providers | yes, hosted or self-hosted |
| SMTP | Any mail provider, for Prompts, reminders and invitations | strongly advised: without it nothing reaches anyone |
| A scheduler | Calls Ziffr's jobs, some hourly, some every few minutes | yes, or Workflows never run and failed emails are never retried |
| A mailbox for replies | One IMAP mailbox only for Ziffr (or, as the advanced option, a domain whose mail is forwarded to Ziffr) | optional |
| A Slack app | Made from the manifest in the [Slack](slack.md) guide | optional |
| A Microsoft Teams bot | An Azure Bot as the [Microsoft Teams](teams.md) guide says | optional |
| A Telegram bot | Made with @BotFather as the [Telegram](telegram.md) guide says. Ziffr's [logo and chat pictures](../brand/README.md) are there to upload | optional |

Ziffr keeps everything in Postgres. The server makes outgoing connections to Supabase and your SMTP server, and to Slack and Telegram once you set them up.

### 1. The database

1. Create a Supabase project (or run Supabase yourself).
2. From a checkout of the release you run, apply Ziffr's migrations:

   ```sh skip="needs a Supabase project of your own"
   supabase link --project-ref <your project ref>
   supabase db push
   ```

3. The demo is on unless `ZIFFR_DEMO=0`. Its made-up company is also what every person's [Nordwind Workspace](../user-guide) is copied from, so it is filled in either way: by the reset job, or at the first sign-in while it is still empty. With `ZIFFR_DEMO=0` visitors have no way into it. To fill it in right away, run once, in the SQL editor:

   ```sql
   select demo_reset(interval '0 seconds');
   select prototype_seed_history();
   select prototype_seed_pins();
   select prototype_seed_close();
   select prototype_seed_fill_in();
   select prototype_seed_calculation_notes();
   select prototype_seed_metric_words();
   select prototype_seed_goals();
   select prototype_seed_home_pins();
   select prototype_seed_dashboard_intros();
   select prototype_seed_metric_threads();
   select prototype_seed_showcase();
   ```

The demo sits beside your real Workspaces and reaches only its own made-up people ([ADR 0005](../adr/0005-demo-beside-real-accounts.md)). The reset job (`POST /api/jobs/demo-reset`, [Scheduled jobs](jobs.md#the-demos-reset)) seeds it again, at most once a minute. Nothing in the app resets it for a visitor. To let visitors change it, see [Running a public demo that visitors may change](#running-a-public-demo-that-visitors-may-change).

### 2. Sign-in

In the Supabase dashboard, under "Authentication":

1. Set "Site URL" to where Ziffr is reached, the same as `ZIFFR_SITE_URL`, such as `https://ziffr.example.com`.
2. Under "Redirect URLs", add `https://ziffr.example.com/auth/callback`.
3. Turn "Email confirmations" on. Ziffr counts an address as a person's only when a sign-in proved it. Under "Providers, Email", set "Email OTP length" to 10 and "Email OTP expiration" to 3600 seconds.
4. Send sign-in emails through Ziffr (recommended). Under "Hooks", add a "Send Email" hook of type HTTPS with the address `https://ziffr.example.com/api/auth/send-email`, let Supabase make its secret, and set that secret (`v1,whsec_…`) as `ZIFFR_AUTH_HOOK_SECRET` where Ziffr runs. Ziffr then sends sign-in links with its own mail server, also one saved on the [Installation settings](#installation-settings) page. With the hook the email also carries a 6-digit sign-in code, made by Ziffr; without it there is only the link. Without the hook, set your own SMTP server in Supabase: its built-in sender is meant for trying things out and sends only a few emails an hour.
5. Optional: add "Providers" (Google, Microsoft (azure), GitHub or LinkedIn), each with its client id and secret, and list the ones you set up in `ZIFFR_AUTH_PROVIDERS`, comma separated.

Then, under "Project Settings, API", keep "Max Rows" at 1000 or more (1000 is the default). Ziffr reads long lists 1000 rows at a time; with a lower limit, a list ends early.

### 3. The app's settings

Set these where the app runs. `.env.example` lists them all with a comment each. Keep the secrets in your platform's secret store, never in the repository.

**The ones you need:**

| Setting | What it is |
| --- | --- |
| `SUPABASE_URL` | Your project's API URL |
| `SUPABASE_SERVICE_ROLE_KEY` | The service role key. Server only: it never reaches a browser, and the build fails if it would |
| `SUPABASE_ANON_KEY` | The public anon key, for sign-in; Row Level Security lets it read nothing. Read when the app starts, so one build serves any project. Before 0.8, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` did this, and they still work |
| `ZIFFR_SITE_URL` | Where Ziffr is reached, with `https://`; links in emails and sign-in lead here |
| `ZIFFR_SMTP_URL`, `ZIFFR_MAIL_FROM` | Sending email ([email](email.md)); or set them on the [Installation settings](#installation-settings) page |
| `ZIFFR_JOB_SECRET` | The secret your scheduler sends to the jobs, at least 32 characters ([jobs](jobs.md)) |
| `ZIFFR_SECRETS_KEY` | The key that seals saved secrets and Workspace Keys (`openssl rand -base64 32`). Back it up with the database ([Changing keys](#changing-keys)) |

**Sign-in, administrators and the network:**

| Setting | What it is |
| --- | --- |
| `ZIFFR_AUTH_PROVIDERS` | Sign-in providers besides the email link, if any |
| `ZIFFR_INSTALLATION_ADMINS` | Email addresses of the people who run this Installation, separated by commas, optional: they are Installation Admins without the setup code ([Installation settings](#installation-settings)) |
| `ZIFFR_ADMIN_URL` | An address of its own for the Installation settings, such as `https://admin.example.com`, optional ([how](#an-address-of-its-own-for-the-installation-settings)) |
| `ZIFFR_CONSOLE_URL`, `ZIFFR_CONSOLE_SECRET` | Only with a management console of your own on the same server: the address it takes a sign-in back at (`https://`) and a secret it shares with Ziffr (32 characters or more). With both set, an Owner or Admin of a Workspace with a second factor can sign in to the console with their Ziffr account ([how](#signing-in-to-a-console-on-the-same-server)); unset, this is off |
| `ZIFFR_ADMIN_MFA` | `required` makes every Installation Admin set up an authenticator app and give a code before any page of the panel opens; `off` (the default) does not. Always required on Ziffr's hosted service. Docker turns authenticator apps on in the sign-in service either way, with the hook that counts wrong codes there too and takes a first set-up only when Ziffr allowed it after a fresh sign-in; on a hosted Supabase project, switch on the "MFA verification attempt" hook (function `second_factor_verification_hook`) under **Authentication > Hooks**, or both rules hold only on Ziffr's own pages |
| `ZIFFR_DOGFOOD_DASHBOARD_URL` | The Installation Overview links to this Dashboard with your Installation's own numbers: `/dashboards/<id>` or an `https` address. |
| `ZIFFR_PROXY_HOPS` | How many proxies in front of Ziffr add to `X-Forwarded-For` (usually `1`). Lets the sign-in limit count per network address; without it only the per-address limits apply. Action links (answer or approve from a message) then count only per link, so set it so that a client that guesses codes is also stopped by its address. Lets the Webhook inbound gate count failed requests per address and remember real senders: without it, a flood of failed requests past 600 a minute locks out the real sender until it stops. A public demo that visitors may change needs it |
| `ZIFFR_ALLOW_PRIVATE_MAIL_HOST` | `1` lets the Installation settings page save a mail server inside this server's network (`localhost`, `10.x`, a Docker service such as `mail`); off by default, so the page cannot reach into your network |
| `ZIFFR_WEBHOOK_PRIVATE_HOSTS` | Exact host names (comma separated, no ranges or wildcards) that Ziffr may send webhooks to although they are inside this server's network, such as a self-hosted n8n. Every other address inside your network stays refused, and only https is used. List only names your own DNS answers: a listed name may reach any address. It never applies to a trial. Only you set it here; a Workspace Admin cannot |

**Channels and features** (all optional):

| Setting | What it is |
| --- | --- |
| `ZIFFR_INBOUND_DOMAIN`, `ZIFFR_INBOUND_SECRET`, `ZIFFR_INBOUND_AUTHSERV_ID` | Replies by email by the signed forward, the advanced option ([email](email.md#with-a-signed-forward-advanced)). Without `ZIFFR_INBOUND_AUTHSERV_ID`, no provider vouches for senders, so each reply is held until the person confirms it with a one-time link emailed to the address on file (a forged sender never sees the link); the Installation settings page says so while it is empty |
| `ZIFFR_SLACK_CLIENT_ID`, `ZIFFR_SLACK_CLIENT_SECRET`, `ZIFFR_SLACK_SIGNING_SECRET` | Slack ([Slack](slack.md)), with `ZIFFR_SECRETS_KEY`; or set the three on the [Installation settings](#installation-settings) page, which also makes the app from its manifest. `ZIFFR_SECRETS_KEY_PREVIOUS` while changing the key |
| `ZIFFR_TELEGRAM_BOT_TOKEN` | Telegram ([Telegram](telegram.md)), with `ZIFFR_SECRETS_KEY`; Telegram sends answers to `ZIFFR_SITE_URL`, which must be https |
| `ZIFFR_REMOTE_MCP` | The remote MCP Server at `<ZIFFR_SITE_URL>/mcp`, for assistants such as Claude.ai. On by default where `ZIFFR_SITE_URL` is https, off otherwise; `1` turns it on, `0` off. Never in a demo-only Ziffr |
| `ZIFFR_PAGE_VIEW_SCRIPT`, `ZIFFR_PAGE_VIEW_DOMAIN` | A page view script of your own analytics, and the site's domain there. Off unless the script is set: see [Page view script](#page-view-script) |
| `ZIFFR_PDF_RENDER_URL`, `ZIFFR_PDF_SECRET` | The optional service that makes PDF files of Decks on the server: its address and a secret of at least 32 characters shared with it. Docker sets both when `COMPOSE_PROFILES=pdf` is set ([PDF files made on the server](https://github.com/ziffr/ziffr/blob/main/docker/README.md#pdf-files-made-on-the-server-optional)). The service reads the secret from `ZIFFR_PDF_SECRET` or the file in `ZIFFR_PDF_SECRET_FILE`, finds its browser or takes `ZIFFR_PDF_BROWSER`, listens on `ZIFFR_PDF_PORT` (`3100`), and gets its files from the `init` step in `ZIFFR_PDF_DIR` |
| `ZIFFR_MARKETPLACE`, `ZIFFR_MARKETPLACE_URL` | The Marketplace connection for [Starter Kits](packs.md): on unless switched off (`on`, `1`, `true`, `yes` or empty mean on, any other value means off), and nothing is sent before set-up is finished. Ziffr's server, never a browser, asks the Marketplace (Ziffr's own unless the URL says otherwise, https only) for Packs, their files and newer versions, and once a day sends the Count Number (a random number for this server) and the Ziffr version; never a Workspace's or person's data. Also switched at set-up and under **Feature access** on the [Installation settings](#installation-settings) page. With it on, the Starter Kits page shows the Marketplace's Packs and no longer offers those that come with Ziffr, which then take their updates from it. With it off, Packs are those that come with Ziffr or installed from a file |
| `ZIFFR_MARKETPLACE_DEFAULT` | `on` connects to the Marketplace while neither `ZIFFR_MARKETPLACE` nor the Installation settings page says otherwise, so the page can still switch it off. The [developer stack](../../docker/README.md#a-developer-stack) sets it. |
| `ZIFFR_MARKETPLACE_SIGNALS` | Anonymous counts, `on` unless set to `off`: with the Marketplace connection on, the server tells the Marketplace that a Starter Kit was installed, favourited or unfavourited. See [what your server sends to the Marketplace](#what-your-server-sends-to-the-marketplace). |
| `ZIFFR_MARKETPLACE_PUBLIC_KEY` | Marketplace Keys Ziffr trusts besides its own, for a Marketplace you run yourself ([your own key](#a-marketplace-key-of-your-own)); never set on a page |
| `ZIFFR_ALLOW_PRIVATE_MARKETPLACE` | `1` lets the Marketplace address be inside this server's network; off by default |
| `ZIFFR_USER_GUIDE_URL` | Where the app's "User guide" link leads, if your team keeps its guide elsewhere; without it, Ziffr's own guide at `/guide` ([user guide](../user-guide/README.md)) |
| `ZIFFR_USER_GUIDE_DIR` | A folder of guide chapters other than `docs/user-guide`, such as a translated copy |

**Demo, and the switches mostly meant for hosted Ziffr.** Unless a row says otherwise, each is off unless set, and can also be chosen on the Installation settings page.

| Setting | What it is |
| --- | --- |
| `ZIFFR_DEMO` | `0` offers no demo, `1` offers it |
| `ZIFFR_DEMO_ONLY` | `1` makes this Ziffr a public demo and nothing else: nobody signs in or makes an account, and the sign-in page offers only the demo. Server setting only |
| `ZIFFR_DEMO_ADDRESS_KEY` | Only where visitors may change the demo (`ZIFFR_DEMO_CHANGES`, in effect only with `ZIFFR_DEMO_ONLY=1`): a secret of at least 32 characters under which changes are counted per network address. See [the public demo](#running-a-public-demo-that-visitors-may-change) |
| `ZIFFR_SHOWCASE_ONLY` | `1` makes this Ziffr hold Showcases and nothing else (spec 0101, ADR 0021): no sign-up, no trial, no Workspace the Showcase Runner did not make, no mail (every message stays in the Outbox), no Marketplace connection and no call to any outside address, not even a name lookup. Use it on a Showcase Installation of its own, never beside real Workspaces. The sign-in service must send no mail either: `docker/init.mjs` turns sign-up in Auth off (`GOTRUE_DISABLE_SIGNUP`) and stops with an error if `ZIFFR_SMTP_URL`, any `SUPABASE_AUTH_EXTERNAL_*` provider or the Usage Feed keys (`ZIFFR_USAGE_KEY`, `ZIFFR_USAGE_FEED_KEY`) are set. Server setting only |
| `ZIFFR_FEEDBACK_PROMPT` | `true` asks signed-in people now and then whether they like Ziffr (with a link to the repository on GitHub); on for hosted Ziffr |
| `ZIFFR_FEEDBACK_PER_DAY` | Central version (ziffr.net) only: the most feedback the whole Installation takes in 24 hours, 20 to 100,000 (`200` unless set) |
| `ZIFFR_ANALYZE_LAYOUT` | `new` shows the new layout of the Analyze screen |
| `ZIFFR_ORGANISATION_ADMIN` | `true` switches on the Organisation Admin screens. A License cannot switch it on |
| `ZIFFR_BILLING_AT_ORGANISATION` | `true` lets the Organisation's Billing Owner pay for the Plan and tell the other Organisation Admins about problems |
| `ZIFFR_TIPS` | `true` offers Tips by email to people who say yes |
| `ZIFFR_WELCOME_MAIL` | `true` sends one welcome email to each new person, and reminder emails to finish setting up after 2 and 7 days; it links Ziffr's own guide and YouTube channel |
| `ZIFFR_TRIAL_SUMMARY` | Hosted only: `true` emails the Installation Admins a daily summary of new trials |

#### Signing in to a console on the same server

The console sends the browser to `/console-signin?state=...&code_challenge=...` (PKCE S256). Ziffr sends it back to `ZIFFR_CONSOLE_URL` with `code` and the same `state`. The console then posts `code` and `code_verifier` as a form to `/console-signin/token`, with `Authorization: Bearer <ZIFFR_CONSOLE_SECRET>`, and gets the person's address. A code works once, for one minute. Ziffr never takes the address to return to from the browser. Ziffr vouches for any Owner or Admin of any Workspace on this server who gave a second-factor code in the last 8 hours, so the console must admit only addresses on its own list. Keep a sign-in of the console's own for when Ziffr is down.

**The Server section.** A console can also show its pages inside Ziffr. Set `ZIFFR_CONSOLE_SOCKET` in the app's environment to the Unix socket the console answers on, mounted into the app's containers; with `ZIFFR_CONSOLE_URL` and `ZIFFR_CONSOLE_SECRET` set too, Owners and Admins get a **Server** item in their menu. Ziffr posts JSON to `/portal/api` on the socket, with a bearer key derived from the secret. Forms that carry a secret are posted by the browser to an address on your site: add the route for it in a file under `/etc/caddy/site.d/` in the proxy container, which Ziffr's site block imports. Without these settings nothing changes and nothing is shown. A managed server sets all of this itself.

#### What your server sends to the Marketplace

The connection is on unless you switch it off: with `ZIFFR_MARKETPLACE=off` (set it before the first start or an upgrade), with the switch at set-up, or on the Installation settings page. Any value other than `on`, `1`, `true`, `yes` or empty also counts as off. While it is off, and before set-up is finished, nothing is sent. With it on, only your server connects, never a person's browser, and it sends:

| When | What goes out |
| --- | --- |
| Someone opens or searches the Starter Kits | The words, filters and tag chosen, and your Ziffr version |
| A Starter Kit's page, preview or set-up | The kit's publisher and name, and the version; for comments, the page number |
| Once a day, after set-up is finished | The Count Number (a random number for this server, not linked to a License) and your Ziffr version, to count Installations. Not from a demo or a test run |
| Once a day | The installed Marketplace Starter Kits (for the whole server, not by Workspace) and your Ziffr version, to learn of newer versions |
| A Starter Kit is installed, favourited or unfavourited | The kit's publisher and name and which of the three (`ZIFFR_MARKETPLACE_SIGNALS=off` stops this) |

No request carries a person, a Workspace or its data, and only the daily message carries an identity of the server: the Count Number, derived from the Installation ID in a way that cannot be traced back to it. The request with the counts names the program only as `Ziffr`, without a version, and nothing is sent from the demo or a Practice Workspace. As with any connection, the Marketplace sees your server's network address; for the counts it keeps only a scrambled value of it for the current day. Rating, commenting and reporting happen on the Marketplace's own site, under your own account there.

### 4. Build and run

1. With pnpm and Node 22, from the repository root:

   ```sh skip="builds and starts the app; CI already does this before the examples run"
   pnpm install --frozen-lockfile
   pnpm --filter @ziffr/web build
   pnpm --filter @ziffr/web start        # listens on port 3000; set PORT to change it
   ```

2. Serve it over HTTPS only. Any host that runs a Node server works: a virtual machine behind a reverse proxy, a container platform, or a Node hosting service pointed at `apps/web`.
3. If your proxy changes the host name, add that name to `serverActions.allowedOrigins` in `apps/web/next.config.ts`, or Next.js refuses the app's forms as coming from another site.

### 5. The scheduler

Call the jobs with `Authorization: Bearer $ZIFFR_JOB_SECRET`. [Scheduled jobs](jobs.md) lists every one, with cron lines. You cannot do without these two:

| Job | How often | Without it |
| --- | --- | --- |
| `POST /api/jobs/workflows` | every hour | Workflows never ask anyone |
| `POST /api/jobs/deliveries` | every few minutes | the emails of the daily run and of reminders sent in bulk are never sent, and a failed email is never tried again |

If you use Scheduled Exports, also call `POST /api/jobs/exports` every five minutes. It writes the files that are due, pushes them to a team's storage, tries again after an outage and deletes files past their time (`ZIFFR_EXPORT_KEEP_HOURS`, default 48; one run holds at most `ZIFFR_EXPORT_MAX_MB`, default 50).

### 6. The first workspace

1. Open Ziffr, sign in with an email link and create a Workspace, such as `Northwind`. You are its Owner.
2. To run the Installation from the page too, open `/installation` and enter the setup code from the log ([Installation settings](#installation-settings)).
3. Under **Workspace → Settings → General**, set the Workspace's time zone and the hour its Workflows run.
4. Invite the others under **Workspace → Members and Groups**.

A new Workspace starts with First Steps ([Getting started](../user-guide/02-getting-started.md#first-steps)), which needs nothing from outside your server. Ziffr's own thirteen Starter Kits come with the image (and with a build from source), so First Steps and **Workspace → Starter Kits** install them with no download and no Marketplace. To let people make their own Packs ([Starter Kits](packs.md)), set `ZIFFR_PACK_DRAFTS=1`. Without a mail server, the first value is typed in; add a mail server, Slack app or Telegram bot on the [Installation settings](#installation-settings) page.

### 7. Wire an automation tool on the same server (optional)

With Docker, whoever holds the server can connect an automation tool (such as n8n) to Ziffr without a step in the app:

```sh skip="needs a running Docker Installation"
docker compose exec app node docker/automation-setup.mjs --admin you@example.com --name n8n --check
```

It makes what is missing: the Workspace (the oldest one that address is Owner or Admin of, else a new one), a Feed of that name and its Feed Key. `--admin` is the address of a Workspace Owner or Admin (an address nobody has yet gets a new Workspace of its own); a blocked person is refused. It prints one line of JSON; the key is shown only in the run that made it:

```json
{"workspace":{"id":"…","name":"My Workspace","created":true},"feed":{"id":"feed-…","name":"n8n","created":true},"feedKey":"zk_…","expiresOn":"2027-12-24","check":{"ok":true}}
```

A second run answers `"feedKeyExists":true` and no key. The key lasts 365 days (`expiresOn`). To renew it, run the command with `--rotate` before or after that day and put the new key into your tool; the old one stops. `--rotate` refuses when there is no such key, so a mistyped `--name` makes nothing. If the key was revoked or has expired, a run without `--rotate` refuses too. `--check` sends one value to a hidden test Metric and removes the Metric and the value again (the Audit Log keeps that they existed, and a sealed entry of what arrived stays in the intake log; a test Metric left by an interrupted run is removed by the next `--check`; a Webhook of yours that hears `value.recorded` is told of it). To check a key made earlier, give it in the environment: `docker compose exec -e ZIFFR_FEED_KEY app node docker/automation-setup.mjs --admin you@example.com --check`. Add the Metrics your tool sends to under **Who submits**.

To also make a Webhook for the [Automation Templates](../automations/README.md) that hear from Ziffr, add `--webhook-url https://…`, or give the address in the environment so that it is not an argument (`docker compose exec -e ZIFFR_WEBHOOK_URL app node docker/automation-setup.mjs …`) (`--events` narrows the events; the default is `action.created,action.updated,action.done,alert.fired,export.ready,export.failed`). The line then has `"webhook":{"id":"…","secret":"whsec_…"}`, again only when made; `--rotate` gives a new secret. A run that names another address than the stored one is refused: delete that Webhook in the app, or use another `--name`. Events chosen before stay unless `--events` is given. The address must start with `https://`, and one on your own network must be named in `ZIFFR_WEBHOOK_PRIVATE_HOSTS` ([Webhooks](webhooks.md)).

`--workspace <id>` picks another Workspace, `--workspace-name` names a new one. Sign in with the same address to see what was made. There is no web address for this command: it is not reachable from the network.

### 8. Set up Ziffr operations (optional)

With Docker, whoever holds the server can do what the button [Set up Ziffr operations](usage.md#with-one-button) does, without a click:

```sh skip="needs a running Docker Installation"
docker compose exec app node docker/usage-setup.mjs --admin you@example.com --check
```

`--admin` is an Installation Admin. On a fresh server, name that address in `ZIFFR_INSTALLATION_ADMINS` in your settings file before you start Ziffr. If nobody has signed in with it yet, the command makes the account, without a password, so set up email for them to sign in with an email link. It makes no account where Auth has a sign-in provider other than Google switched on (`SUPABASE_AUTH_EXTERNAL_*`), or does not say which it has: then sign in once with that address by email link and run the command again. An address that is not an Installation Admin is refused, and so is a blocked person.

It makes what is missing: a Workspace named **Your Ziffr** owned by that address (`--workspace-name` picks another name), which does not count towards the Workspace limit, the operations Metrics and their dashboard. It counts yesterday's totals and fills them in at once. It prints one line of JSON and can be run again:

```json
{"account":{"created":true},"workspace":{"id":"…","name":"Your Ziffr","created":true},"usage":{"dashboardId":1,"created":true,"lastFilledOn":"2026-12-24"},"check":{"ok":true}}
```

The nightly fill is the `usage-rollup` job at 04:40 UTC. With Docker Compose the `clock` container calls it, so keep that container running; nothing else is needed. `--check` calls the job now and confirms it filled the set-up; it does not test the clock container (`docker compose ps clock`). Keep the admin named, or a filled Installation Admin on the page: without one the filling stops.

Where `ZIFFR_ADMIN_MFA=required`, the command refuses, because it cannot give a second-factor code. Sign in and press the button.

## Installation settings

Here you set up what your Installation talks to, and its limits, on a page instead of in the settings file. Only its **Installation Admins** can open `/installation`. The [user guide](../user-guide/29-installation-settings.md) shows the page.

### Become the first Installation Admin

While there is none, Ziffr writes a one-time setup code to its log at every start, and when someone opens `/installation`.

1. Read the code. With Docker, in the folder with `compose.yml`: `docker compose logs app | grep "setup code"`.
2. Sign in and open `/installation`.
3. Enter it under **Setup code** and click **Claim**. It works once. The page then opens on **Overview**.

Anyone who can read the log can claim the Installation, so claim it before you hand out the address. Or name the admins in `ZIFFR_INSTALLATION_ADMINS` and skip the code. With several app servers on one database, each start makes a new code and the older ones stop working: take the code from the log of the server that started last.

### Find a setting

| In the menu | What is there |
| --- | --- |
| **Connections** | Mail server and sender, replies by email, Telegram, Slack, Microsoft Teams |
| **Feature access** | Marketplace, check against bots, demo, Tips, feedback |
| **Messaging limits** | How much may be sent, and how long logs are kept |
| **Trials and limits** | Workspace Limits and allowances (trials on hosted Ziffr) |
| **Announcements** | Notices above every screen |
| **Encryption and keys** | Workspace encryption |
| **Health** | What works and what does not |

The menu also has pages for users, Workspaces, deletions, usage, license, administrators, second factor and the Nordwind Workspace, and the **Audit** log.

### Which value counts

The environment first, then the page, then the default (Docker's Mailpit). A setting in the environment shows on the page as "set on the server" and cannot be changed there, so an Installation set up with a file works as before. A saved value takes effect within seconds, without a restart. `ZIFFR_DEMO_ONLY` stays a server setting, since it also stops Supabase Auth from making accounts. With Docker, `ZIFFR_DEMO` in the settings file wins; on a domain the demo is off on the server unless the settings file sets `ZIFFR_DEMO=1`, so the page shows it as set on the server, while on a laptop the page may switch it off.

### Set up email and replies

1. Open **Connections**. Enter the mail server and the **Sender**, save, and click **Send a test email**.
2. For replies by email, choose **A mailbox** or **Forwarding by a mail provider**, then use **Receive a test email** to check the way back.

- **Secrets.** The mail server's address holds its password, so it is sealed with `ZIFFR_SECRETS_KEY` before it is stored, and never shown again. Docker makes that key on the first start; elsewhere set it before saving secrets on the page. Back it up with the database: without it, sealed settings no longer open and must be saved again. The public addresses of Theme logos are keyed with it too: changing it changes every one, so a logo linked elsewhere (a Slack message, a View Link page already open) stops loading until the message or page is made again. Emails embed the logo and keep it.
- **The mail server's address** is read for its host, port, user and password only, also from the environment: options in a query (`?…`) are ignored, and the page refuses them. A host inside your own network, written so or resolving there, is refused on the page unless `ZIFFR_ALLOW_PRIVATE_MAIL_HOST=1`; Ziffr connects to the address it checked.
- **Sign-in links** use these mail settings too: Supabase Auth hands each one to Ziffr (its Send Email Hook), which Docker sets up by itself. With your own Supabase project, add the hook as above; without it, Auth keeps its own mail settings for sign-in links.
- **A mailbox** is the simple way: one mailbox only for Ziffr (address, IMAP host, port, user, password; an app password for Gmail and Microsoft 365), read every minute, at most 50 messages a run. It must accept plus addresses (`ziffr+anything@company.com`). Ziffr deletes each reply once it is saved, so give the mailbox to nobody else and limit who can open it; Gmail keeps deleted mail in Trash for its own period. A held reply stays flagged for 14 days. Nothing is deleted while the mailbox cannot be reached. The password is sealed and never shown again. **Health** shows the mailbox, and after three failed minutes in a row the Installation Admins get one email. Replies from the mailbox are held unless **Provider that vouches for senders** is set, until the sender check from the test's server name is built (ticket #1781); [email](email.md#with-a-mailbox) says what is deleted and when.
- **Forwarding by a mail provider** (advanced) sets up the domain for replies, a signing secret the page makes for your provider's forwarder (shown once), the provider that vouches for senders, the MX record the domain needs and what it has now, and a test that emails you and waits for your reply to come back.
- **What is recorded.** Claiming, adding and removing Installation Admins, and every change of a setting, by name and never by value, with who did it.

### An address of its own for the Installation settings

The Installation settings answer wherever Ziffr does, to Installation Admins only. To restrict who can reach them, give them an **Admin Address** of their own.

1. Make a DNS record for the name, and a certificate. A name that only a private network reaches cannot prove itself to Let's Encrypt over HTTP: use the DNS challenge.
2. Have your proxy send the name on to Ziffr with the `Host` header unchanged, and let only the people you choose reach it, for example an access list for your VPN's addresses. If the proxy passes `X-Forwarded-Host`, it must name the same host as `Host`. With Docker's own Caddy and `ZIFFR_DOMAIN` set, name both addresses for the `proxy` service in a `compose.override.yml` (`ZIFFR_SITE_ADDRESS: "ziffr.example.com, admin.example.com"`); behind your own proxy, with `ZIFFR_DOMAIN` empty, Caddy answers any name.
3. Make sure that only this proxy reaches Ziffr's port: whoever reaches the port directly can send any `Host` header, and then only the sign-in and the Installation Admin check stand.
4. Allow `<ZIFFR_ADMIN_URL>/auth/callback` in the sign-in service. Docker adds it by itself; with your own Supabase project, add it to the redirect URLs.
5. With the check against bots, add the name to the Turnstile widget unless its domain covers it.
6. Set the address and restart:

   ```sh skip="a setting for your settings file"
   ZIFFR_ADMIN_URL=https://admin.example.com
   ```

With it set:

- the pages and their actions answer only a request whose `Host` header names that host; on `ZIFFR_SITE_URL` they are "not found";
- unusual host spellings of either name, such as one with a closing dot, are refused;
- the Admin Address serves signing in and those pages, and nothing else of Ziffr;
- sign-in links asked for there lead back there. You sign in there separately, as the session belongs to the address; signing in returns you to the Admin Address (after an upgrade, restart the stack so the sign-in service learns it).

A value that is not an address (a path, no `https://`) or that names the same host as `ZIFFR_SITE_URL` closes the pages everywhere and leaves the rest of Ziffr as it is. Unset it to go back. It is read from the server only, never from the page. The restriction is on the Admin Address only: everything else stays as reachable as before, and every page and operation still checks that the person is an Installation Admin.

### A Marketplace key of your own

Ziffr takes a Starter Kit from a Marketplace only with a signed statement about that file by a key it trusts ([Marketplace contract](../reference/marketplace.md)). Ziffr ships the public keys of its own Marketplace. For a Marketplace you run yourself, whose keys are trusted besides them:

1. Name its public keys, each the base64 of the raw 32-byte Ed25519 key, separated by commas, and restart Ziffr:

   ```text
   ZIFFR_MARKETPLACE_PUBLIC_KEY=signing:<base64 of the signing key>,reserve:<base64 of the reserve key>
   ```

2. Keep the reserve private key offline: it belongs on no machine the Marketplace runs on, and not beside the signing key. Whoever holds it can take your signing key out of use and sign in its place.

| Key | What it does |
| --- | --- |
| `signing:` | Signs the statements. A key with no part named is a signing key |
| `reserve:` | Optional, unused until the signing key is lost or misused. Then it signs a revocation, which your Marketplace sends with its answers, and signs the statements from there on. Ziffr keeps the revocation and refuses the old key, whatever later answers say |

Name two different keys: a key listed as both cannot be taken out of use, and Ziffr says so in its log at start. Ziffr never needs a private key.

If the signing key is lost or misused:

1. Take the reserve private key from where you keep it, and sign a revocation of the signing key with it.
2. Give the reserve key to your signer, sign every published version again and send the revocation with your answers.
3. Make a new reserve key pair, and keep its private key offline.
4. Change the setting: the former reserve key as `signing:`, the new one as `reserve:`, and the revoked key gone. Restart Ziffr. Until then, no key can take the former reserve key out of use.

A Marketplace that signed the file itself, as Ziffr took it up to this release, has to sign statements now.

## Seeing how your Installation is used

Installation Admins read daily totals across all Workspaces (counts only, never a name) under **Usage** on the Installation settings page. To bring them into a Workspace of your own as Metrics, use the Usage Feed, which is off until you set its two keys. The [Usage guide](usage.md) covers setup, settings and what happens when the Installation is down.

## Limits per Workspace

Self-hosted Ziffr has no limits unless you set one (spec 0029). A **Workspace Limit** is the most Metrics a Workspace may hold (Archived Metrics and the demo do not count). Nothing about it is a price: Ziffr itself knows only numbers and a name.

1. Open **Trials and limits** on the Installation settings page.
2. Under **Workspace Limits**, set **Default limit** and **Name of the default** (such as 10 and "Standard"), or set `ZIFFR_DEFAULT_METRICS_LIMIT` and `ZIFFR_DEFAULT_LIMIT_LABEL`. The page then says how many Metrics a Workspace without a limit of its own may hold.
3. To give one Workspace its own limit, click **Change** next to it under **Workspaces**.

| Rule | Detail |
| --- | --- |
| Over the limit | A Workspace keeps working and every value keeps arriving. The first Metric over the limit starts 14 days in which it may hold 10 % more (at least one). After that, no new Metric can be made until it holds fewer than the limit. The database enforces it for the API, the MCP Server, Feeds, Packs and forms alike |
| Per person | `ZIFFR_DEFAULT_LIMIT_PER_PERSON` (default 3 where you set a default limit) caps how many Workspaces on the default limit one person may own |
| Without the extra room | Set `ZIFFR_LIMIT_GRACE_DAYS` to 0 |
| Unused Workspaces | [Below](#deleting-unused-workspaces) |
| Trials | Only on hosted Ziffr ([below](#trials-are-hosted-ziffrs)) |

**Hosted Ziffr only:** `ZIFFR_CLOUD_KEY` and `ZIFFR_CLOUD_URL` let a billing service set limits through a signed API and hand Owners over to it. Leave both unset and neither exists: the endpoints answer 404 and no screen mentions a Plan or a price. The API is in the [reference](../reference/cloud-api.md); set `ZIFFR_SITE_URL` too, since the Owners' handover names it.

**Hosted only, Organisations without a paid plan:** `ZIFFR_DEFAULT_WORKSPACE_ALLOWANCE`, `ZIFFR_DEFAULT_PEOPLE_ALLOWANCE` and `ZIFFR_DEFAULT_GUEST_ALLOWANCE` (the Installation must also be set as hosted) cap the Workspaces, people and Guests of an Organisation that nobody granted anything. A grant or a paid plan overrides them and the default Workspace Limit; when the plan ends they apply again. Nobody and nothing is removed, only another one waits. With `ZIFFR_TRIAL_THEN` set to `keep`, an ended trial stays as a Workspace under these limits (the earliest made first, as far as the Workspace Allowance goes). An Organisation without a paid plan then starts no more Workspaces, trials included, than that allowance. An ended trial there is no room for is cut off (keys, Slack, Telegram and the like) and never deleted. Trials already closed for deletion when you switch to `keep` are still deleted.

### Every Installation Setting

Generated from the Installation Settings catalogue (`packages/core/src/installation-catalogue.ts`), the same list the page shows; `pnpm test` fails when it is out of date.

<!-- generated:installation-settings -->
**Mail**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_SMTP_URL` | Mail server | secret | The SMTP server, with its user and password: smtps:// for port 465, smtp:// for 587 or 25. |
| `ZIFFR_MAIL_FROM` | Sender | `Ziffr <ziffr@example.com>` | The address emails come from, with a name if you like. Your mail server must be allowed to send as it. |
| `ZIFFR_DECK_MAIL_FROM` | Sender of mailed decks | `Ziffr <decks@send.example.com>` | An address only for decks mailed to people outside, best on a subdomain of its own. Your mail server must be allowed to send as it. Empty: hosted Ziffr mails no deck; a self-hosted one uses the usual sender. |
| `ZIFFR_DECK_MAIL_SES_CONFIGURATION_SET` | Amazon SES configuration set for mailed decks | `ziffr-deck-mail` | Only with Amazon SES: the configuration set mailed decks are sent under. Empty: none. |
| `ZIFFR_SES_SNS_TOPIC_ARN` | Amazon SNS topic for bounces and reports | `arn:aws:sns:eu-central-1:123456789012:ziffr-mail-feedback` | Only with Amazon SES: the topic SES tells about mail that bounced or was reported as spam. Ziffr then stops mailing those addresses. Empty: Ziffr learns nothing about them. |

**Replies by email**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_INBOUND_DOMAIN` | Domain for replies | `in.ziffr.example.com` | The domain replies go to; its MX record points at your inbound mail provider. |
| `ZIFFR_INBOUND_SECRET` | Signing secret | secret | Signs what the provider forwards to Ziffr; 32 characters or more. |
| `ZIFFR_INBOUND_AUTHSERV_ID` | Provider that vouches for senders | `mx.example.com` | The name your provider writes in Authentication-Results; with it, forwarded replies from vouched-for senders are taken at once; any other reply waits for the person to confirm it by a link. Replies by mailbox use the confirmed mail server name instead. |

**Mailbox for replies**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_MAILBOX_AUTHSERV_ID` | Mail server that vouches for senders |  | The name the mailbox's mail server wrote in the test message, confirmed with a button. Cleared when the mailbox host or address changes. |
| `ZIFFR_MAILBOX_AUTHSERV_FOR` | Mailbox the confirmed name belongs to |  | A fingerprint of the host and address the confirmed name was found on. Not shown. |
| `ZIFFR_MAILBOX_ADDRESS` | Mailbox address | `ziffr@company.com` | The address of the mailbox, one plain address. It must accept addresses with a plus, such as ziffr+anything@company.com. |
| `ZIFFR_MAILBOX_HOST` | IMAP host | `imap.company.com` | The host name of the IMAP server, nothing else: no port, user or ?options. Never inside this server's own network unless the server allows it. |
| `ZIFFR_MAILBOX_PORT` | IMAP port | `993` | Empty: 993. Ziffr always uses TLS (IMAP over TLS); there is no plain-text option. |
| `ZIFFR_MAILBOX_USER` | User | `ziffr@company.com` | What the mailbox's server asks you to sign in with; often the address. |
| `ZIFFR_MAILBOX_PASSWORD` | Password | secret | The mailbox's password: an app password where the provider requires one. Sealed on saving and never shown again. |

**Telegram**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_TELEGRAM_BOT_TOKEN` | Bot token | secret | Make a bot with @BotFather in Telegram (/newbot) and paste the token it gives you. Ziffr checks it with Telegram and tells Telegram where to send answers. |

**Slack**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_SLACK_CLIENT_ID` | Client ID | `1234567890.1234567890` | On the app's Basic Information page in Slack, under App Credentials. |
| `ZIFFR_SLACK_CLIENT_SECRET` | Client Secret | secret | Under App Credentials too: choose Show and copy it. |
| `ZIFFR_SLACK_SIGNING_SECRET` | Signing Secret | secret | Under App Credentials too. Slack signs every request it sends Ziffr with it. |

<!-- vale Ziffr.Terms = NO -->

**Microsoft Teams**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_TEAMS_APP_ID` | App ID | `00000000-0000-0000-0000-000000000000` | The Application (client) ID of the app registration behind your Azure Bot. |
| `ZIFFR_TEAMS_APP_SECRET` | Client secret | secret | A client secret of that app registration: its value, not its Secret ID. It expires on the date you chose for it. |
| `ZIFFR_TEAMS_TENANT_ID` | Tenant ID | `00000000-0000-0000-0000-000000000000` | The Directory (tenant) ID of the organisation the app registration belongs to. |

<!-- vale Ziffr.Terms = YES -->

**Workspace Limits**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_DEFAULT_METRICS_LIMIT` | Default limit | `No limit` | The most Metrics a Workspace may hold unless it has a limit of its own. Empty: no limit. Over it, a Workspace keeps everything and keeps collecting values; only new Metrics wait, after 14 days with room for 10 % more. |
| `ZIFFR_DEFAULT_LIMIT_LABEL` | Name of the default | `Standard` | What Owners and Admins see the default called, such as Standard. At most 30 characters. |
| `ZIFFR_DEFAULT_WORKSPACE_ALLOWANCE` | Workspaces without a plan | `No limit` | Hosted Installations only. The most Workspaces an Organisation without a paid plan may hold; trials are not counted. A grant from Ziffr Cloud wins. Empty: no limit. Nothing is removed; only another one waits. |
| `ZIFFR_DEFAULT_PEOPLE_ALLOWANCE` | People without a plan | `No limit` | Hosted Installations only. The most Owners, Admins and Members an Organisation without a paid plan may hold; Guests and people in trials are not counted. A grant from Ziffr Cloud wins. Empty: no limit. Nobody is removed; only another person waits. |
| `ZIFFR_DEFAULT_GUEST_ALLOWANCE` | Guests without a plan | `No limit` | Hosted Installations only. The most Guests an Organisation without a paid plan may hold; people in trials and Contacts are not counted. A grant from Ziffr Cloud wins. Empty: no limit. Nobody is removed; only another Guest waits. |
| `ZIFFR_DELETE_UNUSED_AFTER_DAYS` | Delete unused Workspaces after | `Never` | Days without a sign-in and without values after which a Workspace on the default limit is warned; 14 days after the warning, still unused, it is deleted with its key. 30 to 3650; empty: never. Never a trial, the demo, a Workspace with a limit of its own or one of a paying Organisation. |
| `ZIFFR_LIMIT_GRACE_DAYS` | Days over the limit | `14` | 0 to 90. How long a Workspace may stay over its limit, within 10 % more, before new Metrics wait. 0: the limit holds at once. |
| `ZIFFR_LIMIT_GRACE_EVERY_DAYS` | Days between two such periods | `90` | 0 to 730. After a Workspace's days over the limit started, this many days must pass before it gets others. 0: a Workspace gets them again whenever it comes back under its limit. |
| `ZIFFR_UNUSED_WAIT_DAYS` | Days from warning to deletion | `14` | 7 to 90. How long after its warning an unused Workspace is deleted. The days promised in a warning that went out stay as they were told. |

**Sending limits**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_LIMIT_EMAILS_PER_WORKSPACE_PER_DAY` | Emails per Workspace per day | `500` | The emails one Workspace may send in 24 hours; the rest wait in the queue. A small mail provider may allow a few hundred in all. 50 to 100,000; empty: 500. |
| `ZIFFR_LIMIT_CHAT_MESSAGES_PER_WORKSPACE_PER_DAY` | Telegram, Slack and Teams messages per Workspace per day | `500` | A Workspace may send this many messages by each of the three in 24 hours. The providers' own limits stay below it. 50 to 50,000; empty: 500. |
| `ZIFFR_LIMIT_EMAILS_PER_PERSON_PER_DAY` | Emails per person per day | `300` | The emails one person may cause in 24 hours as the sender of requests, questions and notices, over all their Workspaces. 20 to 5,000; empty: 300. |
| `ZIFFR_LIMIT_SEND_ATTEMPTS` | Tries per message | `5` | How often a queued email or chat message is tried before it counts as failed. A flaky mail server may need more. 1 to 10; empty: 5. |
| `ZIFFR_LIMIT_ALERTS_PER_WORKSPACE` | Alerts per Workspace | `500` | The most Alerts one Workspace may hold in all. Those it holds above a lowered number stay. 50 to 10,000; empty: 500. |
| `ZIFFR_LIMIT_ALERT_MESSAGES_PER_WORKSPACE_PER_DAY` | Alert messages per Workspace per day | `2000` | The messages Alerts may send for one Workspace in a day, over all channels. After it Alerts still fire into the list; only the messages wait for tomorrow. 100 to 100,000; empty: 2,000. |
| `ZIFFR_LIMIT_INVITATION_EMAILS_PER_WORKSPACE_PER_DAY` | Invitation emails per Workspace per day | `50` | The invitation emails one Workspace may send in 24 hours. Each person may still send at most 50 a day. 10 to 2,000; empty: 50. |
| `ZIFFR_LIMIT_VALUES_PER_KEY_PER_DAY` | Values per API key per day | `1000` | The values one API key may submit in 24 hours. A program that sends every minute for 20 Metrics sends 28,800 a day. 100 to 1,000,000; empty: 1,000. |
| `ZIFFR_LIMIT_VALUES_PER_FEED_PER_DAY` | Values per Feed per day | `10000` | The values one Feed may record in 24 hours over all its keys. A person pasting values is held to the same number. 1,000 to 10,000,000; empty: 10,000. |
| `ZIFFR_LIMIT_CALLS_PER_KEY_PER_MINUTE` | Calls per API key per minute | `60` | The calls one API key may make in any 60 seconds. 30 to 6,000; empty: 60. |
| `ZIFFR_LIMIT_WEBHOOKS_PER_WORKSPACE` | Webhooks per Workspace | `5` | The Webhooks one Workspace may hold. A Workspace that holds more than a lowered number keeps them; only new ones wait. 1 to 50; empty: 5. |
| `ZIFFR_LIMIT_WEBHOOK_SENDS_PER_WORKSPACE_PER_DAY` | Webhook sends per Workspace per day | `10000` | The sends a Workspace's Webhooks make in a day; past it they wait for tomorrow. 100 to 1,000,000; empty: 10,000. |
| `ZIFFR_LIMIT_SIGN_IN_LINKS_PER_NETWORK_PER_HOUR` | Sign-in links per network address per hour | `20` | The sign-in links one network address may ask for in an hour, for any addresses. A company or school behind one address, all signing in at nine on Monday, needs more. 5 to 500; empty: 20. |
| `ZIFFR_LIMIT_CONTACTS_PER_WORKSPACE` | Contacts per Workspace | `1000` | The Contacts one Workspace keeps at most. 100 to 100,000; empty: 1,000. |
| `ZIFFR_LIMIT_SNAPSHOTS_PER_DASHBOARD` | Snapshots per dashboard | `500` | The Snapshots one dashboard keeps at most. 100 to 50,000; empty: 500. |
| `ZIFFR_LIMIT_ALERTS_PER_PERSON` | Alerts per person | `20` | The most Alerts one person may hold in one Workspace. This is the ceiling: a Workspace's Owners may lower it for their Workspace, never raise it. Alerts held above a lowered number stay. 1 to 200; empty: 20. |
| `ZIFFR_LIMIT_ALERT_MESSAGES_PER_PERSON_PER_DAY` | Alert messages per person per day | `20` | The Alert messages one person is sent in a day; after it Alerts still fire into the list. This is the ceiling: a Workspace's Owners may lower it, and each person may lower it for themselves, never raise it. 1 to 200; empty: 20. |
| `ZIFFR_LIMIT_VALUES_PER_PERSON_PER_DAY` | Values per person per day | `2000` | The values one person may submit in 24 hours, by every way: the web form, a form link, a reply to a question, an API key or an assistant. It is counted in each Workspace on its own. Values sent by a Feed or pasted are held to their own limit. 100 to 1,000,000; empty: 2,000. |
| `ZIFFR_LIMIT_VALUES_PER_WORKSPACE_PER_DAY` | Values per Workspace per day | `10000` | The values one Workspace may take in 24 hours from signed-in people and their tools: the web form, replies to questions, API keys and assistants. Values sent by form links, Feeds and pastes are counted apart (see below), so they never use up this room. 1,000 to 1,000,000; empty: 10,000. |
| `ZIFFR_LIMIT_VALUES_PER_WORKSPACE_BULK_PER_DAY` | Feed and pasted values per Workspace per day | `100000` | The values one Workspace may take in 24 hours from all its Feeds and pastes together. Each Feed and each person pasting keep their own limit as well. 10,000 to 1,000,000; empty: 100,000. |
| `ZIFFR_LIMIT_VALUES_PER_WORKSPACE_LINKS_PER_DAY` | Form link values per Workspace per day | `3000` | The values one Workspace may take in 24 hours from all its form links together. They are counted apart from the values of signed-in people, so links never use up that room. Each link keeps its own limit as well. 300 to 300,000; empty: 3,000. |
| `ZIFFR_LIMIT_VALUES_PER_FORM_LINK_PER_DAY` | Values per form link per day | `300` | The values one form link may take in 24 hours. A link is for one person, so a few values per Metric a day is normal; a person who fills in many Metrics at once may need more. 20 to 100,000; empty: 300. |
| `ZIFFR_LIMIT_FORM_VALUES_PER_PERSON_PER_MINUTE` | Values sent from the web form per person per minute | `30` | The values one person may send from a Metric's page in any 60 seconds. A person typing never reaches the default; it stops a script, which would load the server. 10 to 600; empty: 30. |
| `ZIFFR_LIMIT_ASSISTANT_INVITATIONS_PER_PERSON_PER_DAY` | Invitations by spoken yes per person per day | `5` | The invitations one person's assistants may make in 24 hours after a spoken yes, over all connections. 1 to 5; empty: 5. |
| `ZIFFR_LIMIT_ASSISTANT_SHARES_PER_PERSON_PER_DAY` | Shares by spoken yes per person per day | `20` | The Shares one person's assistants may give in 24 hours after a spoken yes. 1 to 20; empty: 20. |
| `ZIFFR_LIMIT_ASSISTANT_WORKSPACES_PER_PERSON_PER_MONTH` | Workspaces made by assistants and programs per person in 30 days | `3` | The Workspaces one person's assistants and programs may make in 30 days, over all connections and API calls. One a day in any case. 1 to 3; empty: 3. |
| `ZIFFR_LIMIT_ASSISTANT_NEW_ADDRESSES_PER_PERSON_PER_DAY` | New outside addresses by spoken yes per person per day | `5` | The new outside addresses one person's assistants may reach in 24 hours after a spoken yes, all ways together. 1 to 5; empty: 5. |

**How long logs are kept**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_KEEP_AUDIT_DAYS` | Days the Audit Log is kept | `730` | 365 to 3,650 (730 is two years). The Audit Log says who changed who may see or do what; below 730 days it is a weaker record. Never shorter than the age of an event that a Retention or an Approval still refers to. |
| `ZIFFR_KEEP_ACCESS_LOG_DAYS` | Days the log of calls by key is kept | `90` | 7 to 730. Which key called which address, and when. Shorter is more private; longer lets you answer for access a year back. |
| `ZIFFR_KEEP_WEBHOOK_LOG_DAYS` | Days the Webhook send log is kept | `14` | 1 to 90. The log an Owner reads to find out why a Webhook did not arrive. Shorter saves disk; longer gives time to find out why a partner stopped answering. |
| `ZIFFR_KEEP_VIEW_COUNT_DAYS` | Days View Counts are kept | `400` | 90 to 800. How often a dashboard, a deck or a Metric was opened per day, never by whom. Over a year lets you compare a quarter with last year's. |
| `ZIFFR_RETENTION_VALUES_PER_RUN` | Values one Retention takes a night | `5000` | 500 to 100,000. The most original values one Metric's Retention condenses in a night. Years of values take weeks to catch up at 5,000; more is more work for the database at night. |

**Marketplace**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_MARKETPLACE` | Connection | `on`, `off` | On, or empty: once set-up is finished, this server talks to the Marketplace and sends the daily message. Off, or anything else: no connection at all. Starter Kits can always be installed from a file. |
| `ZIFFR_MARKETPLACE_URL` | Marketplace address | `https://marketplace.ziffr.net` | Where the Marketplace is; empty: Ziffr's own. https only, and never inside this server's own network. |
| `ZIFFR_MARKETPLACE_SIGNALS` | Anonymous counts | `on`, `off` | While the connection is on, this server tells the Marketplace that a Starter Kit was installed, favourited or unfavourited: the kit's name and which of these, nothing about a person, a Workspace or this server. Off sends none. Empty: on. |

**Check against bots**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_TURNSTILE_SITE_KEY` | Site key | `0x4AAAAAAA…` | In the Cloudflare dashboard, under Turnstile, add a widget for this Ziffr's domain (mode Managed) and copy its site key. It must be the same widget's as the secret key: a wrong one stops every sign-in until it is removed. |
| `ZIFFR_TURNSTILE_SECRET` | Secret key | secret | The widget's secret key. Ziffr asks Cloudflare whether it knows it before saving it. |

**Trial Limits**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_TRIAL_DAYS` | Days a trial lasts | `14` | Set, it turns trials on: whoever signs in may start a Trial Workspace, and every Workspace made here is one. Hosted Ziffr offers trials with 14 days unless set; Ziffr Cloud sets 0 (null in its API) to switch trials off, and trials that run go on until they end. Applies to trials made afterwards. 1 to 30; empty: 14. |
| `ZIFFR_TRIAL_GRACE_DAYS` | Days a trial's data stays after it ends | `7` | After the trial ends nothing can be added, and its Owner can still download everything; then it is deleted. Applies to every trial that has ended and is waiting, too: a smaller number deletes them sooner. 1 to 60; empty: 7. |
| `ZIFFR_TRIAL_MAX` | Trials at once | `500` | The most trials that may run at the same time. 1 to 100,000; empty: 500. |
| `ZIFFR_TRIAL_LIMIT_PEOPLE` | People in a trial | `5` | The people one trial holds: Members, Admins and Guests, the Owner and the invitations that are still open included. 1 to 25; empty: 5. |
| `ZIFFR_TRIAL_LIMIT_INVITATIONS_PER_DAY` | Invitation emails a trial sends a day | `10` | The invitation emails one trial sends in 24 hours, resends included. The rest of the invitations stay as links the Owner sends themselves. 0: trials send none. 0 to 50; empty: 10. |
| `ZIFFR_TRIAL_LIMIT_INVITATIONS_ALL_PER_DAY` | Invitation emails all trials send a day | `500` | The invitation emails all trials together send in 24 hours: the lever against a campaign that mails strangers. 0: trials send none. 0 to 5,000; empty: 500. |
| `ZIFFR_TRIAL_LIMIT_METRICS` | Metrics | `25` | The Metrics one trial may hold, Archived Metrics included. 5 to 100; empty: 25. |
| `ZIFFR_TRIAL_LIMIT_MESSAGES_PER_DAY` | Messages a trial sends a day | `100` | The real messages one trial sends in 24 hours, over email, Slack and Telegram together. The rest wait in the Outbox. 10 to 500; empty: 100. |
| `ZIFFR_TRIAL_LIMIT_KEYS` | Access Keys that work | `2` | The Access Keys of people that work at the same time in one trial, never past the trial's last day. 1 to 10; empty: 2. |
| `ZIFFR_TRIAL_LIMIT_FEEDS` | Feeds, and Feed Keys per Feed | `2` | The Feeds one trial may have, and the Feed Keys that work on each of them. 1 to 10; empty: 2. |
| `ZIFFR_TRIAL_LIMIT_ASSISTANTS` | Connected assistants | `1` | The assistants (Claude and others, through the MCP Server) that may work at the same time in one trial. 1 to 5; empty: 1. |
| `ZIFFR_TRIAL_LIMIT_WEBHOOKS` | Webhooks | `2` | The Webhooks one trial may hold, Workspace and personal together. 0: trials cannot add any. 0 to 10; empty: 2. |
| `ZIFFR_TRIAL_LIMIT_WEBHOOK_SENDS_PER_DAY` | Webhook sends a trial makes a day | `200` | The sends a trial's Webhooks make in 24 hours; past it they wait for tomorrow. 10 to 1,000; empty: 200. |
| `ZIFFR_TRIAL_LIMIT_VIEW_LINKS` | View Links that work | `5` | The View Links that work at the same time in one trial. 0: trials cannot make any. 0 to 20; empty: 5. |
| `ZIFFR_TRIAL_LIMIT_RELEASE_RECIPIENTS` | Recipients of Release Lists | `5` | The Recipients one trial may tell across all its Release Lists. 0: trials have no Release Lists. 0 to 25; empty: 5. |

**Usage**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_USAGE_STATISTICS` | Product analytics | `true`, `false` | Only where the operator has set a PostHog key and a salt (hosted Ziffr does; most Installations do not, and then this does nothing). Sent from the server: a few named events such as a Metric or dashboard being created, with short fixed words or numbers, a salted hash instead of a person and the Workspace as a group. Never a name, a value, a note, a comment or an address, no IP address, nothing from the browser. Off sends nothing at all. Empty: on. Details: docs/guides/analytics.md. |
| `ZIFFR_USAGE_EXCLUDE_WORKSPACE` | Workspace left out | `None` | One Workspace, usually your own for the numbers, that is left out of every figure and of the count of Workspaces. Pick it by name; the setting holds its id. |

**Feedback**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_FEEDBACK_PROMPT` | Ask people whether they like Ziffr | `true`, `false` | A small card, at most three times per person, after they have submitted values on a few different days; never in the demo, for Guests or on View Links. Empty: on for hosted Ziffr, off everywhere else. |
| `ZIFFR_FEEDBACK_MODE` | Feedback from people | `direct`, `review` | The central version (ziffr.net) only. Post directly (the default): each feedback is filed on GitHub as it arrives. Review first: each waits in the review queue until a maintainer approves it, edits it or rejects it with a reason. A change applies to new feedback; what already waits stays waiting. |
| `ZIFFR_FEEDBACK_PER_DAY` | Feedback the whole Installation takes a day | `200` | The most feedback all people together may send in 24 hours, in the central version (ziffr.net) only. Over it, new feedback is refused with a plain message until the day has passed, so many new accounts cannot fill the queue before real feedback is read. 20 to 100,000; empty: 200. |

**Tips**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_TIPS` | Tips by email | `true`, `false` | Offered: Home asks each Owner, Admin and Member once, after their first value, and the Emails page has the switch. Only a person's own yes counts, unless Tips are on by default in trials; never the demo, Guests or Contacts. Empty: off. |
| `ZIFFR_TIPS_DEFAULT_FOR_TRIALS` | Tips on by default in trials | `true`, `false` | Meant for hosted Ziffr, and only while Tips are offered. On by default: Owners, Admins and Members of a running trial get Tips unless they said no or stopped Ziffr's emails; the sign-in and joining pages say so. Check what your law asks first. Empty: only after a yes. |
| `ZIFFR_TIPS_MAIL_FROM` | Sender of Tips | `Ziffr Tips <tips@example.com>` | An address only for Tips, so that a complaint about one does not hurt the emails that ask for numbers. Your mail server must be allowed to send as it. Empty: the usual sender. |
| `ZIFFR_WELCOME_MAIL` | Welcome email | `true`, `false` | Meant for hosted Ziffr: it links Ziffr's own user guide and YouTube channel. Sent: one email to each new Owner, Admin and Member who signs up from now on, never to people who are already here, the demo or Guests. It also switches on the two reminder emails to finish setting up (after 2 and 7 days, each with a stop link). Empty: off. |

**Organisations**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_ORGANISATION_ADMIN` | Organisation Admin screens | `true`, `false` | Meant for hosted Ziffr, and only for an Organisation that holds the feature. On: its Organisation Admins see who works in its Workspaces and can make or step down Admins. A License on a self-hosted Ziffr cannot switch it on. Empty: off. |
| `ZIFFR_BILLING_AT_ORGANISATION` | Billing at the Organisation | `true`, `false` | Meant for hosted Ziffr. On: the Organisation's Billing Owner (the first Organisation Admin until someone is named) pays for the Plan, and the other Organisation Admins are told by email when something is wrong with it. Off: each Workspace's own Billing Owner pays, as before. Empty: off. |

**Analyze**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_ANALYZE_LAYOUT` | New Analyze layout | `new`, `old` | Meant for trying: the answer looks like the widget it becomes, you finish a sentence at the bottom, and answers stack as a timeline. Empty: the usual layout. |

**Ask Ziffr**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_ASK_ZIFFR` | Ask Ziffr | `true`, `false` | Off: no Workspace gets an answer to an open question, whatever its key and plan; the chat apps give the usual reply instead. Nothing is deleted, and Workspaces keep their keys and limits. Empty: on. |

**Scheduled Exports**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_EXPORT_PUSH` | Pushing files to a team's storage | `true`, `false` | Whether a Scheduled Export may send its files to S3-compatible storage or an SFTP server of the team's own. Empty: allowed. |
| `ZIFFR_EXPORT_KEEP_HOURS` | Hours the files are kept | `48` | 1 to 720. How long the files of one Export Run stay here to be fetched; then they are removed. |
| `ZIFFR_EXPORT_MAX_MB` | Largest file, in MB | `50` | 1 to 500. A larger file is not written. Larger files need more memory and disk. |
| `ZIFFR_EXPORT_PRIVATE_HOSTS` | Private hosts a destination may name | `minio.internal,sftp.internal` | Exact host names, separated by commas, that are inside this server's network and may still receive files. Every other address inside it is refused. List only names your own DNS answers. Empty: none. |

**Updates**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_UPDATE_CHECK` | Check for updates | `true`, `false` | On unless you switch it off. GitHub sees this server's IP address, as with any request; no Ziffr address, version or data is sent. |

**Demo**

| Setting | On the page | Example or choices | What it does |
| --- | --- | --- | --- |
| `ZIFFR_DEMO` | Offer the demo | `1`, `0` | Whether the login page has Try the demo. |
| `ZIFFR_DEMO_CHANGES` | Visitors may change the demo | `1`, `0` | Only in a demo-only Ziffr (ZIFFR_DEMO_ONLY on the server). What visitors change is seen by every visitor and gone when the demo starts fresh, every 15 minutes. Off, or in any other Ziffr, the demo is read-only. |
<!-- /generated:installation-settings -->

**Switching billing at the Organisation back off (spec 0114a, best effort).** Turning the switch off makes each Workspace's own Billing Owner pay again, but those holders are what was stored before billing moved, and may be out of date. `rollbackBillingToWorkspaces` (`packages/core/src/organisation-plan.ts`, for an Installation Admin, with the switch off) brings them up to date: for every Organisation that holds Workspaces it writes the Organisation's current Billing Owner into each of its Workspaces where that person is an Owner, and clears the stored holder in the others (an Owner there then takes billing over, as when nobody holds it). It leaves open offers alone, can be run again, and has no screen: call it from a script on the server. It is not a promise of an exact copy of how things were.

## Page view script

Off unless you set it: Ziffr loads nothing from an analytics service. To count page views with Plausible, or a service that takes the same script, set `ZIFFR_PAGE_VIEW_SCRIPT` to the script's https address, and `ZIFFR_PAGE_VIEW_DOMAIN` to the site's domain there if it is not the host of `ZIFFR_SITE_URL`. Then restart.

- **Which script.** Plausible's `script.manual.js` or its per-site `pa-<id>.js`. Any other address is ignored, because other scripts send whole addresses by themselves; a proxy of your own must keep the file name. The script must come from another origin than Ziffr: one on the origin of `ZIFFR_SITE_URL` or of the Admin Address is ignored, because the browser would send it Ziffr's cookies and the whole address of the page. So give a proxy its own hostname, and have it strip the `Cookie` header before passing the request on.
- **What is sent.** The address of each page opened, as origin and path, and the origin of the site that linked to it. Never a query string or a fragment. Every part of the path that names one thing is replaced before it is sent: a Metric's page is reported as `/metrics/:metric`, a dashboard's as `/dashboards/:dashboard`, so no name and no id leaves the browser. The first part stays, so a goal on `/metrics/*` counts Metric pages.
- **Counted, so the script runs on them:** among others the sign-in page (`/login`) and, without an Admin Address, the Installation's admin pages (`/installation`).
- **Never counted, and the script is not loaded there:** View Links (`/v/`), Invitations, form and schedule links (`/submit/`, `/schedule/submit/`), print passes, Calendar Links, Recipients' pages (`/r`), Action links (`/act`), `/send`, `/api/`, sign-in (`/auth/`, `/oauth/`), Showcase pages and the Admin Address. A script already loaded stays in the open tab when you move on to such a page, and is told nothing about it.
- **The script is code from that service**, running in the pages of signed-in people. Name only one you would trust with that, and say in your privacy notice that you count page views.

## Sending limits

These safeguards cap how much is sent or received: emails and chat messages per Workspace and person per day, Alerts, values per person, Workspace, form link and API key, calls per API key, Webhooks, sign-in links per network address, Contacts and Snapshots. The normal values suit most Installations.

1. Open **Messaging limits** on the Installation settings page.
2. Change a number within its range and save. A `ZIFFR_LIMIT_*` variable (all listed in `.env.example`) wins over the page, which then shows it as set on the server.

A small mail provider may need the emails per day lowered, a busy Feed the values per day raised. An Installation whose API keys together send more than 10,000 values a day should raise the Workspace limit. None can be switched off: the page refuses a value outside its range. Lowering one never deletes or stops what exists, a change takes effect within seconds, and the limits are the same for every Workspace. The [Installation settings chapter](../user-guide/29-installation-settings.md) lists every range.

## How long logs are kept, and the days around limits and trials

These are Installation Settings (spec 0025), on the page and in the environment; the environment wins. A value outside its range is ignored and the default applies. The log lengths are on the **Messaging limits** page.

| Setting | What it sets | Range | Default |
| --- | --- | --- | --- |
| `ZIFFR_KEEP_AUDIT_DAYS` | Days the Audit Log is kept. Never fewer than a Retention or an Approval still refers to (the page refuses a lower number), and the database never removes an event younger than a year | 365 to 3650 | 730 |
| `ZIFFR_KEEP_ACCESS_LOG_DAYS` | Access Log | 7 to 730 | 90 |
| `ZIFFR_KEEP_WEBHOOK_LOG_DAYS` | Webhook log | 1 to 90 | 14 |
| `ZIFFR_KEEP_VIEW_COUNT_DAYS` | View counts | 90 to 800 | 400 |
| `ZIFFR_RETENTION_VALUES_PER_RUN` | The nightly Retention budget | 500 to 100000 | 5000 |
| `ZIFFR_LIMIT_GRACE_DAYS` | Days over a Workspace Limit | 0 to 90 | 14 |
| `ZIFFR_LIMIT_GRACE_EVERY_DAYS` | Days between two such periods | 0 to 730 | 90 |
| `ZIFFR_TRIAL_GRACE_DAYS` | Days a trial's data stays after its end (a Trial Limit) | 1 to 60 | 7 |
| `ZIFFR_UNUSED_WAIT_DAYS` | Days from the warning of an unused Workspace to its deletion | 7 to 90 | 14 |

On a Ziffr Cloud deployment (`ZIFFR_CLOUD_KEY` set), Ziffr Cloud fixes the Workspace Limits, the last four days above and the trial and unused-Workspace days; the page shows them as set by Ziffr Cloud.

## Deleting unused Workspaces

With a default Workspace Limit and working email, this removes Workspaces on that default that nobody uses.

1. Set `ZIFFR_DELETE_UNUSED_AFTER_DAYS` (30 to 3650), or **Delete unused Workspaces after** under **Trials and limits**. Unset, nothing is deleted.
2. Call `POST /api/jobs/unused-workspaces` daily ([jobs](jobs.md)). Docker Compose does it at 04:10 UTC.

"Nobody uses" means no sign-in and no value by any Source for that many days. The Owners get one warning first. If the Workspace is still unused 14 days later, it is deleted with its key destroyed, and members whose only Workspace it was go with their sign-in. One sign-in or one value stops it. Trials, the demo, Workspaces with a limit of their own and those of a paying Organisation are never touched.

## Trials are hosted Ziffr's

A Trial Workspace is something hosted Ziffr (ziffr.net) offers, not something an Installation switches on ([spec 0040](../specs/0040-team-trials.md), [ADR 0015](../adr/0015-trials-only-on-hosted-ziffr-and-open-to-a-team.md)). Without `ZIFFR_CLOUD_KEY` there are no trials: no trial settings, no trial on the sign-in page, and every Workspace made here is an ordinary one that you can invite people to. To let strangers look around, offer the shared demo (`ZIFFR_DEMO`, `ZIFFR_DEMO_ONLY`).

If `ZIFFR_TRIAL_DAYS` is still set without a Cloud key (on the server, or in the Trials section of an older version), Ziffr makes no Workspace at all until you remove it or set the key, so strangers never get ordinary Workspaces by mistake. The other `ZIFFR_TRIAL_*` variables only matter for trials that already exist.

**Trial Limits** bound every trial on hosted Ziffr. Ziffr Cloud sets them through its signed API (`PUT /api/cloud/v1/trial-limits`, see the [Cloud API](../reference/cloud-api.md)), an Installation Admin sets them on the Installation settings page (the days a trial lasts and its data stays are Ziffr Cloud's alone, set by this call or the server's environment), and the server's environment wins over both. A limit set in the environment reaches the database's checks within the hour, with the next run of the trial job. A value outside its range is ignored and the default applies. A change applies to running trials at once, except the days, which apply to trials made afterwards. Lowering a limit never deletes or stops what a trial has: only what is new waits. The database enforces the Metrics, keys, Feeds, assistants and View Links, so no request can pass them.

| Setting | Trial Limit | Range | Default |
| --- | --- | --- | --- |
| `ZIFFR_TRIAL_DAYS` | Days a trial lasts | 1 to 30 | 14 (0 switches trials off) |
| `ZIFFR_TRIAL_GRACE_DAYS` | Days a trial's data stays after it ends | 1 to 60 | 7 |
| `ZIFFR_TRIAL_MAX` | Trials at once | 1 to 100,000 | 500 |
| `ZIFFR_TRIAL_LIMIT_PEOPLE` | People in a trial | 1 to 25 | 5 |
| `ZIFFR_TRIAL_LIMIT_INVITATIONS_PER_DAY` | Invitation emails a trial sends a day | 0 to 50 | 10 |
| `ZIFFR_TRIAL_LIMIT_INVITATIONS_ALL_PER_DAY` | Invitation emails all trials send a day | 0 to 5,000 | 500 |
| `ZIFFR_TRIAL_LIMIT_METRICS` | Metrics | 5 to 100 | 25 |
| `ZIFFR_TRIAL_LIMIT_MESSAGES_PER_DAY` | Messages a trial sends a day | 10 to 500 | 100 |
| `ZIFFR_TRIAL_LIMIT_KEYS` | Access Keys that work | 1 to 10 | 2 |
| `ZIFFR_TRIAL_LIMIT_FEEDS` | Feeds, and Feed Keys per Feed | 1 to 10 | 2 |
| `ZIFFR_TRIAL_LIMIT_ASSISTANTS` | Connected assistants | 1 to 5 | 1 |
| `ZIFFR_TRIAL_LIMIT_WEBHOOKS` | Webhooks | 0 to 10 | 2 |
| `ZIFFR_TRIAL_LIMIT_WEBHOOK_SENDS_PER_DAY` | Webhook sends a trial makes a day | 10 to 1,000 | 200 |
| `ZIFFR_TRIAL_LIMIT_VIEW_LINKS` | View Links that work | 0 to 20 | 5 |
| `ZIFFR_TRIAL_LIMIT_RELEASE_RECIPIENTS` | Recipients of Release Lists | 0 to 25 | 5 |

## Running a public demo that visitors may change

A demo-only Ziffr (`ZIFFR_DEMO_ONLY=1`) can let visitors try the everyday work: enter values, make dashboards and decks, take Snapshots, define Metrics, ask Questions, share among the demo's made-up people ([spec 0051](../specs/0051-interactive-demo.md), [ADR 0016](../adr/0016-the-demo-opens-to-visitors-on-a-demo-only-installation.md); what visitors see: [Getting started](../user-guide/02-getting-started.md#when-the-demo-lets-you-change-things)). It is one shared demo: what a visitor changes, every other visitor sees, and it is gone when the demo starts fresh, every 15 minutes after a change. It is off unless you switch it on, and any Installation that is not demo-only ignores the switch. Nothing is ever sent from it: no email, Slack or Telegram message, no Webhook, no upload, no link to anything outside the demo.

Do it in this order: check what you need, set the settings, set the clock, measure on a copy, switch it on, watch.

### What you need first

- **An Installation that is a demo and nothing else** (`ZIFFR_DEMO_ONLY=1`): nobody signs in or makes an account there. Never run it next to real Workspaces or on a database that holds real numbers; anonymous visitors write into that database. The demo beside real Workspaces on your company's Ziffr stays read-only whatever you set. This is enforced: the core does not open the demo to visitors, and the database refuses their writes, while a Workspace other than the demo exists, and a demo-only Ziffr takes no new Workspace ("This Ziffr is a demo and takes no new Workspaces.").
- **The job secret** (`ZIFFR_JOB_SECRET`, at least 32 characters), because the reset is a job a clock calls ([Scheduled jobs](jobs.md#the-demos-reset)).
- **A client address Ziffr can trust**, so that limits can count by address, and **a secret to count them under**.
- **Room for a reset.** A reset seeds the made-up company again, at most 96 times a day and only after a change. Measure what one costs on your hardware before you open it.

### The settings

| Setting | Value | What it does |
| --- | --- | --- |
| `ZIFFR_DEMO_ONLY` | `1` | Makes this Ziffr a public demo and nothing else. Server setting only |
| `ZIFFR_DEMO_CHANGES` | `1` | Lets visitors change the demo. Off by default, in effect only with `ZIFFR_DEMO_ONLY=1`. Also **Visitors may change the demo** under **Feature access** on the Installation settings page, but give it to the clock as well (below) |
| `ZIFFR_DEMO_ADDRESS_KEY` | at least 32 characters | The secret under which a visitor's address and network are counted as keyed hashes (HMAC-SHA256), never stored as they are. Without it, every change is refused and the log says so |
| `ZIFFR_PROXY_HOPS` | proxies that add to `X-Forwarded-For` | Where the client address is read from. Behind Caddy alone it is `1` (the Docker default); behind another proxy as well, `2`. Without an address, every change is refused and the log says so |

Make the key once and keep it with your other secrets. Changing it only starts every address's count again; sharing it does nothing good.

```sh skip="makes a secret for your settings file"
openssl rand -hex 32
```

**Behind Nginx Proxy Manager, Traefik or another proxy** in front of Caddy, set `ZIFFR_PROXY_HOPS=2` and tell Caddy to trust that proxy (`trusted_proxies`, with `trusted_proxies_strict`), or Caddy replaces the client address with your proxy's and every visitor looks like one address. The steps are in the [Docker guide](../../docker/README.md#behind-a-reverse-proxy-you-already-run). Do not trust a wider range than your proxy: whoever it covers can claim any address and so dodge the limits.

### The clock

The reset is `POST /api/jobs/demo-reset`. Where visitors may change the demo, call it at 10, 25, 40 and 55 past the hour (away from the hourly Workflows and from a release follower that updates at 2, 17, 32 and 47 past). It resets only a demo that was changed since its last reset or is no longer young (a day old, or from an earlier UTC date), so a quiet demo costs nothing.

With your own scheduler:

```sh skip="a crontab line with the job secret, which the test app does not set"
10,25,40,55 * * * *  curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://demo.example.com/api/jobs/demo-reset
```

With Docker Compose the clock does this itself when both `ZIFFR_DEMO_ONLY` and `ZIFFR_DEMO_CHANGES` are in the settings file next to `compose.yml`: the init step copies them into the clock's own file. With only one of them, the clock calls the job once a night at 03:30 UTC, and what visitors changed stays until then. A demo whose seed did not finish (a step failed, so every visit is refused) is reset again at the next call, and the server log says so each time. `docker compose logs clock` shows the schedule at start and each call (`demo-reset: 200 {"reset":false}` for a demo nobody changed).

### Measure before you open it

Both scripts need a **copy** of the demo, never the live one: one resets it twice, the other hammers it.

1. Restore a dump of the demo's database into a second database, and start the app against it (another port, its own `ZIFFR_JOB_SECRET`).
2. Measure what a reset costs. The script prints the time, rows touched and WAL written by `demo_reset` alone and by the whole job (the difference is the core's part). It needs `psql`, the app running against that database, the job secret, and `ZIFFR_DEMO_CHANGES` off (or the demo marked changed). Watch the CPU meanwhile. If a reset takes more than a few seconds, or writes more than you want 96 times a day, do not open the demo yet.

   ```sh skip="needs a copy of the demo's database and a running app"
   DATABASE_URL=postgresql://user:password@127.0.0.1:5432/postgres_copy \
   ZIFFR_APP_URL=http://localhost:3000 ZIFFR_JOB_SECRET=... node scripts/demo-reset-measure.mjs
   ```

3. Check that the limits hold. The script writes from many made-up visits at once while the reset runs, and reports where the first refusal came, how long a plain page took before, during and after, and whether the reset finished. It needs a copy with `ZIFFR_DEMO_ONLY=1`, `ZIFFR_DEMO_CHANGES=1`, the address key and proxy hops set, and a POST path that a visitor's change goes through (`ZIFFR_DEMO_WRITE_PATH`). It exits 1 if no refusal comes within 1.5 times an address's budget, if a page slows to more than three times its idle time, or if the reset job does not answer 200. Use an https address (plain http only for localhost). The job secret is sent only with `--reset` and `--yes-this-is-the-demo`, only to the address you give, and a redirect is never followed.

   ```sh skip="needs a copy of the demo with visitors' changes on"
   ZIFFR_DEMO_URL=https://demo-copy.example.com ZIFFR_DEMO_WRITE_PATH=/some/write \
   ZIFFR_JOB_SECRET=... node scripts/demo-load.mjs --visits 20 --per-visit 40 --reset --yes-this-is-the-demo
   ```

### Switching it on

1. Upgrade, and reset once with the setting still off. The demo's own examples are marked by a reset, and the database refuses every visitor's change until one ran since the upgrade. Call the job and wait for `{"reset":true}`:

   ```sh skip="calls a server with the job secret"
   curl -fsS -X POST -H "Authorization: Bearer $ZIFFR_JOB_SECRET" https://demo.example.com/api/jobs/demo-reset
   ```

2. Set `ZIFFR_DEMO_ONLY=1`, `ZIFFR_DEMO_CHANGES=1`, `ZIFFR_DEMO_ADDRESS_KEY` and `ZIFFR_PROXY_HOPS`, and restart every service (`docker compose up -d`).
3. Call the job once more, the same way. Its first act is to tell the database that visitors may change the demo; the database refuses a visitor until it has heard that. It answers `{"reset":false}` now, since the demo is clean and young. Without this call the door opens at the next quarter hour.
4. Open the demo in a private window. The notice above the page says it is a shared demo that anyone can change; after a change it ends with "Resets in" and a number of minutes. Make a dashboard, check that a second private window sees it, and that the demo starts fresh after the next 10, 25, 40 or 55 past.
5. Watch the log for the first hour.

### What to watch

Visitors are told one plain sentence. Your reasons are in the server's log, once per 15-minute window, never one line per request, and never naming an address or a visit:

| Log line (the app's log) | What it means and what to do |
| --- | --- |
| `demo: no trusted client address: check ZIFFR_PROXY_HOPS; visitors' changes are refused` | The address header has too few entries for `ZIFFR_PROXY_HOPS`. Visitors see "The demo is busy". Check the number of hops, and that Caddy trusts your proxy |
| `demo: no usable address key: set ZIFFR_DEMO_ADDRESS_KEY (at least 32 characters); visitors' changes are refused` | The key is missing or too short |
| `Demo: no showcase; visits stay refused until the next reset` | The step that protects the demo's own examples failed. The demo is closed to changes; the next reset tries again. If it comes back every time, read the lines before it |
| `demo-reset: 404` (the clock's log) | The job secret is wrong, or this is a Showcase-only Ziffr without the demo |
| `demo-reset: 200 {"reset":false}` for hours while visitors say they change things | The job does not see the setting: check `ZIFFR_DEMO_CHANGES` where the app runs |

Also watch the CPU, the database's size and WAL around the quarter hours, and how often the demo really resets.

### Switching it off, and going back

1. Set `ZIFFR_DEMO_CHANGES` to `0` (or remove it) and restart the app. From the next request the app lets no visitor change anything.
2. Call the job once, or wait up to 15 minutes. The database closes its own door when the job runs. With the setting off, every call also seeds the demo again, so what visitors made is gone.
3. Remove the clock's `ZIFFR_DEMO_CHANGES` too, so it goes back to the nightly call.

Nothing else needs undoing: no table, data or migration is specific to switching it on.

### Before you open it: a checklist

- [ ] This Installation is a demo and nothing else (`ZIFFR_DEMO_ONLY=1`), and no real Workspace or number is in its database
- [ ] `ZIFFR_DEMO_ADDRESS_KEY` is set (32 characters or more) and kept with your other secrets
- [ ] `ZIFFR_PROXY_HOPS` matches the proxies in front of it and, behind another proxy, Caddy trusts it: two private windows on different networks do not share one address's limits
- [ ] `ZIFFR_JOB_SECRET` is set, and the clock (or your cron line) calls `demo-reset` at 10, 25, 40 and 55 past; with Docker, the clock has both demo settings
- [ ] `scripts/demo-reset-measure.mjs` ran on a copy, and one reset is small enough 96 times a day
- [ ] `scripts/demo-load.mjs` ran against a copy with visitors' changes on, and ended with "OK: the limits held."
- [ ] One reset by hand with the setting off answered `{"reset":true}`, and after switching on, the demo's notice ends with "Resets in" after a change
- [ ] A change in one window shows in another and is gone after the next quarter hour
- [ ] Email, Slack and Telegram are not set up here, and nothing arrives anywhere when a visitor answers a Prompt or shares something
- [ ] You know where the log lines above show, and who looks at them in the first hour
- [ ] You know how to switch it off, and tried it once on the copy
- [ ] You have read the [threat model](../security/threat-model.md#the-shared-demo-that-visitors-may-change-spec-0051-adr-0016): there is no check against bots here, the limits are the protection, and a group of networks can use up the demo's changes for a window

## Announcing maintenance

An **Announcement** is one plain line above every screen of the app. Use it for a maintenance window, a new release or a fix people have waited for. Nothing outside your own Installation is involved.

1. Open **Installation settings, Announcements** ([the page](../user-guide/29-installation-settings.md#announcements)) and click **Add an Announcement**.
2. Fill in **Words**, then choose the **Level**, **Starts** and **Ends**, and **Shown to**.
3. Check the **Preview** and click **Add**. The page says "Announcement added." and lists it with its window and status.
4. To edit, stop or remove it, click **Change**, **Switch off** or **Delete** in the list.

| Field | Rule |
| --- | --- |
| **Words** | Plain text, 1 to 280 characters, never markup; control and direction-changing characters are removed |
| **Link (optional)** and **Words for the link** | An `https://` address of at most 500 characters with no name or password in it, and a label of at most 40 characters. `http:`, `javascript:` and `data:` are refused |
| **Level** | **Info** or **Warning (shown first)**. Use a warning for maintenance: it begins with the word "Warning:", so it is never told by colour alone |
| **Starts**, **Ends** | Without a start it shows at once; without an end it stays until you switch it off. The end shows within about a minute. Times are in your browser's time zone, named beside the field |
| **Shown to** | **Everyone** or **The demo only** |
| **Also show it on the sign-in page, to people who are not signed in** | For everyone only. The sign-in page shows the words, link and level of public Announcements that are on and inside their window, with no Dismiss button |
| **Cannot be dismissed** | For a window that is running, so nobody dismisses the notice and then wonders why saving fails. Otherwise a person dismisses an Announcement for their visit only: it comes back with the next sign-in, and when its words change |
| **Switched on** | Ticked to start with |

At most 20 Announcements can be switched on at once (a refusal says so). Three show at once, the rest behind "+N more announcements", a warning before an info and then the earlier start. The demo's own reset notice is built in: it shows whenever the demo is on and cannot be edited or deleted; an Announcement for the demo only follows it. Adding, changing, switching on or off and deleting are in the Installation's log (**Changes**), with who did it and the words at the time. Only Installation Admins can change an Announcement, and a link is never opened by itself, so keep the Installation Admins few. See [the threat model](../security/threat-model.md).

Examples:

1. **Maintenance at Northwind on Saturday, 02:00 to 03:00 UTC.** Words: "Ziffr is down for maintenance on Saturday from 02:00 to 03:00 UTC." Level warning, for everyone, **Also show it on the sign-in page** on. **Starts** on Friday at 02:00 UTC and **Ends** on Saturday at 03:00 UTC (if your browser is not on UTC, type the matching times of your zone). To stop dismissing only while the work runs, write a second Announcement that starts on Saturday at 02:00 UTC with **Cannot be dismissed** ticked.
2. **New release.** Words: "Ziffr 0.46 is installed." Link `https://github.com/ziffr/ziffr/releases` with the words "Release notes". Level info, **Ends** a week later.
3. **A known bug is fixed.** Words: "Saving a value from the phone works again. If it failed for you, enter it once more." Level info, **Ends** after a few days. Switch it off early once people have read it, and **Delete** it when you no longer want it in the list.

## What the fresh-install test proves

Before every release, `docker/e2e-test.sh` installs the image into an empty folder and walks the path of a new operator. You can run it yourself with `ZIFFR_IMAGE=ziffr:candidate sh docker/e2e-test.sh`. It:

- claims the Installation with the setup code from the log, and signs in through the emailed link;
- sets up email on the Installation settings page and sends its test email, then breaks the mail server (wrong password, wrong host) and checks that the page says why in plain words;
- makes a Workspace, a Metric and a Workflow, opens the form link from the Prompt email, submits a value, and checks that the Source and Submitter rules held;
- sets up the mailbox for replies against a real IMAP server: a wrong password is named in plain words, **Receive a test email** deletes its own message, a reply to the Prompt is recorded and the mailbox is empty afterwards, a message without a token is left alone, and a reply nobody vouches for waits in the mailbox;
- checks that the background jobs ran, takes the backup described under [Backups](#backups), wipes everything, restores it with `docker/restore.sh`, and upgrades a running install from the previous release.

Mailpit and a small IMAP server (GreenMail) are the only mail servers, so nothing leaves the machine. It sets `ZIFFR_ALLOW_PRIVATE_MAIL_HOST=1`, as you must if your mail server is inside your own network.

**What it does not prove.** Mail that arrives in Mailpit says the settings work, not that real inboxes accept it. Whether your mail lands in the inbox or in spam depends on your domain's SPF, DKIM and DMARC records and on your provider. Check them with your provider's own tools, such as [Google's Admin Toolbox](https://toolbox.googleapps.com/apps/checkmx/) or [mail-tester.com](https://www.mail-tester.com/), and send a test email from the settings page to an address you own. The test also does not cover real providers, your own domain and certificates, other databases than the bundled one, or the load of real use. Health shows a mail server as working when it is set, and reports failed messages only once some have failed, so a wrong password shows on the test email first.

## Other variables

These variables are read by the Docker files, the installer and the scheduler rather than listed on the Installation settings page. The table gives names and meaning only: never put a secret value in a document or a log. A script (`node scripts/check-env-docs.mjs`) fails the pull request when code reads a `ZIFFR_` variable that no doc names, unless it is a variable for developers, tests or CI.

**Any setting can have a default.** A setting `ZIFFR_NAME` that the page knows also reads `ZIFFR_NAME_DEFAULT` as the last choice: the environment wins, then the value saved on the page, then the `_DEFAULT`. Docker uses it for the mail sender, the Mailpit address and the demo, so the page can still change them. Trial limits work the same way: `ZIFFR_TRIAL_LIMIT_<NAME>_DEFAULT` is the default of `ZIFFR_TRIAL_LIMIT_<NAME>` in the [table above](#trials-are-hosted-ziffrs).

| Variable | Used by | What it does | Default or required |
| --- | --- | --- | --- |
| `ZIFFR_MAIL_FROM_DEFAULT` | the app | The sender of Ziffr's emails, as a default the page may change. Docker writes it unless you set `ZIFFR_MAIL_FROM` | Docker: a sender on your domain. Elsewhere unset |
| `ZIFFR_TELEGRAM_BOT_TOKEN_DEFAULT` | the app | A Telegram bot token used when no `ZIFFR_TELEGRAM_BOT_TOKEN` is set and none is saved on the page. Ziffr then registers its own address with Telegram, so the bot's answers come here | Optional, unset |
| `ZIFFR_POSTHOG_KEY`, `ZIFFR_ANALYTICS_SALT`, `ZIFFR_POSTHOG_HOST` | the app | Product analytics of hosted Ziffr: events sent from the server to PostHog, with a salted hash for each person. Nothing is sent unless both the key and the salt are set. The host defaults to `https://eu.i.posthog.com`. See [Product analytics](analytics.md) | Unset: off |
| `ZIFFR_DEMO_DEFAULT` | the app | Whether the sign-in page offers the demo, as a default the page may change. Docker writes it where `ZIFFR_DEMO` is not set in the settings file | Docker: on for a laptop, off on a domain |
| `ZIFFR_TRIAL_DAYS_DEFAULT` | the app | The default of `ZIFFR_TRIAL_DAYS`. Read only with `ZIFFR_CLOUD_KEY` set; without it, a value here makes no Workspace at all, as `ZIFFR_TRIAL_DAYS` does | Optional, hosted Ziffr only |
| `ZIFFR_TRIAL_LIMIT_ASSISTANTS_DEFAULT`, `ZIFFR_TRIAL_LIMIT_FEEDS_DEFAULT` | the app | The defaults of two Trial Limits. The other limits have a `_DEFAULT` of their own in the same way | Optional, hosted Ziffr only |
| `ZIFFR_TRIAL_CLEANUP` | the scheduler | `0` stops the hourly call that ends trials and deletes their data after the grace days | On |
| `ZIFFR_INSTALL_KIND` | the app | Which command the **Update available** notice gives an Installation Admin: `developer`, `partner-starter`, or anything else for a server install. `dev-stack.sh` writes it | Unset: a server install (`sh update.sh`) |
| `ZIFFR_OWN_POWERPOINT` | the app | Filling your own PowerPoint. `off` hides its screens and refuses uploads; a Workspace also needs a plan that includes it. Read at start. With Docker, set it in the settings file | Unset: on |
| `ZIFFR_DEMO_RESET` | the scheduler | `0` stops the demo's reset job: the nightly seed (03:30 UTC) and, where visitors may change the demo, the 15-minute reset | On |
| `ZIFFR_SETTINGS_FILE` | the Docker entrypoint | The file in the `keys` volume that holds one service's settings. Docker sets it for each service; the entrypoint reads that file and keeps any setting the service was given directly | Set by `compose.yml`; leave it alone |
| `ZIFFR_PAGES_ONLY` | the app, at start | Marks a process that only draws pages, so it makes no setup code of its own and leaves a Metric's Where used to the app. Docker sets it (`ZIFFR_PAGE_PROCESSES`); leave it alone |
| `ZIFFR_KEYS_DIR` | the Docker setup and migration | The folder of the `keys` volume, where the made keys and settings files live | `/keys` |
| `ZIFFR_DB_URL` | the Docker migration | The address of the database the migrations are applied to. Holds the database password, so treat it as a secret. Docker writes it into the migration job's settings file; with your own Supabase project you run `supabase db push` yourself | Written by Docker |
| `ZIFFR_AUTH_DB_PASSWORD`, `ZIFFR_REST_DB_PASSWORD` | the Docker database | The passwords of the database roles that Supabase Auth and the REST service sign in as. Docker makes them on the first start and passes them only to the database container | Made by Docker; do not set |
| `ZIFFR_DIR` | the installer | The folder the installer puts Ziffr in when it has no terminal to ask in | `./ziffr` |
| `ZIFFR_COMPOSE_URL` | the installer | Where the installer downloads `compose.yml` from. Use it to test an installer against a compose file of your own | The compose file of the same release on GitHub |
| `ZIFFR_NONINTERACTIVE` | the installer | Any value: the installer asks nothing, even on a terminal, and takes `ZIFFR_DIR`, `ZIFFR_DOMAIN`, `ZIFFR_SMTP_URL`, `ZIFFR_MAIL_FROM` and `ZIFFR_ORGANISATION_NAME` from the environment | Unset: asks on a terminal |
| `ZIFFR_UPDATE_URL` | the installer | Where the installer downloads `update.sh` from, to test an installer against a script of your own | The `update.sh` of the same release on GitHub |
| `ZIFFR_RELEASE_URL` | `update.sh` | Where `update.sh` looks for releases, laid out as GitHub's (`latest/download/`, `download/vX.Y.Z/`), for a mirror or a test | `https://github.com/ziffr/ziffr/releases` |
| `ZIFFR_UPDATE_WAIT` | `update.sh` | How many seconds `update.sh` waits for the new version to be healthy before it goes back | `900` |
| `ZIFFR_DEMO_WRITE_BODY` | `scripts/demo-load.mjs` | The form body the load script posts to `ZIFFR_DEMO_WRITE_PATH` (see [Measure before you open it](#measure-before-you-open-it)) | An empty form |

**A server with little memory.** If you limit the app's container to about 640 MiB, also set `NODE_OPTIONS=--max-old-space-size=448` for it, so it does not run out of memory when several pages are opened at once.

## Upgrading

<!-- current-release -->

**Hear about releases.** Watch the repository on GitHub (**Watch**, then **Custom**, then **Releases**) or subscribe to `https://github.com/ziffr/ziffr/releases.atom`. Ziffr also tells you itself: at most once a day the server asks `https://github.com/ziffr/ziffr/releases/latest`, and shows **Update available** in the menu when a newer release is out ([Updates](../user-guide/29-installation-settings.md#updates)). GitHub sees this server's IP address, as with any request; no Ziffr address, version or data is sent. Switch it off with the Installation Setting **Check for updates** or `ZIFFR_UPDATE_CHECK=false`, which also silences the notice of the scripts in a developer stack and at the end of `install.sh`. A script or monitor of your own can read the newest release from `https://docs.ziffr.net/version.json` (the number, its day and the link to its notes; nothing else).

**Upgrade with Docker:** run `sh update.sh` in the folder of `compose.yml`; it backs up first. `docker compose pull` alone does not update Ziffr, because `compose.yml` names the version and changes between releases. How to get the script and what it does: [docker/README.md](../../docker/README.md#upgrading).

**Upgrade with your own Supabase project.** Releases are tagged `vX.Y.Z`, with notes on the [Releases page](https://github.com/ziffr/ziffr/releases) ([ADR 0014](../adr/0014-a-release-is-a-tag-on-main.md); versions up to 0.11.0 are in `CHANGELOG.md`). Notes for you are under "For self-hosters" and come first.

1. Read the notes of every release between your version and the new one.
2. Apply the new migrations: `supabase db push`. They only add, so the old app keeps working until it is replaced. If `db push` later says the database has migrations your checkout does not, move to the newer release. Never run `supabase migration repair --status reverted`: the next upgrade would run those migrations again and fail.
3. Set any new settings the notes name, then build and start the new version.

**Text boxes with typed numbers.** Text boxes on slides can show live values (**Insert value**). Words that were typed, or filled in when a slide was made from a template before that, stay as they are. To find the decks, Deck Templates and slide layouts whose text boxes hold numbers, so their owners can replace them, run [`scripts/find-typed-figures.sql`](../../scripts/find-typed-figures.sql) against the database. It only reads, and prints names of Workspaces, decks, templates and owners with counts, never the words:

```sh skip="needs your database"
psql "$DATABASE_URL" -f scripts/find-typed-figures.sql
# With Docker, from the folder of compose.yml:
docker compose exec -T db psql -U postgres -h localhost -d postgres < find-typed-figures.sql
```

The released install scripts check what they download against the release's signature; see [Checking downloads](../../docker/README.md#checking-downloads).

## Addresses that hold a secret

Spreadsheet Links (`/api/spreadsheet/…`), Import Links (`/api/release-import/…`) and Calendar Links (`/cal/…`) carry their own secret in the path, so whoever has one reads what it shows. If your reverse proxy or load balancer writes access logs, leave these paths out or shorten them, and keep the logs as closely as other secrets.

## Backups

**With Docker,** back up the `ziffr_db` and `ziffr_keys` volumes: the two commands are in [docker/README.md](../../docker/README.md#backups).

**Restoring with Docker.** Put the keys back, start only the database (`docker compose up -d --wait db`), download `restore.sh` from the release you run (`curl -fsSLO https://github.com/ziffr/ziffr/releases/download/vX.Y.Z/restore.sh`), then run `sh restore.sh ziffr-2026-12-01.dump` in the folder of `compose.yml`. The script stops the app, restores the dump, checks that sign-in data and Metrics are back, starts the app again and says in plain words what it found. Why it matters: it restores as `supabase_admin`, the database's own superuser; a restore as the `postgres` role silently loses the sign-in data and most tables. It never replaces Metrics without being told: if the database already holds some, add `--yes`. The steps, the keys and a check by hand are in [docker/README.md](../../docker/README.md#restoring-a-backup). Try a restore once, on a spare machine, before you rely on the backup. The fresh-install test runs the same script.

**With your own Supabase project,** all of Ziffr's data is in the Postgres database: Metrics, values, dashboards, decks, Threads and the Access Log. Back it up the way your Supabase plan or your own Postgres does, keep `ZIFFR_SECRETS_KEY` apart from it, and try a restore once before you rely on it.

**Encrypting what was written before.** Since spec 0028 every Workspace has a Workspace Key and new data is sealed with it. Data written before is sealed by a job, `POST /api/jobs/workspace-keys` ([scheduled jobs](jobs.md)), a few hundred rows at a time; Docker Compose's clock calls it every five minutes, elsewhere call it from your scheduler. Nothing stops while it runs, and it needs no setting beyond `ZIFFR_SECRETS_KEY`: without that key it waits. Watch it under **Encryption and keys** on the Installation settings page. **Back up `ZIFFR_SECRETS_KEY` (with Docker, the `ziffr_keys` volume) apart from the database before you upgrade:** once data is sealed, losing the key loses every Workspace, with no way back. A dump stored next to the key protects nothing.

**Deleted Workspaces and backups.** Deleting a Workspace, such as a trial that ended, destroys its Workspace Key first (spec 0028). Once a Workspace's data is sealed with that key (from spec 0028's step 1 on), the live database and every backup taken afterwards cannot open what is left of it. A backup taken before the deletion still holds the wrapped key, and `ZIFFR_SECRETS_KEY` still unwraps it, so that backup opens until it is itself deleted. A deleted Workspace is therefore unreadable in backups after the retention period: tell people your retention period (N days), and promise nothing stronger.

**Deleted accounts.** A person can delete their own account (spec 0071). Their name, address, phone number, sign-in and connections are erased. Their values, comments and approvals stay as "Deleted person", so the record of the Workspace stays complete; the Audit Log keeps their name until its entries expire (`ZIFFR_KEEP_AUDIT_DAYS`, 730 days by default); backups made before the deletion hold their data until they are deleted, so tell people your retention period (N days) and promise nothing stronger. The last email to the person says the same and is sent only where email is set up.

## Changing keys

Two keys can change without taking Ziffr down. Neither has a schedule you must keep: change the first about once a year, and either after an incident.

### The Installation's key, `ZIFFR_SECRETS_KEY`

1. Keep the old key somewhere safe. Make a new one: `openssl rand -base64 32`.
2. Set `ZIFFR_SECRETS_KEY_PREVIOUS` to the old key and `ZIFFR_SECRETS_KEY` to the new one, and restart. With Docker, put both in the settings file: a value there wins over the key kept in the `ziffr_keys` volume, which still holds the old one, so do not rely on the volume any more and back the new key up apart from the database.
3. Wait for the job ([scheduled jobs](jobs.md)) to wrap every Workspace Key again under the new key, one row per Workspace, within a few runs. **Encryption and keys** on the Installation settings page says when no Workspace Key is wrapped under the previous key any more. The job's answer counts the keys it could not open (`rewrapFailed`).
4. Check that Slack and the Installation's own sealed settings still work: they are sealed again as they are used ([Slack](slack.md)). Then remove `ZIFFR_SECRETS_KEY_PREVIOUS` and restart.

If you start with the new key alone, without the old one as previous, no Workspace can be opened. Put the old key back as previous at once: nothing is lost as long as you still have it.

### A Workspace's key

Change it when an Owner asks or after an incident, never on a schedule.

1. On the Installation settings page, open **Encryption and keys**.
2. Click **Change key** on the Workspace, then **Change the key**.

| What happens | Detail |
| --- | --- |
| The new key version takes over | After about ten minutes, so that every running server has loaded it (servers keep a Workspace's keys for 10 minutes). From then on everything written is sealed with it |
| Old data | The job seals it again under the new version, a few hundred rows at a time while Ziffr keeps running; a big Workspace takes a while |
| The old version | Destroyed once nothing is sealed under it any more and 15 minutes have passed since it was retired; the page lists it as retired until then |
| What keeps an old version alive | A removed Contact whose Workspace cannot be told (from before this release), since their name may be sealed under any version; and a value that does not open, which the page counts |
| Backups | Changing a Workspace's key protects what is written afterwards and the live database. A dump or backup taken before still holds the old key in wrapped form, and `ZIFFR_SECRETS_KEY` still unwraps it: that copy stays readable until it is deleted |

## Before you invite anyone

Tick these off before you hand out the address.

- [ ] Migrations applied, and `supabase db push` reports nothing left to do (with Docker: `migrate` did it; `docker compose logs migrate`)
- [ ] Supabase Auth: Site URL and the `/auth/callback` redirect set, email confirmations on, your own SMTP for sign-in links (with Docker: set from `ZIFFR_DOMAIN` and `ZIFFR_SMTP_URL`)
- [ ] `ZIFFR_SITE_URL` is the `https://` address people use, and the app is only served over HTTPS
- [ ] `SUPABASE_SERVICE_ROLE_KEY` and every other secret are in a secret store, not in a file in the repository
- [ ] A sign-in link arrives, opens Ziffr and signs you in
- [ ] Email: `ZIFFR_SMTP_URL` and `ZIFFR_MAIL_FROM` set, with SPF and DKIM for the sender's domain; an invitation reaches a test inbox
- [ ] Scheduler: the [jobs](jobs.md) called with `ZIFFR_JOB_SECRET`; after the run hour, the Workflows page shows a run "by the clock"
- [ ] The demo: filled in (the reset job does it) and offered or switched off with `ZIFFR_DEMO=0`; if visitors may change it, the [checklist](#before-you-open-it-a-checklist) done
- [ ] Replies by email, if used: the inbound domain's MX records, a signed forwarder, and `ZIFFR_INBOUND_AUTHSERV_ID`
- [ ] Slack, if used: the app made from the manifest, its event and interactivity URLs verified by Slack, `ZIFFR_SECRETS_KEY` backed up
- [ ] Backups on, and one restore tried (with Docker: both volumes, `ziffr_db` and `ziffr_keys`)
- [ ] The Workspace's time zone and run hour set under **Workspace → Settings → General**

## Related

- [Ziffr with Docker](../../docker/README.md): every setting, upgrades and backups
- [Scheduled jobs](jobs.md)
- [Email](email.md)
- [Usage figures](usage.md)
- [Product analytics](analytics.md)
