# Making your own Theme

A **Theme** is the look of everything that shows numbers: colours for text, surfaces, data, good, bad and the target band, three fonts, how cards are drawn, and what every slide shows. This guide is for people who make a Theme for their team, their company or others, and for those who share it.

## Start from something that works

- **A standard Theme.** On **Themes**, the list under **Standard Themes** holds the eight Ziffr delivers: Ziffr Light, Ziffr Dark, Quiet, Tokyo, Paris, Oslo, Print and Survey. Look at one on real Widgets, add it to the Workspace, and change it. Owners and Admins can also add one straight from the Theme picker of a dashboard or deck.
- **Duplicate** one of your Themes and change the copy.
- **Export as file** on any Theme, standard ones too, gives you a file to edit by hand.

Change colours in the editor and watch the preview. Then **Export as file** to keep or share the result.

## Colours that work

Whatever look you choose, check three things before you share a Theme:

- **Text on cards.** `ink`, `muted`, `accent`, `good` and `bad` on `surface` should have a contrast ratio of at least 4.5 to 1 (WCAG AA). The standard Themes all do; Print reaches 21 to 1.
- **Data colours.** Each colour in `data` should reach 3 to 1 on `surface`, or a line or bar disappears.
- **Good and Bad.** About one man in twelve cannot tell red from green. Give Good and Bad different lightness as well as different hue, so they stay apart. The standard Themes are tested with a simulation of red-blindness and green-blindness.

## The file

A Theme file is JSON, at most 8 KiB, in the format `ziffr.theme/1`. The exact format is the JSON Schema in [`docs/reference/theme.schema.json`](../reference/theme.schema.json), generated from the definition the checks run.

```json
{
  "format": "ziffr.theme/1",
  "name": "Harbour",
  "colors": {
    "canvas": "#E6EEF2",
    "surface": "#FFFFFF",
    "ink": "#102027",
    "muted": "#4A5F69",
    "rule": "#C9D6DC",
    "accent": "#0B6E99",
    "good": "#1B7F5C",
    "bad": "#B8401F",
    "band": "#D5E3EA",
    "data": ["#0B6E99", "#5E8CA3", "#7A8F99", "#B06A12"]
  },
  "fonts": { "heading": "ibm-plex-sans", "body": "ibm-plex-sans", "figures": "ibm-plex-sans" },
  "radius": 6,
  "cards": "flat",
  "slides": { "logoPosition": "top-right", "logoWidth": 140, "footer": "Board meeting", "showSlideNumber": true, "titleSize": 56, "bodySize": 24 }
}
```

| Part | What it is |
|---|---|
| `name` | At most 60 characters of plain text. |
| `colors` | Nine colours as `#` and six hex digits: `canvas` (behind the cards), `surface` (cards and slides), `ink` (text and values), `muted` (labels and axes), `rule` (lines and grid), `accent`, `good`, `bad` and `band` (the target band). `data` holds one to six data colours; the first is used for a single series. |
| `fonts` | `heading`, `body` and `figures`, each one of `general-sans`, `inter`, `ibm-plex-sans`, `libre-franklin`, `source-serif`, `playfair`, `georgia`, `arial`, `geist-mono`, `ibm-plex-mono`. `ziffr.theme/3` (below) may also name the newer ones: `geologica`, `geologica-sharp`, `bricolage-grotesque`, `bricolage-condensed` and `newsreader`. `general-sans` is still read, and shown and drawn as Inter; Ziffr writes `inter` in its place. |
| `radius` | How round cards are, 0 to 24 pixels. |
| `cards` | `flat` (a hairline edge and a soft shadow) or `plain` (no edge). `paper`, an older name, is still read and drawn as flat. |
| `slides` | Optional. Logo position and width, a footer of at most 120 characters, whether slides show their number, and the sizes of titles and text. |

