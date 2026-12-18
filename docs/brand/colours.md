# Colours

Ziffr's own look is warm greys, a near-black ink and one blue accent. Every colour is a **Design Token** in [`@ziffr/design-tokens`](../../packages/design-tokens/README.md): one source file, from which the colours of the app, of emails and of the Standard Themes Ziffr Light and Ziffr Dark are generated.

- [Colour values](../../packages/design-tokens/generated/brand/swatches.md): every colour by name, light and dark, as hex and as `oklch()`.
- [Contrast checks](../../packages/design-tokens/generated/brand/contrast.md): which colour is written on which, and the ratio of each pair.

Both pages are generated. Take a value from them or from the package, and never type one from memory.

## By name, not by value

Use the name that says what the colour is for. A Theme may change the value behind it.

| For | Names |
| --- | --- |
| The page | `--background`, `--foreground` |
| Cards and what floats | `--card`, `--popover`, each with its `-foreground` |
| The main action | `--primary`, `--primary-foreground` |
| Quieter actions and grounds | `--secondary`, `--muted`, `--accent` |
| Words that matter less | `--muted-foreground` |
| Hairlines, field edges, focus | `--border`, `--input`, `--ring` |
| The sidebar | `--sidebar` and the names that start with it |
| Deleting and errors | `--destructive`, `--destructive-foreground` |
| Good, Warn and Bad | `--good`, `--warn`, `--bad`, each with its `-ground` |
| Charts | `--chart-1` to `--chart-5`, `--target-band`: the [chart palette](charts.md) |

## The accent

- The accent is blue: `--ring` and `--chart-1` on light and dark grounds, `--sidebar-primary` on the dark sidebar.
- It is for the data line, the selected tab and the focus ring. It never fills a large area.
- It is chosen to be unlike the colours for good and bad.
- `--accent` is not the accent. It is the ground behind a hovered item (the name comes from shadcn).
- Coral is used in [the mark](README.md#the-mark) only.

## Good and Bad

Green and red say whether a number is good or bad. Which direction is good follows the Metric's **Polarity**. The two differ in lightness as well as hue, and they are chosen to stay apart for someone who cannot tell red from green (the [contrast checks](../../packages/design-tokens/generated/brand/contrast.md) show by how much). Orange (`--warn`) says "in between": the middle Steps of a Rating's Scale, which are neither good nor bad. It reads as text and as a dot on a card in light and dark (the same checks), and it is never the only sign: the Step's name always stands beside it. Never let colour alone say which is which.

## Light and dark

Every colour has a light and a dark value. The dark set is designed on its own, not computed from the light one. `tokens.css` follows the person's **Appearance** ([how](../../packages/design-tokens/README.md#light-and-dark)).

## Text and graphics must read

- Text reaches at least 4.5 to 1 on its ground.
- Data colours, field edges and focus marks reach at least 3 to 1.

The package's tests hold both in light and dark; the [contrast checks](../../packages/design-tokens/generated/brand/contrast.md) show the figures. For colours of your own, see [Making your own Theme](../guides/themes.md#colours-that-work).

## Where a Workspace's colours take over

A **Theme** is the look of everything that shows numbers, and a Workspace can change it. The colours on this page are Ziffr's own, and what the two Standard Themes Ziffr Light and Ziffr Dark start from.
