# 0151: First Steps in four chapters

Status: built

## Why

First Steps (specs 0067 and 0093) starts with a form to name a Workspace, so a new person meets settings before they meet Ziffr. It also asks nothing about them, and an invited person gets no start at all.

## What

One guided start in a warm, personal voice that greets people by first name, with a visible plan. It opens with a plan screen ("Welcome, <first name>.", the four chapters, **Let's start** or **Later**) and then runs four chapters under a progress bar.

**Name first.** Where sign-in gave no real name (`usableName` returns ""; an email sign-up, usually), one short screen comes before the plan: "Hi, I'm glad you're here. What should I call you?" The name is saved to the profile at once (`saveStartingName`, which needs no Workspace), the plan greets by first name, and About you does not ask it again. With a name from Google or Microsoft the screen is skipped and About you shows the name, prefilled, to correct it. A name is taken for the mailbox only when written exactly like it, so "Sara" for sara@ is a name. The chapters:

1. **About you.** Name (prefilled from the account), what you do (Business Function), company (the Organisation's name), industry (Workspace Profile). Company and industry may be skipped, and the screen says why they are asked.
2. **Your Workspace.** What a Workspace keeps together, in plain words; name it, create it.
3. **Your first Metric.**
4. **Your first Dashboard.**

The rules of specs 0067 and 0093 stay: Finish later and resume, one more Workspace (`?another=1`, which starts at chapter 2), joinable Workspaces, the Organisation's placement, partner codes, trial facts, the import offer, the practice Workspace, waiting assistants and the demo and Showcase redirects.

### Invited people

Someone who joins a Workspace, by Invitation, company domain or any other way, gets a shorter start, after the same name screen where needed: "Hi <name>, you've been invited to <Workspace>", their name and what they do (not for a Guest), then only what they may do there: type the numbers they are asked for, or create a Metric with the wizard; then their first Dashboard; else look at the Dashboards. **Later** ends it.

## Decisions

- **Asked once.** About you writes the same Business Function as the Setup Guide's "About you" step, which is therefore ticked and prefilled. Finishing the invited start marks the Setup Guide as seen.
- **Nothing is saved before there is somewhere to save it.** Before the Workspace exists the answers stay in this browser. Creating it saves them through the core (`saveFirstStepsAbout`), which refuses everyone but the new Workspace's Owner and renames the Organisation only where they may and only while it carries the name it was given by itself.
- **The company names only a new Organisation.** Where the Workspace joins an existing one the field is not shown. Once the Workspace exists, About you still asks whoever may rename the Organisation while it carries the name it was given by itself, so a company that could not be saved is not lost.
- **Area and industry are asked once.** The first Metric's suggestions and sets are ordered by the saved answers; the chapter asks nothing about them again.
- **Two facts are stored** (migrations `20271301000000_first_dashboard.sql` and `20271302000000_short_start_existing_members.sql`): `setup_guides.first_dashboard_at` says First Steps is done, `memberships.short_start` says who gets the short start. No reading of the Audit Log. Workspaces and people from before are set so that nothing opens for them: every membership that exists at the upgrade, however the person joined, has no short start (the second migration clears the ones the first one set for past accepted Invitations).
- **The first Dashboard** is made by `createFirstDashboard` (core, Actor first): the Metrics the person owns or is asked for and may see, at most six, as one of three looks. Keys, the demo and Guests are refused.

## Part 1: the start

The plan screen, the progress bar, chapters 1 and 2 and the invited start. Chapters 3 and 4 show the screens First Steps had before (the first number, its first value, who sends it).

Done when: a new person and an invited person can get through at 390 and 320 wide, light and dark, and leaving and coming back resumes.

## Part 2: the first Metric and Dashboard

Chapter 3 is the create wizard of spec 0150 (`NewMetric` with an `onboarding` prop), without Calculated, with the catalog and the sets as ways to start and an optional first number for a person who sends it themself. Chapter 4 offers Big number, Line over time and Bars, previews each, creates the Dashboard and opens it.

**Previews.** From three periods with a value, all three looks show the person's own numbers. With one or two, Big number shows the real one and Line over time and Bars show example figures; with none, all three show examples. Examples are greyed, labelled "Example, not your numbers" (read out with the choice), made in the browser only, and never saved or sent; the created Dashboard shows real data only. **Add earlier months** (the word follows the Metric's period) is offered to a person who submits the first Metric: up to four past periods that hold nothing yet, typed or pasted, recorded by `addEarlierValues` (core) through the paste operation as history where the person may, with the same checks as Paste history. Resume: the Dashboard chapter once there is a Metric, finished once the first Dashboard is made. `chapterOf` in `packages/core/src/first-steps-screens.ts` says which screen belongs to which chapter and `screens/registry.ts` maps a screen to its component.
