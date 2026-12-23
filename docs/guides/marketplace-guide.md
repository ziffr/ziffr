# Marketplace guide

This is the book for Starter Kits: use one to get a working set-up in minutes, or make one to give to other people. It takes you through both, task by task; [Starter Kits](../user-guide/23-starter-kits.md) describes every screen and button.

A **Starter Kit** is a file of ready-made things for a Workspace: Metric Catalog entries, Dashboard, Widget and Deck Templates, View Designs, Analysis Recipes, Workflow Templates and Themes. It holds no code, no value and no person. The **Marketplace** is Ziffr's catalogue of checked Starter Kits, and of programs outside Ziffr that work with it. The file format, `pack.json` and `@ziffr/pack` keep the older name Pack.

You find Starter Kits under [Starter Kits](https://app.ziffr.net/settings/starter-kits), in the **Workspace** group of the sidebar. Owners and Admins add them. Members read the installed ones. Guests do not have this page.

## Find a Starter Kit

1. Open **Starter Kits** and the **Find a Starter Kit** tab.
2. Look at the cards: each has a name, a sentence and what it brings.
3. Open **What's inside** on a card for the full description.

| Marketplace connection | What the tab lists |
| --- | --- |
| Off | [Ziffr's own Starter Kits](../user-guide/23-starter-kits.md#ziffrs-own-starter-kits), which come with your version of Ziffr |
| On | [Starter Kits from the Marketplace](../user-guide/23-starter-kits.md#from-the-marketplace), with search, filters and tags |

## Set up a Starter Kit

Sara Lindqvist, founder of Northwind, wants the weekly forecast call to run by itself. An Owner does this, because the Sales forecast holds Themes.

1. On the **Sales forecast** card, choose **Use this Starter Kit**.
2. Look at the preview with Sample Data, and choose **Use this Starter Kit** again.
3. **Who is in your sales team?** Give each salesperson a line.
4. **Who approves the figures?** Pick the sales lead, such as Anna Weber.
5. **What is each quota this quarter?** Type the figures, or choose **Add later**.
6. **Where do the numbers come from?** Choose **People type them** or **From our system or a spreadsheet**.
7. Read **Ready to start?**: who is asked, when, and what Ziffr makes.
8. Choose **Set it up** (or **Set up and ask**, which also sends the first request).

The next page says that the Sales forecast is set up and who is asked, with links to **Open the dashboard** and **Open the slides**. Other Starter Kits ask fewer or other questions. One with nothing to set up has **Add to my Workspace** instead. See [Use this Starter Kit](../user-guide/23-starter-kits.md#use-this-starter-kit).

## Try it with made-up numbers

Do this in your Practice Workspace, "Nordwind Demo", so real numbers are never mixed with made-up ones.

1. Set up a Starter Kit there, as above. A Practice Workspace takes no new people: pick yourself or one of the made-up people.
2. Open the **Installed** tab, then **More** on the Starter Kit's row.
3. Choose **Fill with made-up numbers**.

A line says how many Metrics were filled. Open the dashboard to see them. See [Made-up numbers](../user-guide/23-starter-kits.md#made-up-numbers-in-a-practice-workspace).

## Add a file somebody gave you

1. On **Starter Kits**, choose **Import from file** and pick the file.
2. Read the preview. It says **Uploaded file. The Marketplace did not check it.**
3. Tick **I add a file the Marketplace did not check.**
4. Choose **Use this Starter Kit**, or **Add to my Workspace** when there is nothing to set up.

If Ziffr refuses the file, it names every problem with its line and installs nothing. See [Installing from a file](../user-guide/23-starter-kits.md#installing-from-a-file).

## Add a salesperson, site or shop later

1. On **Installed**, open **More**.
2. Choose **Add a …**, such as **Add a Salesperson**.
3. Name the new line, pick the people and confirm what they will see.

See [Add a line](../user-guide/23-starter-kits.md#add-a-line).

## Update a Starter Kit

New versions are offered and never applied by themselves.

1. On **Installed**, open **More** and choose **Update from a file…**, or follow the **Version …** line on the row.
2. Read what would be added, changed or removed.
3. Tick the confirmation for a file, and choose **Update to** the version.

What you changed stays yours. See [Updating a Starter Kit](../user-guide/23-starter-kits.md#updating-a-starter-kit).

## Uninstall a Starter Kit

1. On **Installed**, open **More** and choose **Uninstall…**.
2. Read what is **Removed** and what is **Kept**, then choose **Uninstall**.

Ziffr removes what nobody changed and nothing uses. Metrics, dashboards, decks and Workflows made from it stay. See [Uninstalling a Starter Kit](../user-guide/23-starter-kits.md#uninstalling-a-starter-kit).

If a Marketplace Starter Kit is wrong or copies someone's work, [report it](../user-guide/23-starter-kits.md#reporting-a-starter-kit). A [withdrawn Starter Kit](../user-guide/23-starter-kits.md#a-withdrawn-starter-kit) stays installed and gets no more updates.

## Make a Starter Kit from your Workspace

Anna Weber, Northwind's head of sales, wants other offices to start with the same forecast. Everyone but Guests can export.

1. On **Starter Kits**, open **Installed** and choose **Export as Starter Kit…**.
2. Tick the Metrics, Dashboard, Deck and Workflow Templates, View Designs and Themes to take.
3. Fill **Name**, the **Id** (your handle and a slug, such as `northwind/forecast`), **Version**, **Author**, **Summary** and **License**.
4. Choose **Next: describe it**.
5. For each number that takes values, say where it comes from. Add a guide and set-up questions if you like.
6. Choose **Try it** to walk through the set-up with made-up people, then **Back to the export**.
7. Choose **Download Starter Kit**.

The file holds descriptions and layouts, never a value or a person, and only Metrics you see. Words you typed into a text go in as written, so leave out names of colleagues. See [Export as Starter Kit](../user-guide/23-starter-kits.md#export-as-starter-kit).

Where [My Starter Kits](../user-guide/23-starter-kits.md#my-starter-kits) is switched on, it takes the place of the export. [**Create a Starter Kit**](https://app.ziffr.net/settings/starter-kits/new) takes dashboards, decks, Workflows, widgets, Themes and Metrics directly, and keeps a draft that only you see.

## Give it roles, lists or slides

- To have someone approve a number, or to make it once per shop, [add a role to the file](add-a-role.md).
- To start from slides, [turn a PowerPoint into a Starter Kit](powerpoint-to-pack.md).
- To write or check the file by hand, see [Writing a Starter Kit](packs.md).
- For the logo, the guide and the checks, see [For Starter Kit creators](pack-creators.md).

## Choose a license

1. In **License**, choose `CC-BY-4.0` (others may use and change it, naming you) or `MIT`. A draft under My Starter Kits shows them as **CC BY 4.0** and **MIT**.
2. Put in only texts and a logo you may share. A logo stays yours: the license does not cover it.

The export also offers `Ziffr-Pack-1.0`, which is for paid Starter Kits once those exist. See [Licenses](packs.md#licenses).

## Share or publish it

**Share the file.** Send it to the person. When they import it, they are told that the Marketplace did not check it.

**Publish it.** Publishing on the Marketplace is not open to other people yet. Where it is, it starts on the **Publish** step of a draft under My Starter Kits:

1. Finish the steps **What's in it**, **Tell people**, **Set-up questions** and **Preview**.
2. On **Publish**, put right everything under **Still missing**, then choose **Open the publishing tab**.
3. Choose **Open the Marketplace window**, confirm your email address, set up your publisher name and authenticator app the first time, and press **Publish** with your code.

It works only while the Marketplace connection is on, and never in a Practice Workspace. The Marketplace checks the file, may hold it for a person to look at, and signs what it lists. A published Starter Kit shows who published it and whether a person looked at that version. A publisher who started recently is marked **New creator**. See [Publish](../user-guide/23-starter-kits.md#publish) for the statuses.

**Publish an update.** Change the draft and publish again. Ziffr sets the version number, and whoever installed the Starter Kit is offered the new version.

To build or run a Marketplace of your own, see the [Marketplace contract](../reference/marketplace.md).

## Limits

| Limit | Value |
| --- | --- |
| A file you import | 1 MiB |
| Items in a Starter Kit | 200, and 50 of each kind |
| Drafts in My Starter Kits | 20 per person |
| A logo | 128,000 bytes, 512 pixels a side |
| Lines of a list | 50, fewer if the Starter Kit says so |

## Showcases

A **Showcase** is something else: a made-up Organisation with Workspaces, people, Metrics, numbers, Dashboards and Decks, built to show Ziffr to one business or person. It holds no real name or value. You describe it in a **Showcase File**, which can name Starter Kits to set up. It is not listed in the Marketplace.

| You want to | Read |
| --- | --- |
| Write a Showcase File, starting with an interview | [Writing a Showcase File](showcases.md) |
| Build one on a Showcase service and hand out access | [Running Showcases with a Showcase Key](showcase-service.md) |
| Manage your Showcases on screen | [Showcases](../user-guide/24-showcases.md) |

## Related

- [Starter Kits](../user-guide/23-starter-kits.md): every screen and button.
- [Templates: starting points](../user-guide/07-templates.md): the Metric Catalog, templates and Themes a Starter Kit can bring.
