# @ziffr/showcase

The Showcase File: the format `ziffr.showcase/1`, its JSON Schema, its check and its plain-language summary. MIT licensed.

A Showcase is a made-up Organisation (Workspaces, people, Metrics with generated numbers, Dashboards, Decks, Offers, Themes) described in a folder with a `showcase.json`. The file holds no code and no secrets. This package only reads and checks it; it builds nothing.

```bash
pnpm showcase check docs/guides/examples/showcases/fund      # every mistake at once, with its line
pnpm showcase check <folder> --json                           # the same for a program
pnpm showcase new <folder> [--from fund|kestrel-precision|boreal-chemicals|alpenflug-rescue]   # a folder to start from: brief, file with a header comment and a meta block, logo
pnpm showcase run <folder> --as <admin email> [--id <id>]     # the drafting loop: check, build, read back, print a visit link for each made-up person; no browser
pnpm showcase gate <folder> --as <admin email> [--id <id>]    # the last step before sharing: run, then the browser check of the built app (exit 1 on any difference)
pnpm showcase doctor                                          # why a run would not start: facts only, never a key
pnpm showcase repo check [<root>] [--json|--format github]   # ziffr-showcase.yml at the repository root: folders exist, ids short and unique, no secret
pnpm showcase vocabulary                                      # every closed list the file may use
pnpm showcase explain <folder> [--json]                  # what it builds, and the connections only a person can make; --json is the structured plan
pnpm showcase diff <folder> <folder>                      # what two folders build differently, in plain words; offline
pnpm showcase apply <folder> --as <admin email> [--id <id>]   # build or update it (Installation Admin; needs ZIFFR_SHOWCASES on)
pnpm showcase reset <folder> --as <admin email> [--id <id>]   # teardown, then apply
pnpm showcase verify <folder> --as <admin email> [--id <id>] [--json] [--today <YYYY-MM-DD>]   # read the live Showcase back and compare it with the file, item by item; changes nothing, exit 1 on any difference (apply and reset end with it)
pnpm showcase teardown <folder> --as <admin email> [--id <id>] # delete only what carries this Showcase mark
```

<<<<<<< HEAD
- With a Showcase Key against a Showcase service (no database on your machine): `showcase status`, `list`, `push <name> <folder>`, `apply <name> [<folder>]` (`--dry-run` says what it would do and changes nothing; `--expect-live <n|none>` refuses unless Version n is live; `--source <owner/name>@<commit>` states where the file came from), `verify <name>`, `reset <name>`, `teardown <name>`, `extend <name> <days>` and `link <name> <person>`, and three wrappers: `run <folder>` (check, store, build, read back, then print the Access Word once and a one-time sign-in link for the first made-up person of each Workspace; `--name`, `--person`, `--label`, `--days`, `--new-word`; a second run does not make a second word unless asked), `doctor [<folder>]` (the key, the server and its format, the clock, the quota, the end dates and the scope for Access Words, one line each with its fix; it changes nothing) and `new <folder>` (a folder that already passes `check`, with a `brief.md` and a `.gitignore` that keeps keys and words out of git). The server is `--server <address>` or `ZIFFR_SHOWCASE_SERVER` (default `https://showcase.ziffr.net`). The key comes from `--key-file <file>` (the file must be mode 0600), `ZIFFR_SHOWCASE_KEY_FILE`, `ZIFFR_SHOWCASE_KEY` or a prompt, never from the arguments, and is never printed. A build shows a progress line. `--local` keeps the old mode that builds on this machine.
=======
- With a Showcase Key against a Showcase service (no database on your machine): `showcase status`, `list`, `push <name> <folder>`, `apply <name> [<folder>]`, `verify <name>`, `reset <name>`, `teardown <name>`, `extend <name> <days>`, `link <name> <person>` and `login` (a link that works once, for ten minutes, that opens the Partner screen at `/showcase/partner` as the person your Key stands for; the Key needs every scope and no limit to one Showcase), and three wrappers: `run <folder>` (check, store, build, read back, then print the Access Word once and a one-time sign-in link for the first made-up person of each Workspace; `--name`, `--person`, `--label`, `--days`, `--new-word`; a second run does not make a second word unless asked), `doctor [<folder>]` (the key, the server and its format, the clock, the quota, the end dates and the scope for Access Words, one line each with its fix; it changes nothing) and `new <folder>` (a folder that already passes `check`, with a `brief.md` and a `.gitignore` that keeps keys and words out of git). The server is `--server <address>` or `ZIFFR_SHOWCASE_SERVER` (default `https://showcase.ziffr.net`). The key comes from `--key-file <file>` (the file must be mode 0600), `ZIFFR_SHOWCASE_KEY_FILE`, `ZIFFR_SHOWCASE_KEY` or a prompt, never from the arguments, and is never printed. A build shows a progress line. `--local` keeps the old mode that builds on this machine.
>>>>>>> origin/main
- A Claude skill (`skill/showcase-file/SKILL.md`, generated) and an offline MCP server (`ziffr-showcase-mcp`: `showcase_check`, `showcase_vocabulary`, `showcase_explain`; no key, no network, builds nothing) let a model write and check a file; see the guide's last chapter.
- Running Showcases with a Showcase Key, from key to link: `docs/guides/showcase-service.md`. Running a service of your own: `docs/guides/showcase-self-hosted.md`.
- The guide to writing a file, with every field, is `docs/guides/showcases.md`. A file may hold `//` and `/* */` comments and a `meta` block (name, version, author, licence); the files you write are yours, only the format and tools are MIT.
- The neutral example is `docs/guides/examples/showcases/fund/` (a brief and a file, written with a loop).
- The JSON Schema is `schema/showcase.schema.json`, generated from the types (`pnpm --filter @ziffr/showcase generate`); a test fails when it drifts.
- Owners and Shares: a Metric (and a Dashboard or Deck) may name an `owner` (a person of the Workspace), and a Workspace may list `shares` (to a person or a Group, viewer or editor). When the file says nothing, the first Owner or Admin person of the Workspace owns everything and everything is shared as viewer with every other person of the file (Guests too), so each made-up person sees their Workspace's numbers. `shares: []` shares nothing. The check refuses an unknown person or Group, a second owner and a Share to the owner. Dashboard and Deck owners are accepted but not built yet (the core has no hand-over for them).
- Rules: bounded sizes, `.invalid` addresses only, a logo of PNG or JPEG up to 150 KB, no secrets, at most 50 Workspaces.
