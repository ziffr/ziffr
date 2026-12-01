# Chart palette

Five data colours and the shade of the **Target Range**. Their values are generated from the Design Tokens, as on the [colour values](../../packages/design-tokens/generated/brand/swatches.md) page.

![Ziffr's chart colours, light and dark](../../packages/design-tokens/generated/brand/chart-palette.svg)

| Name | Colour | Use |
| --- | --- | --- |
| `--chart-1` | Blue, the accent | The only series, or the first one |
| `--chart-2` | Warm grey | The second series |
| `--chart-3` | Amber | The third |
| `--chart-4` | Violet | The fourth |
| `--chart-5` | Teal | The fifth |
| `--target-band` | Pale warm grey | The band behind a line that marks the Target Range |

## Rules

- **Take them in order.** A chart of one Metric is blue.
- **Good and Bad are not series colours.** Green and red say that a number is good or bad, so no series takes them for being the next in line.
- **Do not rely on colour alone.** A forecast is dashed. A period that is not over yet is marked in words and drawn hatched in bars or dotted in a line. Name each series, so a reader need not match colours.
- **Each data colour reaches 3 to 1 on a card**, in light and dark ([contrast checks](../../packages/design-tokens/generated/brand/contrast.md)). The tests do not check that the five stay apart from each other for every kind of sight, which is one more reason to name them.

## In a Theme

A Widget or slide drawn in a **Theme** takes that Theme's data colours. The Standard Themes Ziffr Light and Ziffr Dark start from the colours above. To choose your own, see [Making your own Theme](../guides/themes.md#colours-that-work).
