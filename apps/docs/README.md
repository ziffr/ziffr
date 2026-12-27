# @ziffr/docs

The docs site (docs.ziffr.net), built with [Starlight](https://starlight.astro.build) from the docs that already live in this repository. Nothing is copied by hand: `scripts/sync.mjs` reads `docs/user-guide`, `docs/guides`, `docs/automations`, the brand guide (`docs/brand`, with the colour values and contrast checks that `@ziffr/design-tokens` generates), the package READMEs and the contributing files on every build, adds titles, and turns relative links into site links (or GitHub links for source files). `scripts/openapi.mjs` writes the OpenAPI document that the API reference renders.

```sh skip="builds the docs site"
pnpm --filter @ziffr/docs dev      # sync, then a live site on http://localhost:4321
pnpm --filter @ziffr/docs build    # sync and build into apps/docs/dist; broken internal links fail it
```

A new file in one of those folders needs a line in the page tables of `scripts/sync.mjs` to appear (user guide chapters and automation templates are picked up by their folder), and a place in one of the sidebar sets listed there, one per reader (spec 0137). The build stops when a page is in no set. A page's address is its section and slug; regrouping the sidebar does not change it, and a change of address needs a redirect in `astro.config.mjs`. `DOCS_CHANNEL=next` builds the "next" view (main); `.github/workflows/docs.yml` deploys both channels to Cloudflare Pages.

## Fix the live docs without a release

docs.ziffr.net shows the newest release, so a correction on `main` waits for the next one. To publish it now, put it on the branch `docs-live`, which starts at the newest release tag and may change documentation only (Markdown and png, jpg or webp pictures under `docs/`, the root Markdown files and the package READMEs). The guide inside the app still changes only with a release.

```sh skip="changes the live docs site"
git fetch origin --tags
git switch -C docs-live v0.46.0          # the newest tag; if docs-live already holds it: git switch docs-live
# edit the file, or copy one from main: git checkout origin/main -- docs/guides/api.md
git commit -am "Docs: what was wrong"
git diff v0.46.0 HEAD                    # read all of it: this is what goes live
git push --force-with-lease origin docs-live
gh workflow run docs.yml --ref main -f docs_commit="$(git rev-parse HEAD)"
```

Fix it on `main` as well, or the next release brings the mistake back. Copy a whole file from `main` only when it describes nothing that is not released yet. Only the repository owner can start the publish, you give it the exact commit, and it stops if anything but documentation differs from the release. Do not publish a fix while a release is running: it can cancel the release's own docs run (run `docs.yml` again with the new tag if it did). Running the tag again also replaces a published fix.
