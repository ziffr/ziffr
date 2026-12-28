# Test your pack safely

Try a Starter Kit (a Pack file) in your own Nordwind Workspace, with made-up numbers, before anyone else sees it.

## Switch on Developer tools

Open your personal settings, **Profile**, and tick **Developer tools**. **Developer** then appears in your menu, above your name (on a phone, under **More**). It only shows or hides these pages; what you may do stays the same. Guests do not have it.

| Tab | What it is for |
| --- | --- |
| **Design** | The [Playground](view-designs.md): write a View Design and try it. It needs a larger screen. |
| **Starter Kits** | Your own Starter Kit drafts: new, upload a file, edit, download. |
| **Test** | Install a kit into your Nordwind Workspace and check it. |
| **Connect** | Connect Claude to this Ziffr, and download the skills. |

## Test it

1. Open **Developer → Test**.
2. Pick one of your drafts, or upload a `.json` file.
3. Choose **Install and check**. You see how many Metrics, Dashboards, Decks and Workflows were installed, and every mistake or thing to look at.
4. Choose **Open it** to look around in your Nordwind Workspace.
5. When you are done, choose **Remove the test copy**. Its Metrics, numbers, dashboards, decks and Workflows are deleted from your Nordwind Workspace.

Your real Workspace is not changed, and nothing is sent to anyone.

## What a test does not do

- A test only replaces or removes copies it installed itself. A kit you set up another way under the same id stays as it is: uninstall it there first, or give your file another id.
- A kit with a price is not tested, because installing it would start a Kit Trial. Test a copy of the file without the price.
- The Nordwind Workspace holds a limited number of Metrics. A large kit is installed in part, and the result says where it stopped.
- Texts in the file that are aimed at AI assistants are listed in the result, so you can check them.

## Claude and the skills

**Developer → Connect** shows how to connect Claude to this Ziffr (the MCP Server). It also has three skills to download: build a Starter Kit, design a widget, and test a Starter Kit safely. In Claude Code, save each file as `.claude/skills/<name>/SKILL.md`. Claude cannot upload or install a kit or a design through this connection: you do that in Ziffr.
