# The components that carry the look

A few components make a screen look like Ziffr. This page says what each one looks like, for anyone who draws, builds or judges something that should belong. Which component a screen takes, and how a screen is put together, is in the [component guide](../guides/components.md).

The names in `this form` are [Design Tokens](colours.md#by-name-not-by-value). Take the name, not the value behind it. A **Theme** may change the colours.

## Shape and depth

- Cards and dialogs have corners of 12 px (`--radius-card`), controls of 8 px (`--radius-control`).
- A card and whatever floats (menus, dialogs, panels) have a hairline in `--border` and a soft shadow (`--shadow-card`).
- Grounds are plain, with no texture and no hard shadow.

## The frame

A dark sidebar (`--sidebar`) frames the page (`--background`): ink around a stone canvas in the light Appearance, and darker than the canvas in the dark one. The [wordmark](README.md#wordmark) stands on the sidebar.

The page you are on has a ground of its own (`--sidebar-accent`), a bold name and a short bar at its left edge in the accent of the sidebar (`--sidebar-primary`).

On a phone, a bar of places along the bottom takes the sidebar's work. It stands on `--background` under a hairline, each place an icon over its word, and the place you are on in bold.

## The card

A block of a screen is a card on the canvas: a `--card` ground with the corners, hairline and shadow above.

- One card holds one matter, under one short heading in semibold.
- What switches the card's content stands beside its heading.
- A card with a Save button has it in a foot of its own, below a hairline.
- No card stands inside a card.

## The numbers

The number that matters stands first. One card holds up to three numbers side by side, divided by hairlines. Each has:

1. its name, small, in `--muted-foreground`;
2. the number, large and bold, in figures of one width;
3. a line that judges it, such as the change or the target.

On a phone the first number takes the whole row and is the largest.

Colour says whether a value is on target: `--good` or `--destructive`, always with words that say the same. The direction of a change is an arrow and a sign in the colour of the text, so that red never means two things on one screen.

## The button

| Kind | Looks like | Used for |
| --- | --- | --- |
| Default | Filled with `--primary`: ink on light grounds, a light colour on dark ones | The main action. At most one on a screen, dialog or Settings section |
| Outline | A `--card` ground with a hairline | The other actions |
| Ghost | Words or an icon with no ground until pointed at | Toolbars and rows |
| Destructive | `--destructive` words on a faint ground of the same colour | Deleting |

On a phone, what is pressed is at least 44 px high.

## Switching views

- **Tabs** for the main parts of a page are words in a row, the selected one with a line under it in the accent (`--ring`).
- **A switch between a few views of one card** is a row on a quiet ground (`--muted`), the selected view lifted onto a card of its own.
- **A button that stays pressed** has the same quiet ground while it is on.

## Fields

A field is a `--card` ground with an edge in `--input`. Its label stands above it, help and errors below. On a phone its text is at least 16 px.

## The focus ring

What the keyboard is on shows a ring in the accent (`--ring`, and `--sidebar-ring` on the sidebar). Blue marks the data line, the selected tab and this ring, and [never fills a large area](colours.md#the-accent).

## State words

A state is a word, never a coloured dot alone. A **Badge** is a small label with the corners of a control; one that says good or bad is `--good` on `--good-ground`, or `--bad` on `--bad-ground`. What is open on a Task or Question is outlined in the colour of the text; what is settled is quiet, with a tick.

## Outside the screens

Emails, PowerPoint and PDF files and the website do not use these components. Emails take the colours and fonts generated for them ([type](type.md#families)). Files take the colours of the Theme they are made with.
