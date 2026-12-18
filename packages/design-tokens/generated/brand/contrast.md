<!-- Generated from packages/design-tokens/tokens.json by `pnpm --filter @ziffr/design-tokens generate`. Do not edit. -->

# Contrast checks

These figures are computed from the colour values, and the package's tests fail when one is under its least. Ratios are WCAG 2 contrast ratios of the sRGB values, cut to two places: 7.25 means 7.25 to 1.

## Text: at least 4.5 to 1

| Text | On | Light | Dark |
| --- | --- | ---: | ---: |
| `--foreground` | `--background` | 15.51 | 16.13 |
| `--muted-foreground` | `--background` | 5.75 | 7.68 |
| `--destructive` | `--background` | 5.88 | 6.86 |
| `--good` | `--background` | 5.42 | 12.78 |
| `--bad` | `--background` | 5.88 | 6.86 |
| `--warn` | `--background` | 5.02 | 8.95 |
| `--ring` | `--background` | 5.82 | 7.68 |
| `--card-foreground` | `--card` | 17.22 | 14.84 |
| `--foreground` | `--card` | 17.22 | 14.84 |
| `--muted-foreground` | `--card` | 6.38 | 7.06 |
| `--destructive` | `--card` | 6.53 | 6.31 |
| `--good` | `--card` | 6.02 | 11.75 |
| `--bad` | `--card` | 6.53 | 6.31 |
| `--warn` | `--card` | 5.57 | 8.23 |
| `--ring` | `--card` | 6.47 | 7.06 |
| `--popover-foreground` | `--popover` | 17.22 | 13.22 |
| `--muted-foreground` | `--popover` | 6.38 | 6.29 |
| `--destructive` | `--popover` | 6.53 | 5.62 |
| `--good` | `--popover` | 6.02 | 10.47 |
| `--bad` | `--popover` | 6.53 | 5.62 |
| `--warn` | `--popover` | 5.57 | 7.33 |
| `--ring` | `--popover` | 6.47 | 6.29 |
| `--primary-foreground` | `--primary` | 15.51 | 14.84 |
| `--secondary-foreground` | `--secondary` | 14.31 | 12.35 |
| `--muted-foreground` | `--secondary` | 5.30 | 5.88 |
| `--foreground` | `--muted` | 14.57 | 13.22 |
| `--muted-foreground` | `--muted` | 5.40 | 6.29 |
| `--accent-foreground` | `--accent` | 13.91 | 11.05 |
| `--muted-foreground` | `--accent` | 5.16 | 5.26 |
| `--destructive-foreground` | `--destructive` | 6.53 | 6.31 |
| `--sidebar-foreground` | `--sidebar` | 15.51 | 16.97 |
| `--sidebar-primary` | `--sidebar` | 7.06 | 8.08 |
| `--sidebar-primary-foreground` | `--sidebar-primary` | 7.06 | 7.06 |
| `--sidebar-accent-foreground` | `--sidebar-accent` | 12.91 | 13.85 |
| `--sidebar-foreground` | `--sidebar-accent` | 12.91 | 13.85 |
| `--sidebar-primary` | `--sidebar-accent` | 5.88 | 6.59 |
| `--good` | `--good-ground` | 5.16 | 9.72 |
| `--foreground` | `--good-ground` | 14.78 | 12.27 |
| `--bad` | `--bad-ground` | 5.49 | 5.62 |
| `--foreground` | `--bad-ground` | 14.47 | 13.20 |
| `--warn` | `--warn-ground` | 4.81 | 6.94 |
| `--foreground` | `--warn-ground` | 14.86 | 12.51 |
| `--foreground` | `--target-band` | 13.91 | 12.35 |
| `--foreground` | `--slide-soft` | 13.97 | 10.84 |

## Field edges and focus marks: at least 3 to 1

| Mark | On | Light | Dark |
| --- | --- | ---: | ---: |
| `--input` | `--background` | 3.27 | 3.83 |
| `--ring` | `--background` | 5.82 | 7.68 |
| `--input` | `--card` | 3.64 | 3.53 |
| `--ring` | `--card` | 6.47 | 7.06 |
| `--input` | `--popover` | 3.64 | 3.14 |
| `--ring` | `--popover` | 6.47 | 6.29 |
| `--sidebar-ring` | `--sidebar` | 7.06 | 8.08 |

## Data colours: at least 3 to 1 on a card

| Data colour | On | Light | Dark |
| --- | --- | ---: | ---: |
| `--chart-1` | `--card` | 6.47 | 7.06 |
| `--chart-2` | `--card` | 4.64 | 6.03 |
| `--chart-3` | `--card` | 4.27 | 8.36 |
| `--chart-4` | `--card` | 5.80 | 6.94 |
| `--chart-5` | `--card` | 5.41 | 7.74 |

## Good and Bad

Their difference in CIELAB lightness is at least 2 in light and 15 in dark.

| Lightness apart, seen with | Light | Dark |
| --- | ---: | ---: |
| normal sight | 2.2 | 20.7 |
| no working green cones (deuteranopia) | 3.3 | 16.0 |
| no working red cones (protanopia) | 12.3 | 28.4 |

Without working green or red cones they must also differ in colour (CIE76).

| Colour difference, seen with | At least | Light | Dark |
| --- | ---: | ---: | ---: |
| no working green cones (deuteranopia) | 20 | 33.0 | 28.3 |
| no working red cones (protanopia) | 10 | 15.6 | 28.6 |
