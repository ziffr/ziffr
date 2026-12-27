# Making your own Theme

A **Theme** is the look of your numbers: the colours, fonts and cards of dashboards and decks, and what every slide shows. This guide shows how to make one, check it and share it; the screens call a Theme **App Content**.

You need to be an Owner or Admin to add, change or import a Theme.

## Make a Theme from a standard one

Ziffr delivers eight: Ziffr Light, Ziffr Dark, Quiet, Tokyo, Paris, Oslo, Print and Survey.

1. Open [Appearance](https://app.ziffr.net/settings/appearance#app-content) on the tab **Content**.
2. Under **Standard App Content**, pick one and look at it on real Widgets.
3. Click **Add to this Workspace to edit**.
4. Change it in the editor and watch the preview.
5. Click **Save App Content**.

The new Theme is now in your Workspace's list, which **All looks** opens. To start from a Theme you already have, use **Duplicate** above its picture.

For example, Northwind's board deck could start from Oslo, with Northwind's green as the accent colour and the footer "Board meeting".

## Make a Theme as a file

1. Open the Theme on the tab **Content** (**All looks**, then its name). Standard ones work too.
2. Click **Download the look** above the picture. Your browser downloads the file.
3. Edit the file in any text editor. [The file](#the-file) explains every part.
4. Import it, as below.

## Import a Theme file

1. On the tab **Content**, click **All looks**, then **Load a look file**. (The tab **App** has the same for App Look files.)
2. Paste the text or choose the file.
3. Fix any problem Ziffr shows; each one names its line.
4. Click **Add to the Workspace**.

The import makes a new Theme and is written in the Audit Log. A Workspace keeps at most 50 Themes.

A file holds no image. Add your logo and background picture in Ziffr after the import.

## Colours that work

Check three things before you share a Theme.

- **Text on cards.** `ink`, `muted`, `accent`, `good` and `bad` on `surface` should have a contrast of at least 4.5 to 1. All standard Themes do this; Print reaches 21 to 1.
- **Data colours.** Each colour in `data` should reach 3 to 1 on `surface`, or a line or bar is hard to see.
- **Good and Bad.** Some people cannot tell red from green. Make Good and Bad differ in lightness as well as in colour.

## The file

A Theme file is JSON of at most 8 KiB. The first format is `ziffr.theme/1`; its exact rules are in [`theme.schema.json`](../reference/theme.schema.json).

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
| `colors` | Nine colours, each `#` and six hex digits: `canvas` (behind the cards), `surface` (cards and slides), `ink` (text and values), `muted` (labels and axes), `rule` (lines and grid), `accent`, `good`, `bad` and `band` (the target band). `data` holds one to six data colours; a single series uses the first. |
| `fonts` | `heading`, `body` and `figures`, each one of `general-sans`, `inter`, `ibm-plex-sans`, `libre-franklin`, `source-serif`, `playfair`, `georgia`, `arial`, `geist-mono`, `ibm-plex-mono`. `general-sans` is drawn as Inter, and Ziffr writes `inter` in its place. |
| `radius` | How round cards are, 0 to 24 pixels. The editor's **Corners** field goes up to 16. |
| `cards` | `flat` (a thin edge and a soft shadow) or `plain` (no edge). The older name `paper` is drawn as `flat`. |
| `slides` | Optional. Logo position and width, a footer of at most 120 characters, whether slides show their number, and the sizes of titles and text. |

### Slide colours

The format `ziffr.theme/2` ([`theme-2.schema.json`](../reference/theme-2.schema.json)) may also name the colours that [Slide Elements](packs.md#slides-that-look-designed) use:

| Colour | Used for |
|---|---|
| `cover` | A dark panel. |
| `coverText` | Words on that panel. |
| `coverAccent` | The accent on that panel. |
| `soft` | A pale accent. |

Each is optional. Ziffr works out the missing ones from the other colours.

### Dark colours and newer fonts

The format `ziffr.theme/3` ([`theme-3.schema.json`](../reference/theme-3.schema.json)) adds two things. It may name the newer fonts `geologica`, `geologica-sharp`, `bricolage-grotesque`, `bricolage-condensed` and `newsreader`. It may also carry a `dark` block: the colours used when the viewer's Appearance is dark.

```json
"dark": {
  "canvas": "#0C1017", "surface": "#0C1017", "ink": "#EDF0F5", "muted": "#8F99AA", "rule": "#222A37",
  "accent": "#9DB2FF", "good": "#6FDC9F", "bad": "#FF9E7A", "band": "#121824",
  "data": ["#EDF0F5", "#8F99AA", "#9DB2FF"]
}
```

Rules for `dark`:

- Every name is optional. Ziffr works out a missing colour from `colors` and keeps the result with the Theme.
- `data` is replaced as a whole.
- It may name `cover`, `coverText`, `coverAccent` and `soft` too. `coverText` and `coverAccent` must reach 4.5 to 1 on `cover`, and `ink` on `soft`.
- `ink`, `muted`, `accent`, `good` and `bad` must reach 4.5 to 1 on `surface`. `ink` and `muted` must also reach it on `canvas`, and `ink` on `band`. Each data colour must reach 3 to 1 on `surface`.
- A file that breaks a contrast rule is refused, and Ziffr names the pair.
- A Theme whose `colors` are already dark may not have a `dark` block.

Ziffr writes the oldest format that holds your Theme, so older versions of Ziffr can read it. It writes `ziffr.theme/3` only for a newer font or designed dark colours; a copy of a light standard Theme has them. A Starter Kit with such a Theme needs Ziffr 0.23 or later, and Ziffr notes this in the Starter Kit for you.

### What a file never holds

A file has no image, no font file and no web address. Fonts are the ones Ziffr ships, so a file never loads anything from elsewhere. A name or footer with a web address or markup is refused.

The one thing a file may say about its logo is `"logo": "pack"`, inside a Starter Kit that has a logo. The Theme then uses the Starter Kit's logo.

## Share a Theme

**Send one file.** Export it and send it. The other person imports it.

**Put it in a Starter Kit.** A Starter Kit can carry Themes next to Metrics, templates and View Designs.

1. Open the **Starter Kits** page.
2. Click **Export as Starter Kit…**.
3. Pick the Themes of your Workspace to include.
4. To give the Starter Kit a logo, pick the logo of one of those Themes. Themes that use it carry `"logo": "pack"`. Other logos stay out.

A Deck Template in the Starter Kit can name one of its Themes, and decks made from it start with that Theme. Only an Owner can install a Starter Kit with Themes. See the [Starter Kits guide](packs.md).

Publishing on the Marketplace is not open to other people yet. Until then, share the Starter Kit file.

Before you share a Starter Kit, [check it](pack-creators.md#check-it-before-you-share-it). The checks are the same ones Ziffr runs, Theme files included.
