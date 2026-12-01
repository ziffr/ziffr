# Type

Ziffr is set in **Inter**. The families and sizes are Design Tokens in [`@ziffr/design-tokens`](../../packages/design-tokens/README.md); their values are in [`tokens.css`](../../packages/design-tokens/generated/tokens.css).

## Families

| Name | Family | Used for |
| --- | --- | --- |
| `--font-sans` | Inter, then the device's own sans serif | Words and figures on screens |
| `--font-mono` | Geist Mono, then the device's own fixed-width font | Code and other text to copy |
| `EMAIL_FONT_STACK` | Fonts a mail app already has, ending in `sans-serif` | Emails, because mail apps ignore web fonts |

The wordmark is Inter turned into outlines ([wordmark](README.md#wordmark)). Never set the name in a font in its place.

## Sizes

One scale of seven steps, smallest first: `--text-xs`, `--text-sm`, `--text-md`, `--text-lg`, `--text-xl`, `--text-2xl`, `--text-3xl`. The sizes are in `rem`, so they follow the text size a person set in their browser. Take a step of the scale, not a size of your own.

## Numbers

- In a table, numbers are right-aligned and use figures of one width (`tabular-nums`), so digits line up under each other.
- A value and a period are written the same way everywhere, by [`@ziffr/figures`](../../packages/figures/README.md): in the Workspace's **Number Style**, with a true minus sign, and periods named such as "October 2026" or "Q3 26".

## On a phone

A field someone types into has text of at least 16 px on a touch screen. The [phone rules](../guides/phone-screens.md) hold.

## Themes

A **Theme** picks its own fonts for headlines, text and figures. The families on this page are those of Ziffr's own look.
