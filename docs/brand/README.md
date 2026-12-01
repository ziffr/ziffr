# Ziffr brand files

The Ziffr mark, the wordmark and the pictures to upload when you set up the chat apps for your own Ziffr. They are generated from [`apps/web/public/icons/icon.svg`](../../apps/web/public/icons/icon.svg) by `node scripts/app-icons.mjs` and kept in [`apps/web/public/brand/`](../../apps/web/public/brand/), so a running Ziffr also serves them at `/brand/<file>` (the Installation settings page links them from there). Never edit the pictures by hand: change the source and run the script.

| File | Size | Use it for |
| --- | --- | --- |
| [`ziffr-logo.svg`](../../apps/web/public/brand/ziffr-logo.svg) | vector | The mark with rounded corners, wherever a vector fits. |
| [`ziffr-logo.png`](../../apps/web/public/brand/ziffr-logo.png) | 1024 × 1024 | The same mark as a picture. |
| [`ziffr-telegram-bot.png`](../../apps/web/public/brand/ziffr-telegram-bot.png) | 640 × 640 | The bot's picture: in @BotFather send `/setuserpic`, choose the bot, send this file. Telegram crops it to a circle; the mark sits well inside it. |
| [`ziffr-slack-app.png`](../../apps/web/public/brand/ziffr-slack-app.png) | 1024 × 1024 | The Slack app's icon: on the app's Basic Information page, under Display Information. Slack asks for a square between 512 and 2000 pixels and rounds the corners itself. |
| [`ziffr-teams-color.png`](../../apps/web/public/brand/ziffr-teams-color.png) | 192 × 192 | The colour icon of the Teams app, a full square. Ziffr puts it into the app file itself. |
| [`ziffr-teams-outline.png`](../../apps/web/public/brand/ziffr-teams-outline.png) | 32 × 32 | The outline icon of the Teams app: the mark in white on a transparent ground. Ziffr puts it into the app file itself. |

## Wordmark

The mark beside the name "Ziffr". The name is Inter (optical size 32, weight 600) turned into outlines, so no file needs a font. The source is [`ziffr-wordmark.svg`](ziffr-wordmark.svg); the same script makes everything else from it.

| File | Size | Use it for |
| --- | --- | --- |
| [`ziffr-wordmark.svg`](ziffr-wordmark.svg) | vector | Light grounds: the word in ink `#1c1b18`. |
| [`ziffr-wordmark-dark.svg`](ziffr-wordmark-dark.svg) | vector | Dark grounds: the word in `#f4f3ef` and a hairline edge around the mark. |
| [`ziffr-wordmark.png`](../../apps/web/public/brand/ziffr-wordmark.png) | 595 × 256 | The light-ground wordmark as a picture on a transparent ground, for example in an email. |
| [`ziffr-wordmark-dark.png`](../../apps/web/public/brand/ziffr-wordmark-dark.png) | 595 × 256 | The dark-ground wordmark as a picture on a transparent ground. |

A running Ziffr serves all four at `/brand/<file>`.

Emails in Ziffr's own look do not load these: the same script writes two smaller pictures into [`email-wordmark.generated.ts`](../../packages/core/src/email-wordmark.generated.ts), which travel inside the message. Both have the clear space built in. The light one also has a light card ground, so it stays readable where a mail app darkens an email by itself.

- **Clear space:** keep free, on every side, at least a quarter of the mark's height: no text, edge or other logo inside it. The files have no margin of their own.
- **Smallest size:** 20 px high. Where there is less room, use the mark alone.
- **Grounds:** the light file on light grounds, with no edge; the dark file on dark grounds, with its edge.
- Do not recolour, redraw, stretch or re-space it, and do not set the name in a font beside the mark instead.

## In the npm package

`@ziffr/design-tokens` carries copies of the mark and the wordmark in [`packages/design-tokens/brand/`](../../packages/design-tokens/brand/TRADEMARK.md); its MIT license does not cover them. After changing a source, run `node scripts/app-icons.mjs`, then `pnpm --filter @ziffr/design-tokens generate`.

## Colours

The colours are Ziffr's own (the Coral design tokens: board `#1f1917`, paper `#f8f4f1`, accent `#ef8b7b`). Messages to a Workspace's Slack carry that Workspace's own name and logo instead (see the [Slack guide](../guides/slack.md)); Telegram has one bot and one picture for every Workspace.
