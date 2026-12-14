# Running a Showcase service yourself

This guide is for a firm that runs its own Ziffr Installation and wants to build [Showcases](showcases.md) on it for its prospects, with the same commands and keys that Ziffr's own Showcase service uses. Ziffr has no key, no account and no view of your Installation, and your Installation never calls Ziffr.

Read [Running Showcases with a Showcase Key](showcase-service.md) first: it says what a Builder does and what a prospect sees. This guide covers what you set up.

Start from [Running Ziffr yourself](self-hosting.md). Everything there applies. This page only adds what a Showcase needs.

## Be clear about who answers for what

You run the Installation, so you answer for it: its server, its updates, its mail, its backups and what is on it. Ziffr gives you the code under its [licence](../../LICENSE); it does not run or watch your Installation.

A Showcase holds only made-up people and numbers, and you show it to a prospect as your own demo of your own work. That is the use the licence allows. Before you rely on it, check the point of [ADR 0009](../adr/0009-no-managed-service-by-others.md): you may set up, configure and support Ziffr for a client who uses it for their own business, but you may not run it for clients as a managed service. A Showcase you build and show yourself is your demo. A Showcase service that you offer to other firms, or an Installation that holds a client's real numbers and that you run for them, is not. If your use is in between, ask before you start.

## Keep it apart from real work

The safe set-up is **an Installation of its own for Showcases**, with no real Workspaces on it. A Showcase builds people and Workspaces on request, and the Installation's Admins can see all of it. Do not mix that with the real numbers of your clients or your own company.

Showcases can be switched on beside real Workspaces, and the code allows it. We do not recommend it.

Set `ZIFFR_SHOWCASE_ONLY` to `1` (or `true` or `yes`) on that Installation ([ADR 0021](../adr/0021-showcases-run-on-a-showcase-only-installation.md)). It then holds Showcases and nothing else:

- Nobody signs up and there is no trial. `docker/init.mjs` turns sign-up in Auth off.
- No Workspace is made except by the Showcase Runner.
- Every message stays in the Outbox, and nothing calls an address outside, not even a name lookup.
- `docker/init.mjs` stops at start with a plain error if `ZIFFR_SMTP_URL`, any `SUPABASE_AUTH_EXTERNAL_*` sign-in provider or the Usage Feed keys (`ZIFFR_USAGE_KEY`, `ZIFFR_USAGE_FEED_KEY`) are set. Remove them.

It is a setting of the app's environment (see [Running Ziffr yourself](self-hosting.md)), not an Installation setting like the ones below. You should still keep the rest apart yourself:

- A separate server, database and domain, so a session cookie of a Showcase can never be sent to a real app and the real app's cookies never reach it.
- Block outgoing connections from the server at your firewall, except what you need.
- Offer no sign-up to the public.
- Pin it to a release and update it when you choose, so a demo does not change in the middle of a meeting. The Showcase File's format is checked on the server, so a new release may refuse a file that passed before.

## The settings

A Showcase setting is a name and a value in the Installation settings table. These names are not environment variables, and they have no place on the settings page yet. Set one in your database's SQL editor:

```sql
insert into installation_settings (name, value)
values ('ZIFFR_SHOWCASES', 'true')
on conflict (name) do update set value = excluded.value;
```

A switch is on for `true`, `1` or `yes`, and off otherwise. A value that cannot be read is an error, never "on".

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
| `ZIFFR_SHOWCASE_WRONG_WORDS_PER_HOUR` | The same for wrong Access Words typed on the front page. | `10` |
| `ZIFFR_SHOWCASE_WORK_BITS` | Switches on a small puzzle on the front page, from 1 to 22. The larger the number, the longer a visitor's browser works before it may try a word. Raise it when somebody guesses words in bulk. | `0` (off) |
| `ZIFFR_SHOWCASE_MAX_WORKSPACES_TOTAL` | The most Workspaces all Showcases together may hold. | `2000` |

