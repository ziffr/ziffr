# Running a Showcase service yourself

On your own Ziffr Installation you can build [Showcases](showcases.md) for your prospects, with the same commands and keys as Ziffr's own Showcase service. Use this if your firm shows its own work to its own prospects and wants to run the server itself.

Read [Running Showcases with a Showcase Key](showcase-service.md) first: it says what you do with a key and what a prospect sees. This page adds what you set up on top of [Running Ziffr yourself](self-hosting.md). Ziffr has no key, account or view of your Installation, and your Installation never calls Ziffr.

## Know what the licence allows

A Showcase holds only made-up people and numbers, and you show it as your own demo. That use is allowed. You may set up, configure and support Ziffr for a client who uses it for their own business, but you may not run it for clients as a managed service ([ADR 0009](../adr/0009-no-managed-service-by-others.md), [licence](../../LICENSE)). A Showcase service you offer to other firms, or an Installation where you run a client's real numbers, is that service. If your use is in between, ask before you start.

You run the Installation, so you answer for its server, updates, mail, backups and contents.

## Set up a separate Installation

Use an Installation of its own for Showcases, with no real Workspaces. A Showcase makes people and Workspaces on request, and the Installation's Admins can see all of it.

1. Set up Ziffr as in [Running Ziffr yourself](self-hosting.md), on its own server, database and domain, behind TLS. The commands need an `https` address (plain `http` only for `localhost`).

   The app must also know each caller's network address. Set `ZIFFR_PROXY_HOPS` to the number of your proxies that add to `X-Forwarded-For` (the Docker set-up uses 1 if you leave it unset), and let the proxy pass `X-Forwarded-Proto: https`. Without both, every Showcase Key is answered with "The key does not work."; without the address, no Access Word opens either. See [Running Ziffr yourself](self-hosting.md).
2. Set the environment variable `ZIFFR_SHOWCASE_ONLY` to `1` (or `true` or `yes`). See below.
3. Block outgoing connections at your firewall, except what you need. Offer no public sign-up.
4. Pin a release and update when you choose, so a demo does not change before a meeting. A new release may refuse a Showcase File that passed before.

With `ZIFFR_SHOWCASE_ONLY` ([ADR 0021](../adr/0021-showcases-run-on-a-showcase-only-installation.md)):

- Nobody signs up and there is no trial; `docker/init.mjs` turns sign-up off.
- Only the Showcase Runner makes Workspaces.
- Every message stays in the Outbox, and nothing calls an outside address.
- `docker/init.mjs` stops with a plain error if `ZIFFR_SMTP_URL`, any `SUPABASE_AUTH_EXTERNAL_*` provider or the Usage Feed keys (`ZIFFR_USAGE_KEY`, `ZIFFR_USAGE_FEED_KEY`) are set. Remove them.

Showcases also work beside real Workspaces, but we do not recommend it.

## Switch Showcases on

These are **Installation settings** (rows in the settings table), not environment variables, and the settings page does not show them yet. In your database's SQL editor:

```sql
insert into installation_settings (name, value)
values ('ZIFFR_SHOWCASES', 'true'), ('ZIFFR_SHOWCASE_API', 'true')
on conflict (name) do update set value = excluded.value;
```

A switch is on for `true`, `1` or `yes`. A value that cannot be read is an error, never "on". The nightly reset needs the [scheduled jobs](jobs.md); the Docker set-up has them, and with your own Supabase project you set them up first.

## Make your first key

No screen makes a Showcase Key. The person it is for must be an Installation Admin.

1. On the server, run:

   ```bash
   docker compose exec app node docker/showcase-admin.mjs key make --person you@your-firm.example --name "my laptop"
   ```

