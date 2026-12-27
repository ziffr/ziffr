# Marketplace guide

This guide explains the Marketplace and Starter Kits: what they are, which kinds there are, how to get one and keep it up to date, and how to contribute. What is on offer changes often, so it is not listed here. Look in Ziffr, under [Starter Kits](https://app.ziffr.net/settings/starter-kits), for what you can get today.

## What it is

A **Starter Kit** is a file of ready-made things for a Workspace. It holds no code, no value and no person. Setting one up gives you a working start in minutes, and everything it makes is yours to change.

The **Marketplace** is Ziffr's catalogue of Starter Kits, checked before they are listed. Your Ziffr shows them on the Starter Kits page when an Installation Admin has switched on the [Marketplace connection](../user-guide/29-installation-settings.md). Without the connection, the page shows the Starter Kits that come with your version of Ziffr, and nothing leaves your server. The file format and the package `@ziffr/pack` keep the older name Pack.

## Kinds of Starter Kits

By purpose:

| Kind | What it is for |
| --- | --- |
| For a kind of business | The numbers such a business usually follows |
| For a business function | The work of one team, such as finance or customer support |
| For a meeting or routine | A review with its slides and the Workflow that collects the figures |
| For another system | Numbers that a program sends through a [Feed](../user-guide/27-connections-and-data.md#feeds) instead of people typing them |
| Designs only | Looks, views or templates, with nothing to set up |

By what they hold. One Starter Kit can hold any mix:

| Item | What you get |
| --- | --- |
| Metric Catalog entries | Numbers with their name, description and how they are calculated |
| Dashboard, Widget and Deck Templates | Layouts to start from |
| Workflow Templates | Who is asked and when, checks and Approvals |
| View Designs and Analysis Recipes | Ways to draw and analyse numbers |
| Themes and a logo | Colours and fonts. Only an Owner can install a Starter Kit with a Theme |
| Set-up questions, Positions and Repeats | Who does what, and parts made once for each salesperson, site or shop |
| Guide | What it is for, what you need and first steps |

The preview of each Starter Kit lists every item, shows Sample Data and says [where its numbers come from](../user-guide/23-starter-kits.md#where-a-starter-kits-numbers-come-from).

## Find and install

Owners and Admins add Starter Kits. Members see the installed ones. Guests do not have the page.

1. Open **Starter Kits** in the sidebar's **Workspace** group, and the **Find a Starter Kit** tab.
2. With the Marketplace connection on, you can [search and filter](../user-guide/23-starter-kits.md#search-filters-and-tags) by Business Function, industry, company size, kind of customer and tag.
3. Open a Starter Kit, or **What's inside** on its card, and read the preview.
4. Choose **Use this Starter Kit** and answer the questions. One with nothing to set up has **Add to my Workspace** instead.

Nothing is made and nobody is asked before the last button. See [Use this Starter Kit](../user-guide/23-starter-kits.md#use-this-starter-kit).

To try one first, set it up in your Nordwind Workspace, "Nordwind Demo". Then open **Installed**, **More** on its row, and **Fill with made-up numbers** (see [Made-up numbers](../user-guide/23-starter-kits.md#made-up-numbers-in-a-nordwind-workspace)).

To add a file somebody gave you, choose **Import from file**, read the preview and tick **I add a file the Marketplace did not check.** See [Installing from a file](../user-guide/23-starter-kits.md#installing-from-a-file).

## Keep up to date and remove

| You want to | What to do |
| --- | --- |
| Add a salesperson, site or shop later | On **Installed**, open **More** and choose **Add a …** ([Add a line](../user-guide/23-starter-kits.md#add-a-line)) |
| Update | Follow the **Version …** line on the row, or **More**, then **Update from a file…**. New versions are offered and never applied by themselves, and what you changed stays yours ([Updating](../user-guide/23-starter-kits.md#updating-a-starter-kit)) |
| Remove | **More**, then **Uninstall…**. Read what goes and what is kept. What nobody changed and nothing uses is removed, and what you made from it stays ([Uninstalling](../user-guide/23-starter-kits.md#uninstalling-a-starter-kit)) |
| Report a wrong or copied one | **Report this Starter Kit** ([Reporting](../user-guide/23-starter-kits.md#reporting-a-starter-kit)) |

A Starter Kit that the Marketplace [withdraws](../user-guide/23-starter-kits.md#a-withdrawn-starter-kit) stays installed and gets no more updates.

## Contribute

Publishing on the Marketplace is not open to other people yet. You can still do the following.

### Share a file

1. Make the file. On **Starter Kits**, open **Installed** and choose [**Export as Starter Kit…**](../user-guide/23-starter-kits.md#export-as-starter-kit). Where [My Starter Kits](../user-guide/23-starter-kits.md#my-starter-kits) is switched on, make a draft there and choose **Download JSON**.
2. Leave out names of colleagues from any text you type, and use only a logo you may share.
3. Send the file. The person who adds it is told that the Marketplace did not check it.

Choose `CC-BY-4.0` (others may use and change it, naming you) or `MIT` as its license. See [Licenses](packs.md#licenses).

### Improve or propose a Starter Kit that comes with Ziffr

Ziffr's own Starter Kits are files in the [`packs` folder](../../packs/README.md) of the public repository.

1. For a new one or a large change, [open an issue](https://github.com/ziffr/ziffr/issues) first.
2. Change the file and raise its version.
3. Check it:

```sh skip="needs a checkout of the repository and a file name"
pnpm --filter @ziffr/pack build
node packages/pack/dist/cli.js check packs/<file>
```

4. Open a pull request. [CONTRIBUTING](../../CONTRIBUTING.md) says how, including the license agreement you accept on your first one.

### Write one

| You want to | Read |
| --- | --- |
| Write or check the file by hand | [Writing a Starter Kit](packs.md) |
| Add the guide, logo and number sources | [For Starter Kit creators](pack-creators.md) |
| Ask who approves, or repeat it per shop | [Add a role to a Starter Kit file](add-a-role.md) |
| Start from slides | [Turn a PowerPoint into a Starter Kit](powerpoint-to-pack.md) |
| Run a Marketplace of your own | [Marketplace contract](../reference/marketplace.md) |

### Publishing from Ziffr

Where it is open to you, you publish from the **Publish** step of a draft under My Starter Kits, with your email address and an authenticator app. It works only while the Marketplace connection is on, and never in a Nordwind Workspace. See [Publish](../user-guide/23-starter-kits.md#publish).

## Showcases

A **Showcase** is something else: a made-up Organisation with Workspaces, people, numbers, Dashboards and Decks, built to show Ziffr to one business or person. It is not listed in the Marketplace.

| You want to | Read |
| --- | --- |
| Write a Showcase File | [Writing a Showcase File](showcases.md) |
| Build one on a Showcase service | [Running Showcases with a Showcase Key](showcase-service.md) |
| Manage your Showcases on screen | [Showcases](../user-guide/24-showcases.md) |

## Related

- [Starter Kits](../user-guide/23-starter-kits.md): every screen and button.
- [Templates](../user-guide/07-templates.md): the Metric Catalog, templates and Themes.
