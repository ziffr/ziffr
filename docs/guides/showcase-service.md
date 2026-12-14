# Running Showcases with a Showcase Key

This guide is for a **Showcase Partner**: a consultant, a consulting firm or a member of Ziffr staff who shows Ziffr to a prospect with a made-up company. You write a Showcase File on your own machine, send it to a Showcase service with a **Showcase Key**, and hand your prospect one **Access Word**. You need no copy of the Ziffr code and no database key.

If you have never seen a Showcase File, read [Writing a Showcase File](showcases.md) first, or let a model write it with the skill described there. This guide starts where you have a folder with a `showcase.json` in it.

## What you need

- **A Showcase Key** and the address of the Showcase service. The key starts with `zsk_`. It is shown once, when it is made, so keep it safe. The operator of the service (for Ziffr's own service, Ziffr) makes it for you with a command on the server (see [The operator makes a Partner and a first key](#the-operator-makes-a-partner-and-a-first-key)) and gives it to you once. The Partner screen (below) lists your keys and can end one, but does not make one.
- **Node.js 20 or newer** on your machine.
- **A folder with a Showcase File** that passes `check` (see below).

Put the key in a file that only you can read:

```bash
mkdir -p ~/.ziffr && printf '%s' 'zsk_…your key…' > ~/.ziffr/showcase-key
chmod 600 ~/.ziffr/showcase-key
```

The command refuses a key file that other people can read. It never takes the key from the arguments, never prints it and never puts it in an address. If you give no file, it asks you for the key without showing it.

## Make a folder, check it, run it

The commands come from the `@ziffr/showcase` package (`ziffr-showcase`). In the examples below, `showcase` stands for that command; inside the Ziffr repository it is `pnpm showcase`.

```bash
showcase new acme                   # a folder that already passes check, with a brief.md and a .gitignore
showcase check acme                 # every mistake at once, with its line; no key, no network
showcase doctor acme --key-file ~/.ziffr/showcase-key
showcase run acme --key-file ~/.ziffr/showcase-key
```

`showcase new` writes a folder to start from and a `.gitignore` that keeps keys and Access Words out of git. Write your file in it, with the [interview and the order of work](showcases.md) in the format guide.

`showcase doctor` changes nothing. It prints one line for each thing a run needs, and for each one that is wrong it prints the fix: whether the server answers, whether your key works and which scopes it has, whether your clock is close enough to the server's, how many Showcases your quota allows, when your Showcases end, and whether your key may make Access Words.

`showcase run` does the whole job in one command:

1. It checks the folder on your machine. A mistake stops it before anything is sent.
2. It sends the folder to the service, which checks it again. The service never trusts your check.
3. It builds the Showcase and shows a progress line while it waits. A big file builds one Workspace at a time, so it takes minutes, not seconds.
4. It reads the live Showcase back and compares it with your file, item by item.
5. It prints the **Access Word**, once, and a **one-time sign-in link** for every made-up person in each Workspace they belong to (at most 20 links; for the rest use `showcase link`). The link opens a page with one button, and only the button uses it.

The result looks like this:

```text
acme is ready and ends on 2027-02-09.
Access Word for Anna Weber, shown only now. Write it down; it cannot be shown again:
  abcd-efgh-jkmn-pqrs-tuvw
One-time sign-in links (each works once, for a few minutes):
  Anna Weber (Owner, Acme Holding): https://showcase.example.com/showcase/enter?t=…
```

Send your prospect the address of the service and the Access Word. The word is shown only when it is made. A second `run` of the same folder does not make a second word; it says that live words exist. Ask for another with `--new-word`.

Useful options of `run`:

| Option | What it does |
| --- | --- |
| `--name <name>` | The Showcase's name: lower-case letters, digits and hyphens, starting with a letter. Default: the folder's name. |
| `--person <id>` | Which made-up person of your file the Access Word opens as. Default: the first person written out. |
| `--label <text>` | A label for the word, for your own list (for example "Anna at Orion"). Up to 80 characters. |
| `--days <n>` | How long the word works, 1 to 365 days. The default is 30. It never works past the Showcase's end. |
| `--new-word` | Make another word even though one exists. |
| `--json` | Print the result for a program. |

The server's address is `--server <address>` or `ZIFFR_SHOWCASE_SERVER`. The default is `https://showcase.ziffr.net`. Only an `https` address is used, apart from this machine (`localhost`).

## The steps one at a time

`run` is a wrapper. When you want a step alone:

| Command | What it does |
| --- | --- |
| `showcase status` | Your Partner, its quota, and which file format and Runner version the server builds. |
| `showcase list` | Your Showcases, their state and when each ends. |
| `showcase push <name> <folder>` | Check the folder and store it as the file of `<name>`. The Showcase is made if it is new. |
| `showcase apply <name> [<folder>]` | Build or bring up to date from the stored file (push first when you give a folder). |
| `showcase versions <name>` | The Versions, newest first, each with where it came from. |
| `showcase diff <name> <a> <b>` | What two Versions (a number, `live`, `previous`) or a folder build differently, in plain words. |
| `showcase apply-from-git <name> <folder>` | For a CI job on the main branch: check, refuse an older commit than the live one, store, apply, wait and read back. Reads the repository and commit from GitHub or GitLab, or from `--source-*`. |
| `showcase verify <name>` | Read the live Showcase back against the stored file. Changes nothing. |
| `showcase reset <name>` | Take it down and build it again from the stored file. |
| `showcase teardown <name>` | Take it down and delete it with its stored file. |
| `showcase extend <name> <days>` | Move its end date out by 1 to 60 days. |
| `showcase link <name> <person> [--workspace <slug>]` | A one-time sign-in link for one made-up person. Name the Workspace when the person is in several. |
| `showcase login` | A one-time sign-in link for the Partner screen (see below). |

Sending the same file twice changes nothing: the server compares a fingerprint of the file and answers that it is unchanged. A second `apply` while one is running is refused.

## What the key allows

A key has one or more **scopes**:

| Scope | Allows |
| --- | --- |
| `showcase:read` | List, status, check, explain, the list of words, progress of a job. |
| `showcase:build` | Push, apply, verify, reset, teardown, extend and sign-in links. |
| `showcase:words` | Make and revoke Access Words and read the visit log. |

A key can be limited to one Showcase. It lasts 90 days unless asked otherwise, at most 365. To renew, make a new key. It stops working when it expires, is revoked, when its person leaves the Partner and when the Partner is suspended. A key cannot make other keys. Keys made by a GitHub workflow (above) last 15 minutes and are not counted as keys of the Partner.

A key that does not work gets one answer ("The key does not work.") whatever the reason, so it cannot be used to find out which keys exist. After 20 wrong keys in an hour from one network address, every key from that address is refused for a while.

## Update from GitHub Actions without a key

A workflow can update a linked Showcase without any key stored in GitHub. The Showcase needs a Showcase Trust (see the Trust commands above), and the Installation setting `ZIFFR_SHOWCASE_OIDC` must be on. The job proves who it is with the short token GitHub gives it; the server checks it against the Trust and hands back a key that lasts 15 minutes, for that one Showcase, with `showcase:build` only.

```yaml
name: showcase
on:
  push:
    branches: [main]
permissions:
  id-token: write   # lets the job ask GitHub for its token
  contents: read
jobs:
  push:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npx @ziffr/showcase push fund ./showcase --oidc --partner your-partner
        env:
          ZIFFR_SHOWCASE_SERVER: https://showcase.example.com
```

`--partner <slug>` (or the variable `ZIFFR_SHOWCASE_PARTNER`) names the Partner where the server hosts several; leave it out on a single-Partner Installation. The token is accepted only when all of these match the Trust: the repository by its number (a renamed repository still works, a new repository with the old name does not), the branch it runs on, this exact workflow file on a trusted branch, and, when the Trust names one, the environment. Pull requests and forks never match. A token works once, and so does one workflow run. Anything that does not match gets the same answer ("The token is not accepted."); the reason (which claim) is written to the Installation log, never sent back. Wrong tries count against the caller's network address like wrong keys; GitHub-hosted runners share outgoing addresses, so failed exchanges from other people on the same address share that limit with yours. The only thing the server fetches from outside is GitHub's public signing keys, from one fixed address, kept for an hour; when GitHub cannot be reached, the exchange refuses.

## The quotas

These are the defaults. The operator can change them for a Partner.

| Limit | Default |
| --- | --- |
| Showcases at once | 10 |
| Workspaces in one Showcase | 50 |
| Workspaces in all your Showcases together | 100 |
| Uploads an hour | 20 |
| Builds an hour | 20 |
| The folder you send | 5 MB packed, 20 MB unpacked, 2 MB for one file |

The whole service also has a limit on the Workspaces of all Partners together, 2,000 unless the operator sets another number. A file that is within the format but over a quota is refused with a sentence that names the limit. `showcase status` shows how many Showcases you use of how many you may have.

## Expiry

A Showcase lasts **60 days** from its start. From seven days before the end, `status` and `list` carry a warning line, and one again at one day. The service sends no email, so look at those lines, or run `showcase doctor`, which lists the end dates.

`showcase extend <name> <days>` adds 1 to 60 days each time, and a Showcase never lives longer than 180 days from its start. At the end, the service takes the Showcase down: its Workspaces, people, Access Words, sessions and stored file. Your own folder is the original, so a rebuild is one `run`.

## The nightly reset

Each night, at a quiet hour that the operator sets, the service builds every live Showcase again from its stored file. Whatever visitors changed is gone, and the periods reach today again. A Showcase with a visitor in the last ten minutes is moved to the end of the line, and after two such skips it is reset anyway.

If the stored file no longer passes the check (the format moved on), the live Showcase is left as it is and marked **needs attention**. `status` says why. A new release never silently empties a demo.

## What a prospect sees and can do

Your prospect opens the service's address and types the Access Word. No account, no email address, no sign-up.

- They land in the Showcase as the made-up person you chose, and can move between the made-up people and Workspaces of your file.
- The session lasts 8 hours, belongs to one Showcase and is not renewed.
- Every wrong word, expired word, revoked word, suspended Partner or ended Showcase gets the same answer, "That word does not open anything", so nobody can tell which Showcases exist. After a few wrong tries from one network address, the page makes the visitor wait.
- They can read, and change and add values, Metrics, Dashboards, Decks and so on, within the limits of your file. What they change is gone at the next reset.
- They cannot reach any Workspace outside your Showcase, and nothing they do reaches a real person: every address in a Showcase ends in `.invalid`.

You can end one visit without ending others. Revoke the word that opened it: the sessions it made stop on their next request.

## The Access Words of a Showcase

A Showcase can have several words, each with a label, its own end date and a switch. The visit log shows which word opened a visit, so you know who looked.

With the key's `showcase:words` scope, the service's address and `$KEY` as the key (replace `<name>` and `<person>`):

```bash
# make another word (the answer holds the word once)
curl -sS -X POST -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"person":"<person>","label":"board","days":14}' \
  https://showcase.ziffr.net/api/showcase/v1/showcases/<name>/words

# list the words (never shows a word, only its label, end date and state)
curl -sS -H "Authorization: Bearer $KEY" https://showcase.ziffr.net/api/showcase/v1/showcases/<name>/words

# revoke one
curl -sS -X DELETE -H "Authorization: Bearer $KEY" https://showcase.ziffr.net/api/showcase/v1/showcases/<name>/words/<id>
```

Words are stored only as hashes, so nobody, not even the operator, can read one back. If you lose a word, make another.

## The visit log

```bash
curl -sS -H "Authorization: Bearer $KEY" https://showcase.ziffr.net/api/showcase/v1/showcases/<name>/visits
```

Your key needs `showcase:words`. The answer lists the visits, newest first. For each visit it holds:

- the label of the word that opened it,
- when it opened,
- the made-up person it started as and the made-up people it moved to,
- how many times each kind of page was opened (`dashboard`, `deck`, `metric` and so on, a count, not a trail of addresses),
- how long it lasted, from the first to the last request,
- a device class, `phone` or `desktop`.

It records **no** IP address, **no** browser string and no tracker. Visits are deleted 90 days after they happen, or when the Showcase is taken down, whichever comes first. The entry page tells your prospect that a Showcase was opened, when and which pages, not who they are.

The label is yours, and so is the duty that goes with it: it is the only thing in the log that can point at a real person. Do not put a prospect's full name in a label that you could not justify keeping.

## If something goes wrong

Every error comes with a sentence and a fix; none shows a path on the server or a database message. The common ones:

| You see | What to do |
| --- | --- |
| The file has mistakes; nothing was sent | Fix the lines `check` printed and run again. |
| The key does not work | Look at `showcase doctor`. The key may be expired or revoked, the person may have left, or you may have sent too many wrong keys. Ask your operator for a new key. |
| A quota sentence naming a limit | Tear down a Showcase you no longer need, or ask your operator for more. |
| The service answers that it has no such Showcase | The name is wrong, or the Showcase belongs to another Partner. Both look the same on purpose. |
| The Showcase is built, but the last step did not work | The Showcase stands. Run the same `run` again with `--new-word`. |
| Needs attention | The stored file no longer passes the service's check. Fix the folder and `push` it again. |

## The operator makes a Partner and a first key

This part is for whoever runs the service. You need a shell on the server, with the app running and Showcases switched on (`ZIFFR_SHOWCASES`). The command calls the app from inside its container with the job secret the app already holds, so it needs no sign-in and no SQL. It keeps no key of its own. On an Installation of one implicit Partner (the default of [Running a Showcase service yourself](showcase-self-hosted.md)) there is no Partner to make; skip to `key make`.

```bash
# make a Partner, with its first Showcase Admin (a person is made for the address if there is none)
docker compose exec app node docker/showcase-admin.mjs partner create acme Acme Consulting --admin anna@acme.example

# make that person's first Showcase Key; the secret is printed once
docker compose exec app node docker/showcase-admin.mjs key make --partner acme --person anna@acme.example --name "Anna's laptop"
```

Give the printed `zsk_…` key to the person. It is shown once and kept nowhere, not in a file and not in a log. If it is lost, make another.

| Command | What it does |
| --- | --- |
| `partner create <slug> <name…> --admin <address> [--max <n>]` | Make a Partner. The slug is 1 to 12 lower-case letters and digits, starting with a letter. `--max` is how many Showcases it may hold at once (default 10). |
| `partner list` | Every Partner with its state and how many Showcases it uses of how many it may have. |
| `partner record <slug> on\|off` | Keep proposed against built key numbers for this Partner's builds. Off until you switch it on; do so only when your terms with the Partner say so. |
| `partner suspend <slug>` | Stop the Partner: its keys and Access Words stop working until you restore it. |
| `partner restore <slug>` | Undo a suspension. |
| `key make --partner <slug> --person <address> --name <name> [--scopes read,build,words] [--days <n>] [--showcase <name>]` | Make a key for one person of the Partner. By default it has all three scopes and lasts 90 days (1 to 365). `--showcase` limits it to one Showcase. |
| `key list <slug>` | The Partner's keys by their first characters, with scopes and end date. Never a secret. |
| `key revoke <prefix>` | End a key. Give its prefix as `key list` shows it (`zsk_` and 12 characters), never the whole key. |

A key is made for a person who already has a role in the Partner, such as the first Admin you named with `--admin`. Someone with no role gets no key. Every change leaves a line in the Installation's audit as "Showcase operator", with no secret in it. A failure prints a plain sentence. If the command says the app does not answer, check that Showcases are switched on and that you run it inside the app container.

## The Partner screen

Besides the command, you can look at your Showcases on a page of the service, `/showcase/partner`. It shows each Showcase with the days it has left, its Access Words and visits, and the keys of the Partner by their first characters (never the secret). You can extend a Showcase by 30 days, delete one that is taken down, make or revoke an Access Word (the word is shown once) and revoke a key. A Showcase Admin also sees the Partner's people; a Showcase Builder sees only their own keys.

### Signing in

The page takes no password. Ask for a one-time sign-in link with your key, which needs all three scopes and must not be limited to one Showcase:

```bash
showcase login --key-file ~/.ziffr/showcase-key
```

It prints a link. The link works once and for ten minutes. Opening it only shows a button; pressing the button signs you in, and the screen then stays open for eight hours. Press "Sign out" on the screen to end it earlier. Do not share the link.

### Uploading a Showcase File in the browser

On the Partner screen, "Upload a Showcase File" opens a page where you choose one of your Showcases and a file: a zip of your folder or a JSON bundle. The page offers two buttons:

- **Check only** reads the file and changes nothing. If it has mistakes, each one is listed with its place in the file and what is allowed there; if there are many, the list ends with how many more there are.
- **Check and build** checks, then stores the file and builds the Showcase, and follows the build until it is done. When it is done, a link opens that Showcase's words and visits.

The upload page takes files up to 3.9 MB. For a bigger file (up to 5 MB packed), use the `showcase` command. The page only changes a Showcase that already exists; to make a new Showcase, use `showcase run` or `showcase push` once.

### What is not there

- No screen makes a key. The operator makes the first key with the command above. A key cannot make other keys.
- The Partner screen does not make or change Partners. That is the operator's command.
- The service sends no email: not the key, not the sign-in link, not a warning of an end date.

## Related

- [Writing a Showcase File](showcases.md): the format, every field and the four examples.
- [Running a Showcase service yourself](showcase-self-hosted.md): for a firm that runs its own Installation.
- [`@ziffr/showcase`](../../packages/showcase/README.md): the package and its commands.
