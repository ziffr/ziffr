# 0151: First Steps in four chapters

Status: part 1 built; part 2 open

## Why

First Steps (specs 0067 and 0093) starts with a form to name a Workspace, so a new person meets settings before they meet Ziffr. It also asks nothing about them, and an invited person gets no start at all.

## What

One guided start in a warm, personal voice that greets people by first name, with a visible plan. It opens with a plan screen ("Welcome, <first name>.", the four chapters, **Let's start** or **Later**) and then runs four chapters under a progress bar:

1. **About you.** Name (prefilled from the account), what you do (Business Function), company (the Organisation's name), industry (Workspace Profile). Company and industry may be skipped, and the screen says why they are asked.
2. **Your Workspace.** What a Workspace keeps together, in plain words; name it, create it.
3. **Your first Metric.**
4. **Your first Dashboard.**

The rules of specs 0067 and 0093 stay: Finish later and resume, one more Workspace (`?another=1`, which starts at chapter 2), joinable Workspaces, the Organisation's placement, partner codes, trial facts, the import offer, the practice Workspace, waiting assistants and the demo and Showcase redirects.

### Invited people

Someone who accepted an Invitation gets a shorter start: "Hi <name>, you've been invited to <Workspace>", their name and what they do (not for a Guest), then only what they may do there: add the numbers they are asked for, create a Metric, look at Dashboards. **Later** ends it. They are led there from the Invitation page only; being added another way (domain join, the API) leads nowhere new.

## Decisions

- **Asked once.** About you writes the same Business Function as the Setup Guide's "About you" step, which is therefore ticked and prefilled. Finishing the invited start marks the Setup Guide as seen.
- **Nothing is saved before there is somewhere to save it.** Before the Workspace exists the answers stay in this browser. Creating it saves them through the core (`saveFirstStepsAbout`), which refuses everyone but the new Workspace's Owner and renames the Organisation only where they may.
- **The company names only a new Organisation.** Where the Workspace joins an existing one the field is not shown.
- **No migration.** Invited means an accepted Invitation in the Audit Log; done means the Setup Guide was seen.

## Part 1: the start

The plan screen, the progress bar, chapters 1 and 2 and the invited start. Chapters 3 and 4 show the screens First Steps had before (the first number, its first value, who sends it).

Done when: a new person and an invited person can get through at 390 and 320 wide, light and dark, and leaving and coming back resumes.

## Part 2: the first Metric and Dashboard

Chapter 3 embeds the create wizard of spec 0150; chapter 4 builds the first Dashboard with a choice of visualisations. Where the parts meet: `chapterOf` in `packages/core/src/first-steps-screens.ts` says which screen belongs to which chapter, `screens/registry.ts` maps a screen to its component, and the invited closing screen (`invited.tsx`) links to what part 2 may embed.
