# For Starter Kit creators

This is the short version for people who make Starter Kits to share or publish. [Writing a Starter Kit](packs.md) has the full format.

## Make the file

The easiest way is **Packs → Export as Pack…**: pick what goes in, name the Starter Kit, choose an **Author** (it starts as your name; use your company's if the Starter Kit is theirs) and download it. The file holds descriptions and layouts, never a value or a person.

An export writes no roles or lists. To have someone approve a number, or to make it once per shop, see [Add a role to a Starter Kit file](add-a-role.md).

## Explain it

Say **where each number comes from** (`comesFrom`): a person types it, another system sends it, or it is set once as a target. Ziffr shows it before installing, and the Marketplace lists a Starter Kit only when every number that takes values has it; [the format](packs.md#where-each-number-comes-from) says how.

A Starter Kit may carry a **Pack Guide**: what it is for, what you need, the first steps, each part and common questions, as headings, paragraphs, lists and bold words, written in the file's `guide` (format `ziffr.pack/2`). No links, images, HTML or code. Ziffr checks it and shows it in the preview before installing and in Help afterwards; [the format](packs.md#the-starter-kit-guide) says how to write one.

## Your logo

A Starter Kit may bring **one logo**, shown with the author's name on the Starter Kits page and the Marketplace.

- **Formats:** PNG, JPEG or plain SVG, as a base64 data address in the manifest's `logo`.
- **Plan:** at most 128,000 bytes and 512 pixels on each side. A mark does not need more, and the Marketplace lists many Starter Kits at once.
- **Plain SVG:** no script, event handlers, links, styles, entities, foreign content or `<!DOCTYPE>`. Ziffr reads the SVG strictly and writes it out again; that written-out form is what is kept and shown.
- **Export as Pack** lets you take the logo of one of your Themes or upload a picture. Themes that use that logo carry `"logo": "pack"`; a Theme with another logo keeps it out of the file, since a Starter Kit has one logo.
- **It stays yours.** A Starter Kit's license covers its contents, not your trademark. Put in only a logo you may share; someone else's logo in a Starter Kit is a reason to take it down from the Marketplace.
- A Starter Kit with a logo needs a Ziffr that knows the field: `ziffr` in the manifest says which, and Export as Starter Kit sets it.

## Check it before you share it

Ziffr checks every file you upload and names the line of anything it refuses. To check a file on your own computer, you need a copy of [Ziffr's code](https://github.com/ziffr/ziffr), since the check command is not on npm:

```sh skip="needs a copy of Ziffr's code and a Pack file of your own"
pnpm install
pnpm --filter @ziffr/pack build
node packages/pack/dist/cli.js check my.pack.json
```

This runs the very same checks Ziffr runs when someone installs the Starter Kit, logo included. Add `--ziffr 0.21.0` to also check that the Starter Kit installs on that Ziffr.

## Then

Share the file. Publishing on the Marketplace is not open to other people yet. Whoever installs an uploaded file is told that nobody vouches for it; a signed one says the Marketplace does.
