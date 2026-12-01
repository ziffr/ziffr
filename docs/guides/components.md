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
| To do something | `ui/button` `Button` | One `default` button per screen or dialog for the main action; `outline` for the others, `ghost` in toolbars and rows, `destructive` to delete |
| To go somewhere | `Link` with `buttonVariants()`, or a plain link | A link goes to an address, a button acts |
| One line of words or a number | `ui/input` `Input` | `type` says which: `email`, `number`, `search`, `date`. A phone then shows the right keyboard or picker |
| Several lines | `ui/textarea` `Textarea` | |
| One choice from a list | `ui/native-select` `NativeSelect` | The default. A phone keeps its own picker. `className="w-full"` fills the row |
| A choice whose options need icons or two lines | `ui/select` `Select` | Only then |
| One choice of two to five, all in sight | `ui/radio-group` `RadioGroup` | Each in a labelled row |
| A switch between two to four views or measures | `ui/toggle-group` `ToggleGroup` | `ui/toggle` for a single one. For parts of a page, use tabs |
| Yes or no, saved with the form | `ui/checkbox` `Checkbox` | |
| On or off, in effect at once | `ui/switch` `Switch` | |
| A field with a unit, icon or button inside | `ui/input-group` `InputGroup` | |
| Label, help and error around a control | `ui/field` `Field`, in `FieldGroup`; `FieldSet` for a group | Replaces hand-spaced `div`s. `FieldError` sits under its field |
| A whole page: list, detail, form or settings | [`page-templates`](#page-templates) | Start here for a new or reworked page |
| The title of a page and its actions | `page-header` `PageHeader` | A page that uses a template gets it from there |
| Where a detail page sits | `ui/breadcrumb` `Breadcrumb` | Only two levels or more |
| Parts of one page | `ui/tabs` `Tabs` | `variant="line"` for a page's main parts. A strip too long for a phone wraps or [scrolls](phone-screens.md#tabs) |
| A block on a page | `ui/card` `Card` | Settings: one card per matter, its Save button in `CardFooter`. No card inside a card |
| Rows with columns to compare | `ui/table` `Table` | In a `Card`. Numbers right-aligned with `tabular-nums` |
| Rows of one thing each, with actions | `ui/item` `ItemGroup`, `Item` | Reads better than a table on a phone |
| Pages of a long list | `ui/pagination` `Pagination` | `PaginationLink` is a plain `<a>`; for in-app movement give `Link` the `buttonVariants()` |
| Nothing there yet | `ui/empty` `Empty` | What will be here and one next action |
| A short state word | `ui/badge` `Badge` | `good` and `bad` for outcomes. A Task or Question: `status` `StatusBadge` |
| Words that stay on the page | `ui/alert` `Alert` | `role="note"` if they were there from the start |
| The result of an action | A toast: `told()` from `apps/web/src/lib/action-toast.ts`, or `toast` from `sonner` | |
| Loading | `skeleton` `Loading`, `Bone` | |
| A person | `avatar` `Avatar` | |
| Progress of a running job | `ui/progress` `Progress` | Not for a Metric's value |
| More, hidden until asked for | `ui/collapsible` `Collapsible` | Replaces `<details>` where it needs a look of its own |
| A few actions on one thing | `ui/dropdown-menu` | `ui/context-menu` only as a second way to the same actions |
| A small panel beside its button | `ui/popover` | |
| A word on an icon button | `ui/tooltip` | The button keeps its `aria-label`: a phone shows no tooltip |
| "Are you sure?" | `confirm-dialog` `useConfirm()` | Never the browser's `confirm()` |
| A confirmation with content of its own | `ui/alert-dialog` `AlertDialog` | It closes only on an answer |
| A short form in the middle | `ui/dialog` `Dialog` | A few fields. See [the phone guide](phone-screens.md#slide-over-and-bottom-sheet) |
| Work beside the page | `slide-over-window` `SlideOverWindow` | [The side panel guide](side-panel.md) |
| The sections of Settings | `settings-nav` `SettingsNav` | |

Something missing? Add it to `components/ui` from the shadcn registry (`pnpm exec shadcn add <name>` in `apps/web`), then:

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
| `DetailPage` | One thing: a Metric | `aside` with `asideLabel`: facts beside the main column, below it where there is no room |
| `FormPage` | One form: a new Metric | None. The column is narrow and fields stack on a phone |
| `SettingsSection` | One matter on a Settings page | `title`, `description`, `footer` (the Save button) and `children` (the fields) |

- `actions` holds the page's buttons and links, at most one of them a `default` button. They wrap under the title on a phone.
- `trail` is a `Breadcrumb`, only two levels or more down.
- The blocks in `children` are spaced by the template. Give them no margins of their own.
- A `SettingsSection` is a card, so put no card inside it. A section that saves puts its `<form>` around the whole section.
- A Settings page is a `PageHeader` followed by its sections, one under the other.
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

What was there before is on a list per area in `scripts/screen-check/`, one file for each screen ticket of spec 0079: `components`, `metrics`, `dashboards`, `schedule`, `settings`, `team`, `workflows`, `decks`, `getting-in` and `rest`. An entry is a file with a count of each thing found. The lists only get shorter: a listed case that is gone fails too. After you rebuilt a screen, rewrite its area's list:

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
