# 0093 First Steps inside the app

**Status:** agreed (2026-12-08). Tracking issue #2231. Changes [spec 0067](0067-first-steps.md). Its words, rules and core operations stay unless this spec says otherwise.

## Problem

First Steps and "Use this pack" draw a side panel of their own, so a new person sees one layout while setting up and another afterwards.

## Solution

Both run inside the app's normal frame: the sidebar and main card on a computer, the tab bar on a phone. **Home** is marked in the sidebar. The route stays `/first-steps`.

The main area lists four steps, with one open:

| Step | Holds the screens | Once finished, its line shows |
| --- | --- | --- |
| 1 Your Workspace | `workspace` | The name, with **Change** |
| 2 Your first number | `sets`, `set`, `first`, `own`, and a set's guided set-up (spec 0068) | The set or Metric |
| 3 Send its first value | `value` | The value and period |
| 4 Who sends it from now on | `sender` | Who is asked, with **Change** |

- Above the list on steps 1 and 2: "Welcome to Ziffr" and one line. This replaces the separate welcome screen. The trial's facts stand under the list.
- Steps 2 and 3 have no **Change** after something was made, because changing an answer would delete nothing and could make a second Metric.
- `done` becomes the finished state: the list is gone and the first number shows, with the optional next steps.
- A step skipped with **Do this later** stays open in the list.
- **Start over** goes away. **Finish later** stays under the list.
- After **Create Workspace** the person stays on the list: step 1 is ticked and step 2 opens with "<name> is ready. Add your first number?".
- While there is no Metric, **Not now** stands in place of **Finish later**. It opens Metrics, whose empty state offers adding one, and notes that the person left, so Home does not lead them back.
- Someone who has a Workspace and creates one more (**New workspace**) stays in the steps, for the new Workspace.

## No "Who will use Ziffr?"

The question changed little: which suggestions and sets showed, an example name and one label. It is no longer asked.

- Step 1 is the Workspace name. `?step=who` opens `workspace`.
- Step 2 starts at `first` for everyone: the picks below, suggested numbers and ready-made sets, and "Define your own". `sets` is no longer the screen after **Create Workspace**.
- The second choice on `sender` reads "Someone else" for everyone.
- `workspaces.used_by` stays (no migration). Nothing new is written to it, and First Steps no longer reads it.

## Suggestions that fit

At the top of step 2 stand two optional picks: **Your area** (Business Function) and **Your industry** (Workspace Profile). They are no step of their own and nothing waits for them.

- Picking one saves it and reorders what step 2 shows: the suggested numbers, and up to three ready-made sets with their dashboards, each saying what matched. "Show all sets" stays.
- With neither picked, step 2 shows the general suggestions.
- The matching is what Ziffr already has (`recommendedPacks`, the Metric Catalog's suggestions). No new data, no model, no migration. Size and revenue are not asked.

## Before a Workspace exists

The frame shows without one: the sidebar's entries are visible and inactive, the Workspace's place reads "Your workspace" and follows the name as it is typed. **Sign out** and **Download my data** are in the person's menu. The frame reads nothing of any Workspace.

Someone starting one more Workspace (`?another=1`) gets the same state, with **Back to Home**, so that nothing of the current Workspace shows beside the new one.

## Kept

Ask to join, the Organisation choice, import from a Workspace Export, the refusal screens, answers kept in the browser, reload and Back, the invitation lock and the waiting-for-reply state.

## Tickets

1. #2232 The app frame without a Workspace, and First Steps inside it.
2. #2233 The four-step list, the finished state, and no "Who will use Ziffr?".
3. #2234 "Use this pack" inside the same frame.

Switch over together: no release shows a mix of the two frames.
