# @ziffr/design-tokens

Ziffr's Design Tokens: colours, type, spacing, radius, shadow and motion in one file, [`tokens.json`](tokens.json), in the shape of the W3C Design Tokens format (spec 0079). The tokens are MIT. The [brand files](#brand-files) are not.

Published to npm as `@ziffr/design-tokens` with Ziffr's releases, at Ziffr's version, from the first release after the package was set up for publishing.

```bash
npm install @ziffr/design-tokens
```

## Changing it

In the repository, change `tokens.json`, never a file under `generated/`, then run:

```bash
pnpm --filter @ziffr/design-tokens generate
```

`pnpm precheck` and CI fail when a generated file or a brand copy is stale, edited by hand or left over.

## What you can import

| Import | What it is |
| --- | --- |
| `@ziffr/design-tokens/tokens.css` | CSS custom properties for the app and the website |
| `@ziffr/design-tokens/email` | `EMAIL_COLOURS` (light and dark, sRGB hex), `EMAIL_FONT_STACK`, `EMAIL_RADIUS` |
| `@ziffr/design-tokens/themes/ziffr-light.json` | the Standard Theme Ziffr Light as a Theme file, with its dark variant |
| `@ziffr/design-tokens/themes/ziffr-dark.json` | the Standard Theme Ziffr Dark as a Theme file |
| `@ziffr/design-tokens/tokens.json` | the source |
| `@ziffr/design-tokens/brand/<file>` | the Ziffr mark and wordmark, not under the MIT license |

[`generated/brand/`](generated/brand/) holds what the [brand guide](../../docs/brand/README.md) shows: the colour values ([`swatches.md`](generated/brand/swatches.md), [`swatches.svg`](generated/brand/swatches.svg)), the chart palette ([`chart-palette.svg`](generated/brand/chart-palette.svg)) and the contrast checks ([`contrast.md`](generated/brand/contrast.md)), computed over the pairs the tests hold ([`scripts/pairs.mjs`](scripts/pairs.mjs)).

## Brand files

[`brand/`](brand/) holds the Ziffr mark (`ziffr-logo.svg` and `.png`) and the wordmark for light and dark grounds (`ziffr-wordmark` and `ziffr-wordmark-dark`, each as `.svg` and `.png`). **The MIT license of this package does not cover them, nor the name "Ziffr"**: read [`brand/TRADEMARK.md`](brand/TRADEMARK.md).

The command above copies them from where the repository keeps them ([`scripts/brand.mjs`](scripts/brand.mjs) names each source). After changing the mark or the wordmark, run `node scripts/app-icons.mjs` and then `generate`.

## Three layers

- **primitive**: the raw colour ramps. Nothing outside `tokens.json` names one.
- **semantic**: what components use. The colour names are shadcn's (`--background`, `--primary`, `--muted-foreground`, `--chart-1`, `--sidebar` and so on) plus `--good`, `--bad`, `--warn` (the middle between them: orange) and their grounds. The scales are `--space-*`, `--text-*`, `--font-*`, `--radius`, `--shadow-card`, `--dur-*` and `--ease-*`.
- **component**: only where one part needs its own value: `--radius-card`, `--radius-control`, `--target-band` and `--slide-soft` (the pale accent of a slide).

shadcn's `--accent` is the ground behind a hovered item, not the accent blue. The blue is `--chart-1` and `--ring`, and `--sidebar-primary` on the dark sidebar.

## Light and dark

`tokens.css` follows the `data-appearance` attribute of the root element, as the app's Appearance setting does: none or `light` is light, `dark` is dark, and `system` follows the device. A site without the setting writes `<html data-appearance="system">`. There is no High contrast set here.

## Colours

A colour is written with its oklch parts and the sRGB hex that stands in for them:

```json
{ "$value": { "colorSpace": "oklch", "components": [0.4909, 0.1807, 262.84], "hex": "#2457c5" } }
```

After changing a hex, run the tests: a failure names the oklch parts that belong to it. The tests also hold text to 4.5 to 1 on its ground, data colours and field edges to 3 to 1, and Good and Bad apart in lightness and without working red or green cones.