2. Copy the key. It is shown once. It has all three scopes and lasts 90 days; add `--scopes`, `--days` or `--showcase` to change that. `key list` and `key revoke <prefix>` manage keys, see [the commands](showcase-service.md#the-operator-makes-a-partner-and-a-first-key). One key per person and purpose.

## Try the whole way

1. On your machine, point the command at your server and check it:

   ```bash
   export ZIFFR_SHOWCASE_SERVER=https://showcase.your-firm.example
   showcase doctor --key-file ~/.ziffr/showcase-key
   ```

2. Run `showcase run <folder>` for a folder that passes `check`. It ends with an Access Word and a sign-in link.
3. Open `/showcase` on your Installation, type the word under "Your word" and press **Open**. Look around as your prospect would.
4. Run `showcase login` for a one-time link to the Partner screen (`/showcase/partner`), where you upload a Showcase File and manage your Showcases.

## One Partner: yourself

Without `ZIFFR_SHOWCASE_PARTNERS`, the Installation has one implicit Partner called "This Installation", with up to 100 Showcases. An Installation Admin is its Showcase Admin and Builder. Leave the setting off: hosting several Partners for other firms is the managed service that ADR 0009 does not allow you. Expiry, quotas and visits work as in [the service guide](showcase-service.md#quotas-and-expiry); the operator can change quotas in the database.

## Settings

| Setting | What it does | Default |
| --- | --- | --- |
| `ZIFFR_SHOWCASES` | Switches Showcases on: the front page where a visitor types an Access Word, the Showcase jobs and the Runner. The clock calls the Showcase jobs every 15 seconds while it is on. Off, those pages answer with a bare 404. | off |
| `ZIFFR_SHOWCASE_API` | Switches on the service's admin API at `/api/showcase/v1`, the one the Showcase commands talk to. It answers only where `ZIFFR_SHOWCASES` is on too, and answers 404 otherwise, so no Installation shows it by accident. | off |
| `ZIFFR_SHOWCASE_OIDC` | Lets a GitHub Actions workflow with a Showcase Trust exchange its token for a 15-minute key (`/api/showcase/v1/auth/exchange`). It needs `ZIFFR_SHOWCASE_API` too. This is the one thing a Showcase-only Installation may fetch from outside: GitHub's public signing keys, from one fixed address. | off |
| `ZIFFR_SHOWCASE_PARTNERS` | Makes the Installation host several Showcase Partners. Leave it off: the next section says why. | off |
| `ZIFFR_SHOWCASE_RESET_HOUR` | The quiet hour, 0 to 23, at which the nightly reset starts. | `3` |
| `ZIFFR_SHOWCASE_TIMEZONE` | The time zone the reset hour is read in, for example `Europe/Berlin`. A name that is not a time zone means UTC. | `UTC` |
| `ZIFFR_SHOWCASE_SKILL_FILE` | The path, inside the app container, of a plain markdown file with the richer Showcase skill text for your Partners. Mount it as a read-only plain file (a symbolic link is refused); it is not part of the repository. A standard Showcase Key of a Partner is served that text; a pipeline key and everyone else get the basic text. | not set |
| `ZIFFR_SHOWCASE_KPI_FILE` | The path, inside the app container, of a JSON file with the numbers usually asked for, served by `showcase kpis` to a Partner's own standard Showcase Key. Mount it as a read-only plain file of at most 2 MB (a symbolic link is refused); it is not part of the repository. The format is below the table. | not set |
| `ZIFFR_SHOWCASE_READS_PER_MINUTE` | How many calls a minute one Showcase Key may make to the admin API. | `120` |
| `ZIFFR_SHOWCASE_WRONG_KEYS_PER_HOUR` | How many wrong keys one network address may send in an hour before every key from it is refused. | `20` |
| `ZIFFR_SHOWCASE_WRONG_WORDS_PER_HOUR` | How many wrong Access Words from one network address are counted in an hour. A right word always opens. | `10` |
| `ZIFFR_SHOWCASE_WORK_BITS` | Switches on a small puzzle on the front page, from 1 to 22. The larger the number, the longer a visitor's browser works before it may try a word. Raise it when somebody guesses words in bulk. | `0` (off) |
| `ZIFFR_SHOWCASE_MAX_WORKSPACES_TOTAL` | The most Workspaces all Showcases together may hold. | `2000` |

The file of `ZIFFR_SHOWCASE_KPI_FILE` is `{"version": 1, "entries": [...]}`, best suggestion first. Each entry holds `industry` (a word of the Showcase File), `useType` (`company-dashboard`, `team-monitoring`, `project`, `personal`, `portfolio` or `other`), `function` (the business function that owns the number), `name`, `unit`, `goodDirection` (`up`, `down`, `range` or empty), `calculated`, `formula`, `source` (`seed` for a suggestion you wrote ahead, `interviews` for one summed from interviews), and the counts `agreed`, `accepted` and `changed`. Round the counts before you write them. An `interviews` entry with `agreed` below 3 is never served. A pipeline key, and a server without a usable file, get an empty list.

## Privacy

The visit log holds the label of the Access Word, the time, the made-up people, a count of pages by area, the duration and a device class. It holds no IP address and no browser string, and it is deleted after 90 days. A network address exists only as a keyed hash in the table of wrong tries, which is cleared after a day. The label is yours: it is what can point at a real person, so you are its controller. Do not put a prospect's full name in a label you could not justify keeping.

Your Installation sends no message to a prospect. A Builder is warned of an end date on the screen and in the command, never by mail.

## Related

- [Running Showcases with a Showcase Key](showcase-service.md): the guide for whoever builds.
- [Writing a Showcase File](showcases.md): the format.
- [Scheduled jobs](jobs.md): the clock that runs the nightly reset.
