# Components: which one to use

Read this before you build or change a screen. Ziffr's screens are made of the shared components, which are shadcn components (style `base-nova`, on Base UI) in Ziffr's look. File names are under `apps/web/src/components` unless a path says otherwise.

This is the aim of [spec 0079](../specs/0079-redesign-on-shadcn.md). Many screens still have plain controls and move over one by one. A screen you build or rework uses these components.

## The rules

1. **Use the shared component.** A plain `<button>`, `<input>`, `<select>`, `<textarea>`, `<table>` or checkbox on a screen needs one of the [reasons below](#when-not-to-use-one).
2. **Change a look in the component**, not on one screen. A `className` on a screen is for place and width.
3. **Use the semantic colour names**: `background`, `card`, `popover`, `foreground`, `muted`, `muted-foreground`, `primary`, `border`, `ring`, `destructive`, `good`, `good-ground`, `bad`, `bad-ground`. Never a literal colour or a primitive of the ramp. The [design tokens](../../packages/design-tokens/README.md) hold their values, and a Theme may change them.
4. **Shape comes with the component**: 12 px on cards and dialogs (`--radius-card`), 8 px on controls (`--radius-control`), a hairline and a soft shadow on cards (`card-edge`) and on what floats (`popup-edge`).
5. **Blue (`ring`) is for the data line, the selected tab and the focus ring.** It never fills a large area.
6. **The [phone rules](phone-screens.md) hold.**

## Which one

| You need | Take | Note |
| --- | --- | --- |
| To do something | `ui/button` `Button` | One `default` button per screen, dialog or [Settings section](#a-settings-form) for the main action; `outline` for the others, `ghost` in toolbars and rows, `destructive` to delete. A button that reads as a link among words: `variant="link" size="text"` |
| Two to four related actions that read as one control | `ui/button-group` `ButtonGroup`, with `buttonVariants({ variant: "ghost" })` and `buttonGroupItem` on each | A light tray with a hairline; the Create metric group of the Metrics list. Not for choosing between views: that is `Tabs` |
| To go somewhere | `Link` with `buttonVariants()`, or a plain link | A link goes to an address, a button acts |
| One line of words or a number | `ui/input` `Input` | `type` says which: `email`, `number`, `search`, `date`. A phone then shows the right keyboard or picker |
| Several lines | `ui/textarea` `Textarea` | |
| One choice from a list | `ui/native-select` `NativeSelect` | The default. A phone keeps its own picker. `className="w-full"` fills the row |
| One choice of two to five, all in sight | `ui/radio-group` `RadioGroup` | Each in a labelled row |
| A switch between two to four views or measures | `ui/toggle-group` `ToggleGroup` | `ui/toggle` for a single one. For parts of a page, use tabs |
| Yes or no, saved with the form | `ui/checkbox` `Checkbox` | |
| A checkbox in a plain form, ticked or read through the page | `ui/native-checkbox` `NativeCheckbox` | Only where the page reads the boxes itself, such as a list sent as a `GET`. Else `Checkbox` |
| A field with a unit, icon or button inside | `ui/input-group` `InputGroup` | |
| Label, help and error around a control | `ui/field` `Field`, in `FieldGroup`; `FieldSet` for a group | Replaces hand-spaced `div`s. `FieldError` sits under its field |
| A whole page: list, detail, form or settings | [`page-templates`](#page-templates) | Start here for a new or reworked page |
| The title of a page and its actions | `page-header` `PageHeader` | A page that uses a template gets it from there |
| Where a detail page sits | `ui/breadcrumb` `Breadcrumb` | Only two levels or more |
| Parts of one page | `ui/tabs` `Tabs` | `variant="line"` for a page's main parts. A strip too long for a phone wraps or [scrolls](phone-screens.md#tabs) |
| A block on a page | `ui/card` `Card` | Settings: one card per matter, its Save button in `CardFooter`. No card inside a card |
| Rows with columns to compare | `ui/table` `Table` | In a `Card`. Numbers right-aligned with `tabular-nums` |
| Rows of one thing each, with actions | `ui/item` `ItemGroup`, `Item` | Reads better than a table on a phone |
| Nothing there yet | `ui/empty` `Empty` | What will be here and one next action |
| A short state word | `ui/badge` `Badge` | `good` and `bad` for outcomes. A Task or Question: `status` `StatusBadge` |
| Words that stay on the page | `ui/alert` `Alert` | `role="note"` if they were there from the start |
| The result of an action | A toast: `told()` from `apps/web/src/lib/action-toast.ts`, or `toast` from `sonner` | |
| Loading | `skeleton` `Loading`, `Bone` | |
| A person | `avatar` `Avatar` | |
| More, hidden until asked for | `ui/collapsible` `Collapsible` | Replaces `<details>` where it needs a look of its own |
| A few actions on one thing | `ui/dropdown-menu` | `ui/context-menu` only as a second way to the same actions |
| A small panel beside its button | `ui/popover` | |
| A word on an icon button | `ui/tooltip` | The button keeps its `aria-label`: a phone shows no tooltip |
| "Are you sure?" | `confirm-dialog` `useConfirm()` | Never the browser's `confirm()` |
| A short form in the middle | `ui/dialog` `Dialog` | A few fields. See [the phone guide](phone-screens.md#slide-over-and-bottom-sheet) |
| Work beside the page | `slide-over-window` `SlideOverWindow` | [The side panel guide](side-panel.md) |
| The sections of Settings | `settings-nav` `SettingsNav` | |

A component that no screen uses is removed (spec 0079): `Select`, `Switch`, `Pagination`, `Progress` and `AlertDialog` were, and come back from the registry the day a screen needs one. Something missing? Add it to `components/ui` from the shadcn registry (`pnpm exec shadcn add <name>` in `apps/web`), then:

- do not let it overwrite a component that is there;
- import `cn` from `@/lib/utils`, and use the shapes and colour names above;
- a popup uses `useThemedPortal()` and `z-[var(--z-popup)]`;
- what is pressed is 44 px on a phone;
- give it a header comment and doc comments, and a row in the table.

## Page templates

Most screens have one of four shapes. `page-templates` lays each out, so a page says what it shows and not where it goes. The app shell around it (sidebar, header, tab bar, page width and padding) is already there: a page adds none of that.

| Template | For | Beside `title`, `sub`, `actions`, `trail` and `children` |
| --- | --- | --- |
| `ListPage` | Many things of one kind: Metrics, Decks | `filters`: search, filters or tabs above the list |
| `DetailPage` | One thing: a Metric | `aside` with `asideLabel`: facts beside the main column, below it where there is no room. `above`, `phoneAction` and `besideTitle`: see [a page about one thing](#a-page-about-one-thing-the-metric-page) |
| `FormPage` | One form, or the sections of a Settings page | None. The column is narrow and fields stack on a phone |
| `SettingsSection` | One matter on a Settings page | `title`, `description`, `footer` (the Save button) and `children` (the fields) |

- `actions` holds the page's buttons and links, at most one of them a `default` button. They wrap under the title on a phone.
- `trail` is a `Breadcrumb`, only two levels or more down.
- The blocks in `children` are spaced by the template. Give them no margins of their own.
- A `SettingsSection` is a card, so put no card inside it. A section that saves puts its `<form>` around the whole section.
- A Settings page is a `FormPage` of sections, one under the other.
- A template never decides who sees something. The page asks the core first and passes only what may be shown.

```tsx
<DetailPage title={metric.name} sub={metric.description} actions={<RecordValue />} aside={<AboutMetric />} asideLabel="About this metric">
  <ValueChart />
  <History />
</DetailPage>
```

```tsx
<form action={save}>
  <SettingsSection title="Quiet hours" description="No message is sent in this time." footer={<Button type="submit">Save</Button>}>
    <Field>…</Field>
  </SettingsSection>
</form>
```

## Reference screens

Three screens show how a screen is put together. Build a new or reworked screen like the one it is nearest to, and read its code beside this section.

In all of them: what the reader came for stands first, what belongs to it stands beside it, and as much as fits is on the first screen. A rework removes nothing: every figure, action, view and comparison stays reachable, on a phone too.

### A page about one thing: the Metric page

`apps/web/src/app/metrics/[slug]/page.tsx`, on `DetailPage`.

| Part | Pattern |
| --- | --- |
| Header | The name, a `Badge` for its kind, one line of description. In `actions`: the main action first as the `default` button, then `outline` buttons, then the ⋯ menu. `besideTitle` when ⋯ is the only one |
| `above` | Notices about the thing, then its `Tabs` (`variant="line"`). A tab is an address |
| `phoneAction` | The main action again, full width above the tab bar of a phone. Hide its copy in `actions` with `max-md:hidden`. Pass it only to someone who may do it |
| The numbers | First in the main column: `Figures` with up to three `Figure`s, each a name, the number and a line that judges it (`Change`, `TargetChip`, Attainment). On a phone the first takes the whole row |
| Blocks | A `PageCard` each: the heading, what switches the block in `action`, then the content. `CardMore` at its foot leads to where all of it is |
| `aside` | What waits on someone first, on a tinted ground (`cardClassName="bg-ring/8"`), then how the latest value splits, then the latest values. A card shows only when it has something. On a phone what waits on someone comes right under the chart, above the comparisons: one component placed twice, `md:hidden` in the main column and `max-md:hidden` in the aside, never moved with CSS `order` |
| Switching a span, period or measure | `segment-links` `SegmentLinks`: the choice is an address, so it can be shared and works before scripts run |
| Rows in a card | A list with `divide-y divide-border`; a row that is a link is 44 px on a phone |
| A chart over time | Opens on the recent span, with all of it one click away: 90 days for daily values, 12 months for weekly and monthly ones, everything for quarterly and yearly ones (`app/metrics/[slug]/chart-range.ts`) |
| A wide comparison | A table where it fits; on a phone each row is a block with the name and its change on top |

### A dashboard

`apps/web/src/app/dashboards/screen.tsx`. A dashboard is a canvas, so it takes no page template.

- The title is the switcher between dashboards. Its actions share one row with it; on a phone only the view switch and **Share** stay, and the rest is in ⋯.
- The view switch is `SegmentLinks`, each view an icon and its name. On a narrow phone the names are for screen readers only.
- Where a Theme applies (the dashboard's own or the Workspace's default), the Widgets lie on its ground, drawn as a canvas with an edge (`desk`).
- Where none applies, Widgets are cards on the page's own ground with no frame, their outer edges in line with the header. While they are arranged, a dashed outline marks the canvas.
- Nothing to show: `Empty` in a `Card`, with the one next action.

### A settings form

A page of several matters uses `FormPage` and `SettingsSection`.

- One card for each matter, in the order a person looks for them. Read-only facts are a section too, with what cannot be changed said in its `description`.
- Where that makes a long column, as Your settings would (`apps/web/src/app/settings/profile`, spec 0152), the page is instead one list of rows that show each matter's value, and a row opens its `SettingsSection` in a `Sheet`.
- A section that saves has the `<form>` around it and its own **Save** in `footer`, its `default` button, off until something changed. Where nothing may be changed, the footer says why in muted words instead.
- A field is a `Field` with a `FieldLabel` and, where help is needed, a `FieldDescription`; a group is a `FieldSet` with a `FieldLegend`. A `NativeSelect` fills the row (`className="w-full"`).
- A list of small settings saved one by one (`limits-form`) keeps an `outline` **Save** on each row.

## When not to use one

A plain element is right only where a component would be worse. These are the reasons that count:

| Where | Why |
| --- | --- |
| Charts and the figures in Widgets | They draw data, with their own sizes that grow with the Widget. A control's look and height would break them |
| The deck editor and slide elements | A slide is a fixed canvas with positions and sizes of its own, which the PowerPoint and PDF files must match. Its toolbars use the components |
| The free-layout editor and the dashboard grid | Drag and resize handles need exact sizes and pointer events; the 44 px button rule would deform them |
| The formula editor | Text, suggestions and highlighting lie exactly on top of each other; padding or borders from a field would shift them |
| File inputs | The browser's file picker cannot be restyled. Hide it and open it from a `Button`, or leave it plain |
| Hidden inputs | Nobody sees them |
| Colour inputs | The browser's colour picker is the control |
| Emails, PowerPoint and PDF files, View Designs | No browser components there. They take the colours of the tokens, not the components |

Another case needs a comment at the element that says why, and an [exception](#adding-an-exception).

## The check

`node scripts/screen-check.mjs` runs in `pnpm precheck` and in CI. It reads the app (`apps/web/src`, without tests) and fails on:

- a new plain `<button>`, `<input>`, `<select>`, `<textarea>` or `<table>` outside `components/ui`. A file, hidden or colour input with its `type` written out is always allowed;
- a new literal colour, `components/ui` included: a hex value, `rgb()`, `oklch()` and the like, a Tailwind palette class such as `bg-white` or `text-slate-500`, or a colour's name as a value.

What was there before is on a list per area in `scripts/screen-check/`, one file for each screen ticket of spec 0079: `components`, `metrics`, `dashboards`, `schedule`, `settings`, `team`, `workflows`, `decks`, `getting-in` and `rest`. An entry is a file with a count of each thing found. The lists only get shorter: a listed case that is gone fails too. The lists are empty, so any new case fails at once. After you rebuilt a screen, rewrite its area's list:

```bash
node scripts/screen-check.mjs --shrink metrics
```

The command only removes entries and lowers counts. Never add an entry or raise a count by hand: use the shared component. The one case for editing a list is a file you moved or renamed, whose line takes the new path (and goes to the other area's list if it changed area).

### Adding an exception

An exception is for a case that stays for good, for one of the [reasons above](#when-not-to-use-one) or one as strong. Add it to `scripts/screen-check/exceptions.json`:

```json
{
  "path": "apps/web/src/components/wordmark.tsx",
  "allow": ["#1f1917", "#f8f4f1"],
  "reason": "The wordmark's fixed colours: the Z mark is the same in every Appearance and Theme."
}
```

- `path` is a file, or a folder ending in `/`. Take the narrowest that fits.
- `allow` names what the check found (`"<button>"`, `"#1f1917"`, `"black"`), or `"controls"` or `"colours"` for all of either kind.
- `reason` says why a shared component or a colour name cannot do it.

Then run the `--shrink` command for the area, so that the list drops what the exception now covers. A new reason also gets a row in the table above.
