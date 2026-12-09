# @ziffr/showcase

The Showcase File: the format `ziffr.showcase/1`, its JSON Schema, its check and its plain-language summary. MIT licensed.

A Showcase is a made-up Organisation (Workspaces, people, Metrics with generated numbers, Dashboards, Decks, Offers, Themes) described in a folder with a `showcase.json`. The file holds no code and no secrets. This package only reads and checks it; it builds nothing.

```bash
pnpm showcase check docs/guides/examples/showcases/fund      # every mistake at once, with its line
pnpm showcase check <folder> --json                           # the same for a program
pnpm showcase vocabulary                                      # every closed list the file may use
pnpm showcase explain <folder>                                # what it builds, and the connections only a person can make
pnpm showcase apply <folder> --as <admin email> [--id <id>]   # build or update it (Installation Admin; needs ZIFFR_SHOWCASES on)
pnpm showcase reset <folder> --as <admin email> [--id <id>]   # teardown, then apply
pnpm showcase teardown <folder> --as <admin email> [--id <id>] # delete only what carries this Showcase mark
```

- The neutral example is `docs/guides/examples/showcases/fund/` (a brief and a file, written with a loop).
- The JSON Schema is `schema/showcase.schema.json`, generated from the types (`pnpm --filter @ziffr/showcase generate`); a test fails when it drifts.
- Rules: bounded sizes, `.invalid` addresses only, a logo of PNG or JPEG up to 150 KB, no secrets, at most 50 Workspaces.
