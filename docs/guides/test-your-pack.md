# Test your pack safely

Check a Starter Kit (a Pack file) for mistakes, then try it in a new Workspace, before anyone else uses it.

## Switch on Developer tools

Open your personal settings, **Profile**, and tick **Developer tools**. **Developer** then appears in your menu, above your name (on a phone, under **More**). It only shows or hides these pages; what you may do stays the same. Guests do not have it.

| Tab | What it is for |
| --- | --- |
| **Connect your assistant** | The first tab: why to connect an assistant such as Claude, how to connect it to this Ziffr, and the skills to download. |
| **Design** | The [Playground](view-designs.md): try out a View Design, the file that says how a widget draws your numbers. Trying saves nothing; download the file, or an Owner or Admin adds it to the Workspace. It needs a larger screen. |
| **Starter Kits** | Your own Starter Kit drafts: new, upload a file, edit, download. Only where Starter Kit drafts are switched on for you. |
| **Test** | Check a kit file, then try it in a new Workspace. |

## Check the file

1. Open **Developer → Test**.
2. Upload a `.json` file, or pick one of your drafts where drafts are switched on.
3. Choose **Check**. You see the mistakes in the file, or what it brings (Metrics, Dashboards, Decks, Workflows and more), where the numbers come from and what is still needed. Texts in the file that are aimed at AI assistants are listed, so you can check them.

A check writes nothing and reads nothing of your Workspace.

## Try it

1. Make a **New workspace** (Developer → Test links to it). It is a regular Workspace: it can send real messages to the people you ask, and it counts towards your plan.
2. With the new Workspace open, go to **Starter Kits** and choose **Import from file**. For one of your drafts, download its file first under **Developer → Starter Kits**.
3. Set the kit up and look around.
4. When you are done, delete the Workspace.

## Your assistant and the skills

**Developer → Connect your assistant** shows how to connect Claude to this Ziffr (the MCP Server). You say what you want in your own words and it creates Metrics and their schedules, records values, builds dashboards and sets Alerts, within what you allow; you check the result. It cannot delete a Metric, approve a value or change a deck. The tab also has three skills to download: build a Starter Kit, design a widget, and test a Starter Kit safely. In Claude Code, save each file as `.claude/skills/<name>/SKILL.md`. Claude cannot upload or install a kit or a design through this connection: you do that in Ziffr.