The file of `ZIFFR_SHOWCASE_KPI_FILE` is `{"version": 1, "entries": [...]}`, best suggestion first. Each entry holds `industry` (a word of the Showcase File), `useType` (`company-dashboard`, `team-monitoring`, `project`, `personal`, `portfolio` or `other`), `function` (the business function that owns the number), `name`, `unit`, `goodDirection` (`up`, `down`, `range` or empty), `calculated`, `formula`, `source` (`seed` for a suggestion you wrote ahead, `interviews` for one summed from interviews), and the counts `agreed`, `accepted` and `changed`. Round the counts before you write them. An `interviews` entry with `agreed` below 3 is never served. A pipeline key, and a server without a usable file, get an empty list.

The nightly reset needs the clock, the same one that calls every other [scheduled job](jobs.md). The Docker set-up has it. If you use your own Supabase project, set the [jobs](jobs.md) up first.

## One Partner: yourself

Without `ZIFFR_SHOWCASE_PARTNERS`, the Installation has **one implicit Partner**, called "This Installation", which may hold up to 100 Showcases at once. There are no Partner tables to manage. An Installation Admin acts as this Partner's Showcase Admin and Builder, and the commands point at your own address:

```bash
export ZIFFR_SHOWCASE_SERVER=https://showcase.your-firm.example
showcase doctor --key-file ~/.ziffr/showcase-key
```

The server address must be `https` (plain `http` is only accepted for `localhost`), so put the Installation behind TLS, as [Running Ziffr yourself](self-hosting.md) describes.

No screen makes a Showcase Key. Whoever runs the Installation makes the first one with a command on the server. The person it is for must be an Installation Admin of this Installation:

```bash
docker compose exec app node docker/showcase-admin.mjs key make --person you@your-firm.example --name "my laptop"
```

The key is printed once and kept nowhere, so copy it at once. It has all three scopes and lasts 90 days unless you add `--scopes`, `--days` or `--showcase`. `key list` and `key revoke <prefix>` show and end keys; the full list of subcommands is in [Running Showcases with a Showcase Key](showcase-service.md#the-operator-makes-a-partner-and-a-first-key). With that key, `showcase login` prints a one-time sign-in link to the Partner screen at `/showcase/partner`, where you can also upload a Showcase File and see your Showcases. Do not share keys: one per person, and one per named purpose if a script uses it.

Do not turn on `ZIFFR_SHOWCASE_PARTNERS` unless you intend to host Showcases for other firms. That is the managed service ADR 0009 does not allow you.

## Switch it on

1. Run Ziffr as in [Running Ziffr yourself](self-hosting.md), on its own server and domain.
2. Set `ZIFFR_SHOWCASES` to `true`, and `ZIFFR_SHOWCASE_API` to `true`. Set the reset hour and time zone that suit you.
3. Make a Showcase Key with the command above. Check the whole way with `showcase doctor --key-file …`: it names each failure with its fix.
4. Run `showcase run <folder>` for a folder that passes `check`. It ends with an Access Word and a sign-in link.
5. Open the front page of your Installation at `/showcase`, type the word, and look around as your prospect would.

What the visit log records, how long it keeps it, and the expiry and quotas of Showcases are the same as in [Running Showcases with a Showcase Key](showcase-service.md). The quotas of the single implicit Partner are its defaults, and the operator can change them in the database.

## Privacy

The visit log holds the label of the Access Word, the time, the made-up people, a count of pages by area, the duration and a device class. It holds no IP address and no browser string, and it is deleted after 90 days. A network address exists only as a keyed hash in the table of wrong tries, which is cleared after a day. The label is yours: it is what can point at a real person, so you are its controller. Do not put a prospect's full name in a label you could not justify keeping.

Your Installation sends no message to a prospect. A Builder is warned of an end date on the screen and in the command, never by mail.

## Related

- [Running Showcases with a Showcase Key](showcase-service.md): the Builder's guide.
- [Writing a Showcase File](showcases.md): the format.
- [Scheduled jobs](jobs.md): the clock that runs the nightly reset.
- [ADR 0021](../adr/0021-showcases-run-on-a-showcase-only-installation.md): why a Showcase service gets an Installation of its own.
