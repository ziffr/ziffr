# Brand guide

How Ziffr looks and sounds: the mark and the wordmark on this page, then [colours](colours.md), [type](type.md), the [chart palette](charts.md), [the components that carry the look](components.md) and [voice](voice.md). Which component a screen takes is in the [component guide](../guides/components.md).

The name "Ziffr", the mark and the wordmark belong to Stefan Sonntag. The licenses of the code do not give a right to use them: read the [trademark note](../../packages/design-tokens/brand/TRADEMARK.md).

## The mark

The mark is a Z on a dark square with rounded corners: two light bars and a coral stroke between them.

![The Ziffr mark](../../apps/web/public/brand/ziffr-logo.svg)

- Its colours are its own and are fixed in its file. They are not Design Tokens, and no Theme or Appearance changes them.
- Coral is used in the mark and nowhere else in Ziffr's look.
- Use the mark alone where there is no room for the wordmark.

## Wordmark

The mark beside the name "Ziffr". The name is Inter (optical size 32, weight 600) turned into outlines, so no file needs a font.

For light grounds, with the word in ink (the light `--foreground`):

![The Ziffr wordmark for light grounds](ziffr-wordmark.svg)

For dark grounds, with a light word (the light `--sidebar-foreground`) and a hairline edge around the mark:

![The Ziffr wordmark for dark grounds](ziffr-wordmark-dark.svg)

## Clear space

Keep free, on every side, at least **a quarter of the mark's height**: no text, edge or other logo inside it. The wordmark is as high as its mark, so a quarter of the file's height does for both. The files have no margin of their own: add it where you place them.

| Shown at this height | Keep free on every side |
| --- | --- |
| 20 px | 5 px |
| 40 px | 10 px |
| 96 px | 24 px |

## Size, grounds and care

- **Smallest size** of the wordmark: 20 px high. Where there is less room, use the mark alone.
- **Grounds:** the light file on light grounds, with no edge; the dark file on dark grounds, with its edge.
- Do not recolour, redraw, stretch or re-space the mark or the wordmark, and do not set the name in a font beside the mark instead.

## Files

The wordmark's source is [`ziffr-wordmark.svg`](ziffr-wordmark.svg) and the mark's is [`apps/web/public/icons/icon.svg`](../../apps/web/public/icons/icon.svg). `node scripts/app-icons.mjs` makes every other file from these two, into [`apps/web/public/brand/`](../../apps/web/public/brand/), so a running Ziffr also serves them at `/brand/<file>` (the Installation settings page links them from there). Never edit a made file by hand: change the source and run the script.

| File | Size | Use it for |
| --- | --- | --- |
| [`ziffr-logo.svg`](../../apps/web/public/brand/ziffr-logo.svg) | vector | The mark with rounded corners, wherever a vector fits. |
| [`ziffr-logo.png`](../../apps/web/public/brand/ziffr-logo.png) | 1024 × 1024 | The same mark as a picture. |
| [`ziffr-wordmark.svg`](ziffr-wordmark.svg) | vector | The wordmark on light grounds. |
| [`ziffr-wordmark-dark.svg`](ziffr-wordmark-dark.svg) | vector | The wordmark on dark grounds. |
| [`ziffr-wordmark.png`](../../apps/web/public/brand/ziffr-wordmark.png) | 595 × 256 | The light-ground wordmark as a picture on a transparent ground. |
| [`ziffr-wordmark-dark.png`](../../apps/web/public/brand/ziffr-wordmark-dark.png) | 595 × 256 | The dark-ground wordmark as a picture on a transparent ground. |

Emails in Ziffr's own look do not load these: the same script writes two smaller pictures into [`email-wordmark.generated.ts`](../../packages/core/src/email-wordmark.generated.ts), which travel inside the message. Both have the clear space built in. The light one also has a light card ground, so it stays readable where a mail app darkens an email by itself.

## Pictures for chat apps

These are the pictures to upload when you set up the chat apps for your own Ziffr.

| File | Size | Use it for |
| --- | --- | --- |
| [`ziffr-telegram-bot.png`](../../apps/web/public/brand/ziffr-telegram-bot.png) | 640 × 640 | The bot's picture: in `@BotFather` send `/setuserpic`, choose the bot, send this file. Telegram crops it to a circle; the mark sits well inside it. |
| [`ziffr-slack-app.png`](../../apps/web/public/brand/ziffr-slack-app.png) | 1024 × 1024 | The Slack app's icon: on the app's Basic Information page, under Display Information. Slack asks for a square between 512 and 2000 pixels and rounds the corners itself. |
| [`ziffr-teams-color.png`](../../apps/web/public/brand/ziffr-teams-color.png) | 192 × 192 | The colour icon of the Teams app, a full square. Ziffr puts it into the app file itself. |
| [`ziffr-teams-outline.png`](../../apps/web/public/brand/ziffr-teams-outline.png) | 32 × 32 | The outline icon of the Teams app: the mark in white on a transparent ground. Ziffr puts it into the app file itself. |

Messages to a Workspace's Slack carry that Workspace's own name and logo (see the [Slack guide](../guides/slack.md)); Telegram has one bot and one picture for every Workspace.

## In the npm package

`@ziffr/design-tokens` carries copies of the mark and the wordmark in [`packages/design-tokens/brand/`](../../packages/design-tokens/brand/TRADEMARK.md); its MIT license does not cover them. After changing a source, run `node scripts/app-icons.mjs`, then `pnpm --filter @ziffr/design-tokens generate`, which writes the copies.
