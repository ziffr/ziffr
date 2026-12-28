# Add a role to a Starter Kit file

Here you edit a Starter Kit file so that whoever sets it up names an approver, and then gets figures for each of their shops. You need this when an export is not enough, because an export writes no roles and no lists.

Ziffr calls such a role a **Position**: a named place that a person fills when the Starter Kit is set up. A list such as your shops is a **Repeat**: a part of the Starter Kit that is made once for each line. Both are written into the file. Ziffr has no editor for the JSON, so use any text editor or AI assistant.

## Get the file

1. Open **Starter Kits**, then the **Installed** tab, and choose **Export as Starter Kit…**.
2. Fill in the form and choose **Download Starter Kit**.

The export writes no Position, Repeat or [Total](packs.md#totals), so add them again after each new export.

Where whoever runs the Installation has switched on **My Starter Kits** (it is off unless they did), you can also keep the Starter Kit as a [draft](../user-guide/23-starter-kits.md#a-drafts-file) and choose **Download JSON** on it.

Keep a copy of the file as it was.

## Where you start

A small Starter Kit: one number, and a Workflow in which one person approves it. The file says how many Approvers there are, but not who they are in words of your Starter Kit. The file is [1-before.pack.json](examples/add-a-role/1-before.pack.json); your export has more in it, and the parts below look the same.

```json
{
  "format": "ziffr.pack/2",
  "id": "northwind/shop-takings",
  "name": "Shop takings",
  "version": "1.0.0",
  "summary": "Takings, reported every week and approved.",
  "author": { "name": "Northwind" },
  "license": "CC-BY-4.0",
  "ziffr": ">=0.20",
  "contents": {
    "metrics": [
      {
        "key": "takings",
        "comesFrom": { "by": "person" },
        "metric": { "format": "ziffr.metric/1", "name": "Takings", "period": "week", "aggregation": "sum", "polarity": "higher" }
      }
    ],
    "workflows": [
      {
        "key": "weekly",
        "template": {
          "format": "ziffr.workflow-template/1",
          "name": "Weekly takings",
          "dueWorkingDays": 2,
          "steps": [
            { "type": "approve", "approvers": 1 },
            { "type": "publish", "lock": false }
          ]
        }
      }
    ]
  }
}
```

## Step 1: add an approver

Make these changes:

1. Add `positions` to the Starter Kit, with one entry for the approver.
2. In the Approve step, name it in `by`.
3. Change the format of that Workflow Template to `ziffr.workflow-template/2`.
4. Raise the Starter Kit's `version`.

The result, [2-approver.pack.json](examples/add-a-role/2-approver.pack.json):

```json
{
  "format": "ziffr.pack/2",
  "id": "northwind/shop-takings",
  "name": "Shop takings",
  "version": "1.1.0",
  "summary": "Takings, reported every week and approved.",
  "author": { "name": "Northwind" },
  "license": "CC-BY-4.0",
  "ziffr": ">=0.20",
  "positions": [
    { "key": "area-lead", "name": "Area lead", "people": "one" }
  ],
  "contents": {
    "metrics": [
      {
        "key": "takings",
        "comesFrom": { "by": "person" },
        "metric": { "format": "ziffr.metric/1", "name": "Takings", "period": "week", "aggregation": "sum", "polarity": "higher" }
      }
    ],
    "workflows": [
      {
        "key": "weekly",
        "template": {
          "format": "ziffr.workflow-template/2",
          "name": "Weekly takings",
          "dueWorkingDays": 2,
          "steps": [
            { "type": "approve", "approvers": 1, "by": ["area-lead"] },
            { "type": "publish", "lock": false }
          ]
        }
      }
    ]
  }
}
```

| Field | What it means |
| --- | --- |
| `positions` | The Starter Kit's Positions, beside `contents`, at most 20 |
| `key` | What the file calls the Position: a lower-case letter first, then lower-case letters, digits and hyphens, at most 40. Keep it in later versions |
| `name` | What people read, at most 60 characters |
| `people` | `"one"` or `"several"` (at most 20 people). An Approver is `"one"` |
| `by` | One Position key for each Approver, in order: as many as `approvers` |
| Workflow Template `format` | `by` needs `ziffr.workflow-template/2` |
| Starter Kit `format` | `ziffr.pack/2` or newer. If yours says `ziffr.pack/1`, change it |
| `ziffr` | The oldest Ziffr that can install the Starter Kit. Positions need `">=0.20"`; keep a newer one your file already says |
| `version` | Raise it with every change you share: an installed Starter Kit takes only a higher one |

A Position can do more than approve, such as submit a number or get a Snapshot: see [Positions and Repeats](packs.md#positions-and-repeats).

## Step 2: add a list of shops

Now each shop gets its own **Takings**, sent by its own manager. The area lead still approves them all.

1. Add `repeats`, with one entry for the shops and the question that lists them.
2. Add a Position for the shop manager with `"per": "shop"`, so each shop has its own.
3. Give the Metric `"per": "shop"`, so it is made once for each shop, and name the manager in `submitters`.
4. Add the `question` that fills the area lead.
5. Change the Starter Kit's format to `ziffr.pack/3`, which holds questions, and `ziffr` to `">=0.21"`. Raise the `version`.

The result, [3-shops.pack.json](examples/add-a-role/3-shops.pack.json):

```json
{
  "format": "ziffr.pack/3",
  "id": "northwind/shop-takings",
  "name": "Shop takings",
  "version": "2.0.0",
  "summary": "Takings per shop, reported every week and approved.",
  "author": { "name": "Northwind" },
  "license": "CC-BY-4.0",
  "ziffr": ">=0.21",
  "positions": [
    { "key": "area-lead", "name": "Area lead", "people": "one", "question": "Who approves the takings?" },
    { "key": "shop-manager", "name": "Shop manager", "people": "one", "per": "shop" }
  ],
  "repeats": [
    { "key": "shop", "name": "Shop", "max": 20, "question": "Which shops do you have?" }
  ],
  "contents": {
    "metrics": [
      {
        "key": "takings",
        "per": "shop",
        "submitters": ["shop-manager"],
        "comesFrom": { "by": "person" },
        "metric": { "format": "ziffr.metric/1", "name": "Takings", "period": "week", "aggregation": "sum", "polarity": "higher" }
      }
    ],
    "workflows": [
      {
        "key": "weekly",
        "template": {
          "format": "ziffr.workflow-template/2",
          "name": "Weekly takings",
          "dueWorkingDays": 2,
          "steps": [
            { "type": "approve", "approvers": 1, "by": ["area-lead"] },
            { "type": "publish", "lock": false }
          ]
        }
      }
    ]
  }
}
```

| Field | What it means |
| --- | --- |
| `repeats` | The Starter Kit's Repeats, beside `positions`, at most 5. Each has a `key` and a `name`, written as for a Position |
| `max` | Optional: the most lines the list takes, at most 50 |
| A Repeat's `question` | Asked above the list, at most 90 characters |
| `per` on a Position | Each line has its own person in this place |
| `per` on a Metric Catalog entry | One Metric for each line, named "Takings, " and the line's name |
| `submitters` | The Positions whose people send the number |
| A Position's `question` | Asked to fill it, at most 90 characters. A `hint` of at most 140 may stand under it |

Setting up the Starter Kit then asks **Which shops do you have?**, with a name and email address for each shop, and **Who approves the takings?**. It makes one Metric for each shop. The Workflow has no `per`, so there is one, and it asks all the shops. With `"per": "shop"` on the Workflow, each shop gets its own. [What the set-up asks](packs.md#what-the-set-up-asks-ziffrpack3) lists the other words you can write.

## Usual mistakes

Ziffr refuses the whole file and names each problem with its line and its place, such as `contents.workflows[0].template.steps[0].by[0]`. The numbers in brackets count from 0: this is the first Workflow Template, its first step and the first name in `by`.

| Mistake | What Ziffr says | Fix |
| --- | --- | --- |
| `by` in a Workflow Template that still says `/1` | `contents.workflows[0].template.steps[0].by is not a field here` | Change the template's format to `ziffr.workflow-template/2` |
| `positions` in a `ziffr.pack/1` file | `positions is not a field here` | Change the Starter Kit's format to `ziffr.pack/2` or `/3` |
| A `question` in a `ziffr.pack/2` file | `positions[0].question is not a field here` | Change the Starter Kit's format to `ziffr.pack/3` |
| A key typed differently in `by` | `contents.workflows[0].template.steps[0].by[0] names “area-leed”, which is not a Position of this Starter Kit.` | Copy the Position's `key` |
| `approvers` and `by` do not match | `contents.workflows[0].template.steps[0].by names 1 Position where “approvers” is 2: name one for each Approver, or none.` | One key in `by` for each Approver |
| The Approver's Position is for several people | `contents.workflows[0].template.steps[0].by[0] names “area-lead”, a Position for several people, where one person is needed.` | `"people": "one"` |
| The shop manager approves in a Workflow that has no `per` | `contents.workflows[0].template.steps[0].by[0] names “shop-manager”, a Position of the Repeat “shop”: outside that Repeat it means everyone in all its lines, and one person is needed here.` | Name a Position without `per`, or give the Workflow `"per": "shop"` |
| `per` names no Repeat | `positions[1].per names “shops”, which is not a Repeat of this Starter Kit.` | Copy the Repeat's `key` |
| `people` left out | `positions[0] needs the field “people”.` | Add `"people"` |
| A comma after the last field | `Expected a field name in double quotes.` | Delete that comma |
| A Dashboard Template without `per` suggests a Metric made once per shop | `contents.dashboards[0].template.slots[0].suggests names “takings”, made once per “shop”: a dashboard outside that Repeat takes it only in a Slot with “multiple”: true.` | Give the dashboard `"per": "shop"`, or use a widget that shows several Metrics and set `"multiple": true` on its Slot |

The checks do not tell you that `ziffr` is too low: a `ziffr.pack/3` file that says `">=0.20"` passes, and Ziffr 0.20 then refuses to read it.

To check a file before you upload it, in a copy of [Ziffr's code](https://github.com/ziffr/ziffr):

```sh skip="needs a copy of Ziffr's code and a Pack file of your own"
pnpm install
pnpm --filter @ziffr/pack build
node packages/pack/dist/cli.js check my.pack.json
```

## Upload it

**With My Starter Kits switched on:** open **Developer → Starter Kits**. On the draft, choose **More**, then **Upload changed JSON**, and pick your file. Ziffr checks it and lists what it removes, changes and adds. Nothing happens until you choose **Replace my draft**. For the examples:

| Upload | Adds | Changes |
| --- | --- | --- |
| Step 1 | The Position Area lead | The Workflow Template Weekly takings, and the Starter Kit's version |
| Step 2 | The Position Shop manager and the Repeat Shop | The Metric Takings, the Position Area lead, and what the Starter Kit says about itself: file format, version, summary and the Ziffr version it needs |

No draft yet? Under **Developer → Starter Kits**, choose **Import**, then **From a JSON file**. Keep the Starter Kit's `id`: a file with another id does not replace the draft.

**Without My Starter Kits:** an Owner or Admin can, on the Starter Kits page, [choose the file to install it](../user-guide/23-starter-kits.md#installing-from-a-file), or **Update from a file…** on the installed Starter Kit, which takes only a higher `version`. The Preview shows who does what.

Uploading publishes nothing. To give the Starter Kit to others, send them the file.