A Theme may also name the colours that [Slide Elements](packs.md#slides-that-look-designed) use, in the format `ziffr.theme/2` ([`theme-2.schema.json`](../reference/theme-2.schema.json)): `cover` (a dark panel), `coverText` and `coverAccent` (words and accent on it) and `soft` (a pale accent). Each is optional; Ziffr works out the missing ones from the others. Ziffr writes `ziffr.theme/1` for a Theme that names none of them, so older Ziffr reads it.

### Your own dark colours and the newer fonts

A Theme may carry the colours it wears when the viewer's Appearance is dark, in the format `ziffr.theme/3` ([`theme-3.schema.json`](../reference/theme-3.schema.json)). It is `ziffr.theme/2` with the five newer fonts and a `dark` block that uses the same names as `colors`:

```json
"dark": {
  "canvas": "#0C1017", "surface": "#0C1017", "ink": "#EDF0F5", "muted": "#8F99AA", "rule": "#222A37",
  "accent": "#9DB2FF", "good": "#6FDC9F", "bad": "#FF9E7A", "band": "#121824",
  "data": ["#EDF0F5", "#8F99AA", "#9DB2FF"]
}
```

- Every name is optional. Ziffr works out a colour you leave out from `colors`, as it does for a Theme without dark colours, and keeps the result with the Theme. `data` is replaced as a whole.
- `dark` may name the slide colours too (`cover`, `coverText`, `coverAccent`, `soft`). With those you left out filled in as a dark Appearance draws them (the cover colours stay as in a light one), `coverText` and `coverAccent` must reach 4.5 to 1 on `cover`, and `ink` on `soft`.
- With the colours you left out filled in, `ink`, `muted`, `accent`, `good` and `bad` must reach 4.5 to 1 on `surface`, `ink` and `muted` also on `canvas`, `ink` on `band`, and each data colour 3 to 1 on `surface`. A file that does not is refused, with the pair that fails.
- A Theme whose `colors` are dark already may not have a `dark` block.

Ziffr writes `ziffr.theme/3` only for a Theme that names a newer font or has designed dark colours, which includes a copy of a light standard Theme. An older Ziffr does not read such a file, so a Starter Kit that holds one states `"ziffr": ">=0.23"` or later (Ziffr sets it when it writes the Starter Kit).

A Theme file holds **no image of its own, no font file and no web address**; the one thing it may say about its logo is `"logo": "pack"` inside a Starter Kit that has a logo, to use the Starter Kit's. Fonts are the ones Ziffr ships, so a file can never load anything from anywhere. Set the logo and background image in Ziffr after importing a file on its own. A name or footer with a web address or markup is refused.

## Import and export

- **Export as file** (Themes page, any Theme) downloads the file in your browser.
- **Import a Theme file** (Owners and Admins) takes pasted text or an uploaded file. Problems are shown with their line, and Ziffr checks the file again on its side before anything is stored. The imported Theme is a new Theme of the Workspace, and the import is written in the Audit Log. A Workspace keeps at most 50 Themes.

## Sharing Themes

- **One file.** Send the exported file. Whoever gets it imports it.
- **As a Starter Kit.** A Starter Kit carries Themes next to Metrics, templates and View Designs. In **Packs**, **Export as Pack…** lets you pick Themes of your Workspace, and the logo of one of them as the Starter Kit's logo; Themes that use it carry `"logo": "pack"`, any other logo stays out. A Deck Template in the Starter Kit can name one of its Themes, which decks made from it start with. A Starter Kit with Themes is installed by an Owner. See the [Starter Kits guide](packs.md).
- **On the Marketplace.** Publishing Starter Kits on the Marketplace is not open to other people yet; a Starter Kit that holds Themes will be published like any other. Until then, share the Starter Kit file.

[Check a Starter Kit](pack-creators.md#check-it-before-you-share-it) that holds your Theme before you share it; the checks are the ones Ziffr runs, Theme files included. A single Theme file is checked when you import it.
