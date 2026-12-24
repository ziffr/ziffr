# Running Showcases with a Showcase Key

With a **Showcase Key** you send your Showcase File from your own machine to a Showcase service, which builds it, and you hand your prospect one **Access Word**. Use this when you are a **Showcase Partner** (a consultant, a consulting firm or a member of Ziffr staff) who shows Ziffr with a made-up company. You need no copy of the Ziffr code and no database key.

New to Showcase Files? Read [Writing a Showcase File](showcases.md) first, or let a model write one with the skill described there. This guide starts with a folder that holds a `showcase.json`.

## What you need

- **A Showcase Key** and the address of the service. The key starts with `zsk_` and is shown only once. The operator of the service (Ziffr, for Ziffr's own service) makes it with a [command on the server](#the-operator-makes-a-partner-and-a-first-key). The Partner screen lists keys and ends them; it does not make them.
- **Node.js 20 or newer.**
- **A folder with a Showcase File** that passes `check`.

In the commands below, `showcase` stands for `npx @ziffr/showcase` (the program is also called `ziffr-showcase`). Inside the Ziffr repository it is `pnpm showcase`.

## Save your key

```bash
mkdir -p ~/.ziffr && printf '%s' 'zsk_…your key…' > ~/.ziffr/showcase-key
chmod 600 ~/.ziffr/showcase-key
```

The command refuses a key file that other people can read. It never takes a key from the arguments, never prints it and never puts it in an address. Without a key file it asks for the key and does not show what you type.

## From key to link in five minutes

Say Northwind Trading wants to see Ziffr.

1. Start a folder and check it (no key, no network):

   ```bash
   showcase new northwind
   showcase check northwind
   ```

   Change `showcase.json` to match Northwind and replace every `TODO` in it: `check` does not stop at one, and your prospect would read it. See [the order of work](showcases.md#write-the-file).
2. Ask the service whether everything is ready. Nothing changes:

   ```bash
   showcase doctor northwind --key-file ~/.ziffr/showcase-key
   ```

   One line for each thing a run needs, with a fix for each that is wrong: the server answers, your key works and which scopes it has, your clock is close to the server's, how many Showcases you may have, when yours end, and whether you may make Access Words.
3. Build it:

   ```bash
   showcase run northwind --key-file ~/.ziffr/showcase-key --label "Anna at Northwind"
   ```

`run` does the whole job:

1. Checks the folder on your machine. A mistake stops it before anything is sent.
2. Sends the folder. The service checks it again.
3. Builds, with a progress line. A big file takes minutes.
4. Reads the live Showcase back and compares it with your file.
5. Prints the **Access Word**, once, and a **one-time sign-in link** for each made-up person in each Workspace (at most 20, and fewer while earlier links still wait unused; use `showcase link` for the rest).

The end looks like this:

```text
northwind is ready and ends on 2027-02-09.
Access Word for Managing Partner, shown only now. Write it down; it cannot be shown again:
  abcd-efgh-jkmn-pqrs-tuvw
One-time sign-in links (each works once, for a few minutes):
  Managing Partner (owner, fund): https://showcase.example.com/showcase/enter?t=…
```

Send your prospect the address of the service and the Access Word. A second `run` of the same folder makes no second word; it says that live words exist. Add `--new-word` for another.

| Option of `run` | What it does |
| --- | --- |
| `--name <name>` | The Showcase's name: lower-case letters, digits and hyphens, starting with a letter. Default: the folder's name. |
| `--person <id>` | The made-up person the Access Word opens as. Default: the first one in the file. |
| `--label <text>` | A label for the word in your own list, up to 80 characters. |
| `--days <n>` | How long the word works, 1 to 365 days. Default 30. Never past the Showcase's end. |
| `--new-word` | Make another word even though one exists. |
| `--json` | Print the result for a program. |

The server is `--server <address>` or `ZIFFR_SHOWCASE_SERVER`. Default: `https://showcase.ziffr.net`. Only `https` is accepted, except `localhost`.

## Run one step at a time

| Command | What it does |
| --- | --- |
| `showcase status` | Your Partner, its quota, and the file format and Runner version the server builds. |
| `showcase list` | Your Showcases, their state and end dates. |
| `showcase push <name> <folder>` | Check the folder and store it as the file of `<name>`. A new name makes the Showcase. |
| `showcase apply <name> [<folder>]` | Build or update from the stored file (with a folder, push first). `--dry-run` changes nothing; `--expect-live <version>` refuses if another Version is live. |
| `showcase verify <name>` | Compare the live Showcase with the stored file. Changes nothing. |
| `showcase reset <name>` | Take it down and build it again from the stored file. |
| `showcase teardown <name>` | Take it down and delete it with its stored file. |
| `showcase extend <name> <days>` | Move the end date out by 1 to 60 days. |
| `showcase link <name> <person> [--workspace <slug>]` | A one-time sign-in link for one made-up person. Name the Workspace when the person is in several. |
| `showcase login` | A one-time link to the Partner screen. |

Sending the same file twice changes nothing: the server answers that it is unchanged. A second `apply` while one runs is refused.

## Go back to an older Version, or hold one

Every build is a **Version**. Only the files of the newest ten Versions and of pinned ones are kept.

| Command | What it does |
| --- | --- |
| `showcase versions <name>` | The Versions, newest first, each with where it came from. |
| `showcase diff <name> live previous` | What two Versions (a number, `live`, `previous`) or a folder build differently, in plain words. |
| `showcase rollback <name> <version>` | Apply an older Version again. It becomes a new Version; the old one stays. If its file is gone, it says so and changes nothing. |
| `showcase pin <name> <version>` | Keep a Version (three at most) and **hold** the Showcase: what is live stays, and a newer push is checked and kept, but not built. |
| `showcase unpin <name> <version>`, `showcase unhold <name>` | End the hold and build the newest waiting file once. |

A CI job on your main branch uses `showcase apply-from-git <name> <folder>`. It checks, refuses a commit older than the live one, stores, builds and reads back. In GitHub Actions, check out the whole history (`fetch-depth: 0`), or it cannot put commits in order and refuses. It takes the repository and commit from GitHub or GitLab, or from the `--source-*` options.

## Manage Access Words and visits

A Showcase can have several words, each with a label, an end date and a switch. The visit log shows which word opened a visit.

Use the Partner screen, or the API with a key that has `showcase:words`. Set `$KEY` and replace `<name>`, `<person>` and `<id>`:

```bash
# make a word (the answer holds the word once)
curl -sS -X POST -H "Authorization: Bearer $KEY" -H "Content-Type: application/json" \
  -d '{"person":"<person>","label":"board","days":14}' \
  https://showcase.ziffr.net/api/showcase/v1/showcases/<name>/words

# list the words (label, end date and state, never the word)
curl -sS -H "Authorization: Bearer $KEY" https://showcase.ziffr.net/api/showcase/v1/showcases/<name>/words

# revoke one: its sessions stop on their next request
curl -sS -X DELETE -H "Authorization: Bearer $KEY" https://showcase.ziffr.net/api/showcase/v1/showcases/<name>/words/<id>

# read the visits
curl -sS -H "Authorization: Bearer $KEY" https://showcase.ziffr.net/api/showcase/v1/showcases/<name>/visits
```

Words are stored only as hashes, so nobody can read one back. If you lose a word, make another.

A `reset` (the nightly one too), and a build that rebuilds a Workspace, remove the Access Words that open people of that Workspace. Look at the list afterwards and make a new word where one is gone (`showcase run <folder> --new-word`).

Each visit, newest first, records the word's label, when it opened, the made-up people it used, how often each kind of page was opened (`dashboard`, `deck`, `metric` and so on), how long it lasted, and the kind of device (`phone`, `tablet`, `computer` or `unknown`). It records **no** IP address, browser string or tracker. Visits are deleted after 90 days, or when the Showcase is taken down.

The label is yours, and it is the only thing in the log that can point at a real person. Do not put a prospect's full name in it unless you can justify keeping it.

## Sign in to the Partner screen

The screen at [/showcase/partner](https://showcase.ziffr.net/showcase/partner) needs no password.

1. Run `showcase login --key-file ~/.ziffr/showcase-key`. The key needs all three scopes and must not be limited to one Showcase.
2. Open the printed link. It works once, for ten minutes.
3. Press **Sign in**. The screen stays open for eight hours. **Sign out** ends it earlier.

Do not share the link. What you can do there is described in the user guide chapter [Showcases](../user-guide/24-showcases.md): Access Words, visits, extending, deleting and uploading a Showcase File.

## Update from GitHub Actions without a key

A workflow can update a Showcase with no key stored in GitHub. The job proves who it is with the short token GitHub gives it, and gets a key for that one Showcase that lasts 15 minutes and may only build.

It needs two things from the operator: the Installation setting `ZIFFR_SHOWCASE_OIDC` switched on, and a **Showcase Trust** for the Showcase. The Trust names the repository (by name and number), its owner's number, the branches, the workflow file and, if wanted, a GitHub environment. Ask your operator for one, then add the workflow:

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

`--partner <slug>` (or `ZIFFR_SHOWCASE_PARTNER`) names the Partner where the server hosts several. The token is accepted only when the repository (by its number), the branch, the workflow file and, when the Trust names one, the environment all match. Pull requests from forks never match. A token works once. Any mismatch answers "The token is not accepted."; the reason goes to the Installation's log. Wrong tries count against the caller's network address like wrong keys.

## What a key allows

| Scope | Allows |
| --- | --- |
| `showcase:read` | List, status, check, explain, the list of words, progress of a job. |
| `showcase:build` | Push, apply, verify, reset, teardown, extend and sign-in links. |
| `showcase:words` | Make and revoke Access Words and read visits. |

- A key can be limited to one Showcase.
- It lasts 90 days unless asked otherwise, at most 365. To renew, have a new one made.
- It stops when it expires, is revoked, its person leaves the Partner or the Partner is suspended. A key cannot make keys.
- A wrong key gets one answer, "The key does not work.", whatever the reason. After 20 wrong keys in an hour from one address, every key from there is refused for a while.

## Quotas and expiry

| Limit | Default (the operator can change it) |
| --- | --- |
| Showcases at once | 10 |
| Workspaces in one Showcase | 50 |
| Workspaces in all your Showcases | 100 |
| Uploads an hour | 20 |
| Builds an hour | 20 |
| The folder you send | 5 MB packed, 20 MB unpacked, 2 MB for one file |

The whole service also has a limit on Workspaces for all Partners together (2,000 by default). A refusal names the limit.

A Showcase lasts **60 days**. From seven days before the end, `status` and `list` show a warning, and again at one day. No email is sent, so look there or run `showcase doctor`. `extend` adds 1 to 60 days at a time, to at most 180 days from the start. At the end the service removes the Showcase's Workspaces, people, Access Words, sessions and stored file. Your folder is the original, so one `run` rebuilds it.

Each night, at a quiet hour the operator sets, every live Showcase is built again from its stored file. Visitors' changes are gone and the periods reach today. A Showcase with a visitor in the last ten minutes waits, and after two skips is reset anyway. If the stored file no longer passes the check, the Showcase is left as it is and marked **needs attention**; `status` says why.

## What your prospect sees

1. They open the service's address. The page is headed **Open a Showcase**.
2. They type the Access Word under "Your word" and press **Open**. No account and no email address.
3. They are in the Showcase as the made-up person you chose. A banner says the numbers are made up and who prepared them. The menu with the person's name switches to another made-up person and Workspace, and **Leave the Showcase** ends the visit.

- A session lasts 8 hours and belongs to one Showcase.
- Every wrong, expired or revoked word gets the same answer: "That word does not open anything. Check it and try again." A right word still opens after wrong tries.
- They can change and add things within your file. Changes are gone at the next reset.
- Nothing they do reaches a real person: every address in a Showcase ends in `.invalid`.
- The entry page tells them that a Showcase was opened, when and which pages, not who they are.

## If something goes wrong

| You see | What to do |
| --- | --- |
| The file has mistakes; nothing was sent | Fix the lines `check` printed and run again. |
| The key does not work | Run `showcase doctor`. The key may be expired or revoked, its person gone, or too many wrong keys tried. Ask your operator for a new key. |
| A sentence naming a limit | Tear down a Showcase, or ask your operator for more. |
| No such Showcase | The name is wrong, or it belongs to another Partner. Both answer alike. |
| Built, but the last step did not work | The Showcase stands. Run `run` again with `--new-word`. |
| Needs attention | Fix the folder and `push` it again. |

## The operator makes a Partner and a first key

This part is for whoever runs the service. You need a shell on the server, with the app running and Showcases switched on (`ZIFFR_SHOWCASES`). No sign-in and no SQL is needed. On an Installation with one implicit Partner (the default of [Running a Showcase service yourself](showcase-self-hosted.md)) skip to `key make`.

```bash
# make a Partner and its first Showcase Admin (a person is made for the address if there is none)
docker compose exec app node docker/showcase-admin.mjs partner create acme Acme Consulting --admin anna@acme.example

# make that person's first key; the secret is printed once
docker compose exec app node docker/showcase-admin.mjs key make --partner acme --person anna@acme.example --name "Anna's laptop"
```

Give the `zsk_…` key to the person. It is kept nowhere else. If it is lost, make another.

| Command | What it does |
| --- | --- |
| `partner create <slug> <name…> --admin <address> [--max <n>]` | Make a Partner. The slug is 1 to 12 lower-case letters and digits, starting with a letter. `--max` is how many Showcases it may hold (default 10). |
| `partner list` | Every Partner, its state and Showcases used of allowed. |
| `partner record <slug> on\|off` | Keep proposed against built key numbers for this Partner's builds. Off by default; switch on only when your terms with the Partner say so. |
| `partner suspend <slug>` | Stop the Partner: its keys and Access Words stop working. |
| `partner restore <slug>` | Undo a suspension. |
| `key make --partner <slug> --person <address> --name <name> [--scopes read,build,words] [--days <n>] [--showcase <name>]` | A key for a person who has a role in the Partner. All three scopes and 90 days unless said (1 to 365). |
| `key list <slug>` | Keys by their first characters, with scopes and end date. |
| `key revoke <prefix>` | End a key. The prefix is `zsk_` and 12 characters, as `key list` shows it. |

Every change leaves a line in the Installation's audit as "Showcase operator", with no secret. If the command says the app does not answer, check that Showcases are on and that you run it inside the app container.

## Related

- [Writing a Showcase File](showcases.md): the format, every field and the four examples.
- [Running a Showcase service yourself](showcase-self-hosted.md): for a firm with its own Installation.
- [Showcases](../user-guide/24-showcases.md): the Partner screen.
- [`@ziffr/showcase`](../../packages/showcase/README.md): the package and its commands.
