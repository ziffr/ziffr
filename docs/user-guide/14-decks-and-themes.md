<!-- part: Screen by screen -->
<!-- screens: apps/web/src/app/decks/**, apps/web/src/app/themes/**, apps/web/src/decks/**, apps/web/src/components/theme-picker.tsx, apps/web/src/components/theme-scope.tsx -->
<!-- covers: packages/core/src/decks.ts, packages/core/src/deck-*.ts, packages/core/src/standard-themes.ts, ee/own-powerpoint/src/*.ts; terms: Deck, Theme, Snapshot, Own PowerPoint, Fill Spot, Period Rule, Filled Copy -->
# Decks and Themes

A **Deck** is a set of 16:9 slides with your numbers, for a board meeting or a weekly review. Ziffr **makes** it from your Metrics: you pick a Deck Template or a dashboard, choose which slides show, and write headlines and answers where you want your own words. You present it in Ziffr, share it, and download it for PowerPoint, Keynote or Google Slides, or print it as a PDF. A **Theme** decides how your dashboards and decks look: colours, fonts, cards and what every slide shows. A **Font Set**, picked under **Fonts**, can take the place of the Theme's fonts.

Ziffr had a slide editor, in which people drew decks themselves, and no longer has it. A deck made with it is kept: see [Decks made with the old editor](#decks-made-with-the-old-editor).

The owner of a deck sees every Metric on its slides. When someone adds a slide with a Metric that the owner or a person the deck is shared with cannot see yet, Ziffr first asks "N people will also see this Metric. Add it?"; **Add** adds the slide, **Cancel** adds nothing.

Open **Decks** in the sidebar. Owners, Admins and Members can make decks. Guests only see decks that someone shared with them: they get no **New deck** and no **App Content** link, and an empty list says "Nothing has been shared with you yet. Ask whoever invited you." App Content is the third section of the [Appearance page](17-your-settings.md#appearance); it opens from the **App Content** link on the Decks page, or next to the theme picker on any deck or dashboard. Everyone can look at it, but only Owners and Admins change App Content.

## The Decks page

The page lists every deck you made and every deck someone shared with you. Each card shows a small picture of the deck's first slide (its cover, in the deck's Theme; a deck without a cover shows a plain box), the deck's name and when it was last changed. A deck that Ziffr makes says **Slides made by Ziffr**; an older one says **Made with the old editor**. On a deck from someone else, the card also says who it is from and what you may do: "you can edit it" or "you can present it".

- **Open a deck** by choosing its card. If you may change it, a made deck opens on [its own page](#changing-a-made-deck); if you may only present it, it opens for presenting. A [deck made with the old editor](#decks-made-with-the-old-editor) opens on a page that lists its words.
- **Make a deck from a Deck Template**: choose **From a Deck Template** (see [From a Deck Template](#from-a-deck-template)). The button shows when there is a Deck Template you can use, one your team saved or one a Starter Kit brought.
- **Make a deck from a dashboard**: pick the dashboard in the list under **Dashboard to make a deck from** and choose **Make a deck from a dashboard** (see [From a dashboard](#from-a-dashboard)). On a dashboard the same is the button **Make a deck** beside **Present** (also in the **⋯** menu under **Make a deck…**).
- **Start from a Starter Kit** (Owners and Admins): an empty page offers it, and it opens [Starter Kits](19-starter-kits.md). Once you have decks, the same link is called **From a Starter Kit** and is in the **New deck from a Deck Template** window, or beside **New deck** while there is no Deck Template.

If you follow a link to a deck that is not shared with you, Ziffr says "This deck isn't shared with you" and lets you ask its owner for access.

## Making a deck

The new deck is yours; nobody else sees it until you share it. Guests cannot make decks.

### From a Deck Template

Choose **From a Deck Template**, pick a template, and pick a Metric for each of its Slots, once even when several slides show it. A Slot starts filled when you see the Metric the template was saved with, or one with exactly the Slot's name. Choose **Create deck**. The deck takes the template's fonts, and its Theme if the Workspace still has it, and changing the deck never changes the template.

The **Sales forecast** and **Board meeting** [Starter Kits](19-starter-kits.md) bring templates that Ziffr makes slides from, **Weekly forecast meeting** and **Quarterly board meeting**. If you added one of these Starter Kits before, an Owner or Admin takes the Starter Kit's update on the Starter Kits page first.

A slide your Metrics cannot carry, such as a mosaic of a Metric without a Breakdown, is not made, and a slide with room for less may show less. Ziffr then lists each such slide with the reason before you choose **Open the deck**.

A Deck Template saved from a deck drawn in the old editor still works: Ziffr makes its own slides about the Metrics you pick, and leaves out the template's words and layout. One with no Slot to fill makes no deck.

### From a dashboard

Ziffr makes a deck named after the dashboard with these slides: a cover, a summary of up to four Metrics, one chart for each Metric while there is room, a table of all of them, their definitions, and **About these slides**.

**Offered numbers in a deck.** A deck can use Metrics another Workspace of your Organisation offers to you, up to 20 in one deck, in the slides that can carry them. A slide that needs more than an offer carries says so when you pick it. If an Offer ends, only the slides that used it go dark, and say "No longer available"; the other slides stay. A Snapshot keeps its numbers for the members of your Workspace only. When you download the deck as PDF or PowerPoint for yourself, every slide with an offered number says so in its source line (see [Offered Metrics](21-offered-metrics.md)). A deck shared with someone outside the members shows no offered number unless the Offer was switched on for people beyond the members.

**You must see every Metric of the dashboard.** If it shows one you cannot see, Ziffr makes no deck and says "This dashboard shows a Metric you cannot see, so no slides are made from it." Ask the Metric's owner to share it with you, or ask someone who sees them all to make the deck and share it.

A Widget added to the dashboard later does not appear in the deck: make the deck again.

### From a Snapshot's numbers

**Make a deck…** on a dashboard or a Snapshot offers two kinds of deck, and you choose one before it is made:

| Choice | What you get | The default on |
|---|---|---|
| **Live numbers** | A deck Ziffr makes from the Metrics of the dashboard as it is now (see [From a dashboard](#from-a-dashboard)). The numbers change as values are recorded or corrected. You must see every one of the Metrics. | a dashboard, and a Snapshot that is still a draft |
| **A Snapshot's numbers** | A cover, then one slide for each part of the Snapshot that draws a Metric you may see. The numbers never change. The deck is named after the dashboard and the period. | a Snapshot that has been shown |

Only shown Snapshots are offered. While there is none, the panel says to take one and show it.

### Adding a Snapshot to a deck

On a Snapshot that has been shown, **Add to a deck…** puts its slides at the end of a deck you own or may edit, or of a **New deck**. Nothing already on the deck changes. You need to be able to create things in the Workspace (Guests cannot) and to open the Snapshot; any role on its dashboard is enough. Adding the same Snapshot twice adds it twice. A deck takes parts from at most 20 Snapshots.

Each part becomes one slide, drawn as a chart or a table, with the part's title as its headline and the line "Numbers as of …" with the dashboard and the period. A made deck holds at most 40 slides, so a Snapshot that does not fit is refused. Not carried: the Snapshot's opening part and its introduction, sentences written on its Widgets, notes and other parts that draw no Metric, and a part with more than 12 Metrics. Such a slide does not say "Corrected since".

- **The numbers stay.** A value corrected or recorded later, or a changed target, changes nothing on the slide.
- **Each person sees only what the Snapshot would show them.** Sharing the deck opens none of it: someone gets such a slide only if they may open that dashboard, the Snapshot is shown, and they may see every Metric the part draws. Otherwise the slide is left out, and the deck says how many slides are. To let an audience see them, ask each dashboard's owner to share it.
- **A deleted Snapshot takes its numbers with it.**
- **Not carried elsewhere.** View Links, Deck Templates, Starter Kits and the Workspace Export never carry these slides.

### The slides Ziffr makes

| Slide | What it shows |
|---|---|
| **Cover** | The deck's name, the period and an agenda made from the headlines. |
| **Summary** | Up to four figures and one chart ([Compact](#compact): up to seven). |
| **Chart** | One or two Metrics as [columns or a line](#how-a-chart-is-drawn), with the target. |
| **Table** | Every figure: the latest period, the one before, the change, the trend, and whether it is on target. |
| **Gap table** | Two Breakdowns, or a Total and its parts, with the difference. |
| **Bridge** | The change since the period before, a step for each part. |
| **Mosaic** | Columns as wide as their share, cut into their parts. |
| **Driver tree** | A Derived Metric and what its formula reads. |
| **Questions** | Up to three questions with the answers you type. |
| **Definitions** | Each Metric and how it is defined. |
| **About** | **About these slides**: always last, and it cannot be changed, hidden or moved. |

#### How a chart is drawn

Unless you choose, Ziffr picks for each Metric. **Columns** for amounts that add up over periods, such as sales or sign-ups. A **line** for levels, rates and percentages: a Metric in %, a Rating, or one whose periods are combined as an average, as the last value or not at all (satisfaction, uptime, headcount). A line also where the chart shows more than 16 periods. A chart with a filled part, a reference line or figure cards beside it stays columns. This holds for decks you made earlier too, unless the deck says which to draw.

Where a Metric has a Breakdown, you can choose a chart of its parts in the newest period instead: **Ranked bars** shows the largest parts as bars, largest first; **Part of the whole** shows one bar cut into its shares, with a list of the parts. Smaller parts are summed as **Other** where the Metric's values add up. Both are offered only where every Metric of the chart has parts that fit, and neither shows a target.

**In the charts**, a Metric with a target shows it: a thin line across the columns, stepping up or down where it changes (a dashed line beside a line chart), named at the end with the newest figure. The newest period is in the deck's colour, earlier ones in a soft shade of it. A slide with one chart says the newest change over it, on the same period a year before where the chart shows that period, else on the period before; a change of nothing is not noted. Without a target, a dashed average appears only where the values go up and down around a level. Bridges, driver trees and tables name the target too; a mosaic shows shares, so it has none.

You cannot add or reorder slides yet. Ziffr writes each headline from the numbers and never claims a cause. While the newest period is still running, the headline speaks of it too, with "so far", so it names the same period as the figures under it. A table shows the latest value in bold, colours a change for the better or worse, and shades a row that is off target. A long table goes on to another slide. A slide reads only the Metrics it was made with, each time it is shown; where the numbers can no longer carry it, it says so.

**About these slides** says that Ziffr made them and when, that changes to a downloaded file stay in that file, and for each Metric where its numbers come from (typed in, a connected system or calculated), the latest period and a link that asks for sign-in. It names no people, Feeds or email addresses.

## Changing a made deck

The deck's page has its name as the title (type in it to rename the deck), one dark **Present** button, and a quiet row after it: **Share** and **View links** for the owner, an **Export** menu with the downloads, **Print or PDF** and **Save as Deck Template…**, and a **⋯** menu with **Clear answers** and, for the owner, **Delete deck…**. Under the title a small line says **Saved**, **Saving…** or **Unsaved changes**. Below it, a **Look** panel holds the settings of the whole deck, and then the slide editor. It shows one slide large, with its fields beside it (under it on a narrow screen), and a strip of all slides in small to pick from; a hidden slide is faded and marked there. **Previous** and **Next** step through the slides, and so do the left and right arrow keys while no field has the cursor. The address keeps the selected slide, so reloading the page returns to it.

| Field | What it does |
|---|---|
| **Name** | The deck's name, the title of the page. |
| **Design** (in **Look**) | **Band** puts the headline in a top band; **Column left** and **Column right** add a side column; **Takeaway bar** names the sections on top, with the so-what in a bottom bar; **Editorial** rules off large headlines and names the section top right; **Open** has no filled area, the so-what in columns underneath; **Big number** sets one figure large at the left: the slide's own, or how many of its Metrics are on target. Slides with neither use the width. **Compact** is dense: the sections as tabs, and [more figures on a slide](#compact). Applies at once. |
| **Emphasis** (in **Look**) | **Strong** fills that area (**Open**: the bottom rule; **Big number**: the rule above the figure; **Compact**: the rule above the foot) with the Theme's cover colour; **Quiet** keeps it pale. A plain download is always plain. |
| **App Content** (in **Look**) | The Theme: colours, logo and footer words of every slide. The first choice is the team default. Owners and Admins change the App Content itself, behind **Edit App Content**. Applies at once. |
| **Fonts** (in **Look**) | **From the Theme (…)**, or **Team default (…)** where the team has one, picks no fonts of the deck's own. Any other choice is a [Font Set](#fonts-of-a-deck). Applies at once. |
| **Footer** (in **Look**) | A footer for this deck only. Empty uses the Theme's footer. |
| **Show** (on a slide) | Untick to leave the slide out of the presentation, the print and the downloads. The cover and the last slide are always shown. |
| **Enlarge** (on a slide) | Shows the slide larger in a window. Escape or **Close** shuts it. |
| **Headline** (on a slide) | Your own headline, up to 140 characters, as typed: it has no placeholders. Empty means Ziffr writes it. |
| **Type** (under **Chart**, on a chart, summary or table slide) | **Automatic**, **Columns**, **Line**, **Ranked bars**, **Part of the whole** or **Table**: see [How a chart is drawn](#how-a-chart-is-drawn). Only the choices that fit the slide's Metrics are offered. **Table** turns a chart slide into a table slide and back, with the same Metrics. Not offered where the chart can only be columns. |
| **Periods in the chart** (on a chart or summary slide) | How many periods the chart shows, the newest last. Automatic is 8. Not offered for Ranked bars and Part of the whole. |
| **Show target** (on a chart or summary slide) | Draws the target, where the Metric has one. On by default. Not offered for Ranked bars, Part of the whole and Table. |
| A question's box | Your answer, up to 400 characters in at most four lines. The questions come with the template. |

There is no Save button: the page saves a moment after you stop typing, and at once when you pick a design, emphasis, App Content or Fonts. If a save is refused, the line says **Not saved** with **Try again**. **Present** and **Print or PDF** show the saved deck: if something has not saved yet, Ziffr asks before leaving. An answer shows the day it was written once a newer period has begun. **Clear answers** empties and saves all answers at once, ready for the next meeting.

Editors change the form; Viewers only present and download. If a slide uses a Metric you cannot see, the page says "1 slide is left out: it shows a Metric you cannot see." (or how many), and nothing of that slide reaches you, neither its headline nor its answers. You cannot add or reorder slides on this page.

### Fonts of a deck

A deck has its fonts picked apart from its colours: **Fonts** stands beside its **Theme**. Whoever may change the Theme may change them. The deck is drawn in the first of its own pick, the team default **Fonts** and the Theme's fonts: on its page, when presenting, in print, in downloads and on View Links. A frozen View Link keeps the fonts it was made with. Versions keep the deck's own pick; going back to a Version without one clears it.

The **PowerPoint or Keynote** file of a deck that Ziffr makes uses Arial and Georgia, which any computer has, so there the fonts change only serif or sans: **Editorial** is Georgia throughout, **Classic** has Georgia headlines, every other Font Set is Arial.

A made deck has no Versions panel yet and is not carried by a [Workspace Export](16-workspace-settings.md#from-a-workspace-export).

**Adding a Widget.** From a dashboard or a story, choose **Add to…** → **Deck…** in a Widget's **⋯** menu and pick a made deck, or **New deck**. The Widget becomes a new slide at the end (before **About these slides**), and the deck opens. One or two Metrics make a chart slide, a chart each, as a line where the Widget draws a line; three to twelve Metrics, or a table or scoreboard Widget, make a table slide. The Widget's title becomes the slide's headline; without a title, or with one longer than 140 characters, Ziffr writes it. The slide takes the Metrics and the title only, not the Widget's other settings. A Widget that follows a Tag brings the Metrics you see now, and the slide does not follow the Tag. A Note Widget, a Widget with more than twelve Metrics, and a deck that has 40 slides already are refused. You need to own the deck or be its Editor, and to see every Metric of the Widget. Everyone the deck is shared with then sees the slide and its Metrics; a View Link made earlier does not show it. A new deck is named after the Widget and has a cover, this slide and **About these slides**.

### Saving a made deck as a Deck Template

On a deck of your own, choose **Export** → **Save as Deck Template…** once your changes show **Saved**. Every Metric becomes a Slot, one for each however many slides show it. Name the Slots; the whole team reads these names. The template keeps the design, the slides that show, their questions and the deck's Theme and Fonts. It keeps no number, no answer and no hidden slide. Your own headlines, and numbers, Metric names and Breakdown row names typed into other words, are left out unless you tick to keep them. The footer is not carried. You can do this only when you see every Metric of the deck, hidden slides included. A [Starter Kit](19-starter-kits.md) can take a made deck, and then keeps none of the typed words.

### Compact

**Compact** writes out more of the figures a slide already shows:

- **Summary**: up to seven of the Metrics the slide lists, each with its newest target.
- **Chart** with one Metric: up to eight periods in a table below it, with the target and the gap where the chart shows targets, and beside it the change since earlier periods and the highest and lowest value.
- **Table**: up to four earlier periods (fewer where the slide shows fewer) and the target, where all its Metrics share their periods, and the names of the rows off and on target where there is room.

View Links leave these further figures out and show the slides as the other designs fill them.

## Decks made with the old editor

A deck drawn in the old slide editor is kept as it is stored, but Ziffr cannot show its slides, present it, download it or change it. Its page says "This deck was made with the old editor, which Ziffr no longer has. Its slides cannot be shown. The words typed on them are below." and lists those words, slide by slide. Numbers are never filled in: where a text box showed a live value, the list has "…".

- **You get only what you may see.** A slide that names a Metric you cannot see is left out whole, and the page says how many slides are left out. A slide that kept a Snapshot's numbers is listed only for the deck's owner and Editors.
- **Make the slides again** makes a new deck, yours, about the Metrics the old one names that you can see, and opens it. The old deck's words and layout are not copied, and the old deck stays. If it names no Metric you see, Ziffr says "This deck shows no Metric you can see, so there is nothing to make slides from."
- The owner can also **Share** it, manage its **View links** and **Delete deck**.

## Presenting

Choose **Present** to show the deck one slide at a time, filling the screen, with live numbers. Nobody can change the deck while it is presented. Hidden slides are left out, and **PDF** and **Download** buttons stand there too.

- **Next slide**: the right arrow, down arrow, Page Down or the space bar, a click on the right part of the slide, a swipe, or **›** at the bottom.
- **Previous slide**: the left arrow, up arrow, Page Up, a click on the left part of the slide, a swipe, or **‹**.
- **First and last slide**: Home and End.
- **Full screen**: the button at the bottom right; a browser that cannot do it, such as Safari on an iPhone, does not show it. The **×** (**Stop presenting**, or **Leave the presentation**) or Escape takes you back to the deck, or to the Decks page if you may only present it.

The bar at the bottom shows the deck's name and which slide you are on, such as "3 / 12".

On a phone held upright the slide is as wide as the screen, the deck's name stands above it and below it Ziffr says "Turn your phone sideways for a larger slide, or pinch to zoom." While you are zoomed in, a finger moves around the slide; zoom out to swipe between slides again.

People you shared the deck with as Viewers always open it this way.

## Downloading and printing a made deck

Whoever may open the deck, Viewers included, can download and print it. The file holds the slides and numbers you may see, without hidden slides, as they are at that moment. Each download and print is noted in the Workspace's Audit Log. A slide that shows numbers offered by another Workspace is in the file only where the Offer reaches people beyond the members, like in a View Link; it is then unmarked and does not name the Workspace the numbers come from. Otherwise the slide is left out of the file, though you still see it on screen; see [Offered Metrics](21-offered-metrics.md).

**Download** offers:

| Choice | The file |
|---|---|
| **PowerPoint or Keynote** | A .pptx file in fonts that any computer has: Arial and Georgia. |
| **Google Slides** | A .pptx file in the deck's [fonts](#fonts-of-a-deck) (Geologica for Geologica Sharp, Bricolage Grotesque for the Condensed one), with spacing and bullets set for Google Slides. Upload it to Google Drive and open it with Google Slides. |
| **Plain, for your own template** | The same slides in white, Office's colours and Arial, without the Theme's logo and footer words, to apply your own theme to. |

Charts are shapes, not editable chart data: change numbers in Ziffr and download again. Changes to the file do not come back to Ziffr.

Sample files of the **PowerPoint or Keynote** download were checked in PowerPoint and Keynote. How Google Slides converts its file has not been checked.

In the **Plain** file, headlines are titles and colours come from the theme, so yours restyles them; the deck's footer, sources and page numbers stay. Text and charts do not move to your template's places. Applying a template has not been checked in any program.

**Print or PDF** opens the deck's print page. Choose **Print or save as PDF**, then **Save as PDF** where your browser asks for a printer. The slides print one to a page of 13.333 by 7.5 in; if the paper is not set for you, choose landscape.

Printing has not been checked in the print window of any browser yet, so look through the preview before you save or print.

## Getting a deck through an assistant or a program

An assistant or a program can fetch a deck for you, for example "give me the quarterly deck with the latest numbers". It needs the permission **Read decks**, which is off unless you tick it when you [connect the assistant](17-your-settings.md#connecting-an-assistant) or create an Access Key. It can then list your decks, read what the slides say with their current numbers, and get one as a PowerPoint or PDF file; it asks you which. PDF works this way only where your Ziffr has the PDF service (ask whoever runs it). It cannot make or change a deck.

The file holds what you may see, and it can be passed on to anyone, so tick the permission only for an assistant you would give the file to. Fetching the file sends nothing. To have Ziffr mail it, see [Sending a deck by mail](#sending-a-deck-by-mail). Numbers offered by another Workspace are in it only if the Offer is switched on for **Beyond members**, without that Workspace's name. A Theme's logo is left out of this file if it is an SVG. A file is at most 5 MB, you can get 20 a day, and each one is written in the Audit Log with the key. Guests cannot use it.

## Sending a deck by mail

You can ask an assistant for something like "send the quarterly deck to chair@example.com", also by voice. It needs the permissions **Read decks** and **Send decks**, both off unless you tick them. Ziffr sends the mail; the assistant only prepares it, and asks which format first: PowerPoint, or PDF where your Ziffr has the PDF service. The mail keeps the format you confirmed. If the PDF cannot be made when it is sent, nothing goes out and the mail waits for another try; after three failed tries it is closed.

**A new address.** The assistant gives you a link, and the mail also waits on **Schedule** under **Decks waiting for your Send**. The screen **Send this deck?** shows the address, the deck and the file. Nothing is sent until you press **Send** there. **Decline** throws the mail away.

**A spoken yes.** If you tick **Next time, a spoken yes is enough for this address** before you press Send, the assistant may send later decks to exactly that address after it has read back deck, format and address and you have said yes. It cannot add or change an approved address. You see and remove your approved addresses under **Connected assistants**, per Workspace.

**What goes out.** The mail comes from Ziffr's address with your name, and replies go to you. The words are fixed: nothing the assistant writes is in the subject or text. The file holds what you may see at the moment of sending, at most 10 MB. After every send Ziffr mails you what went to whom, and the Audit Log keeps it. The recipient can stop these mails with the link in them; Ziffr then sends no more decks to that address.

**Limits.** A prepared mail can be tried once, within 24 hours: if the file cannot be made or handed over, prepare it again, and the try counts towards the limits (a PDF that could not be made is the exception described above). In 24 hours you can send 10, your Workspace 50, and 5 go to one address. Ziffr does not tell you when a mail bounces, so check the address before you send. If mail of your Workspace to an address bounced for good or was reported as spam, Ziffr refuses to send to it. An address is written in plain letters, digits and signs, with no accented or hidden characters. Guests cannot send decks, and in a trial or the demo nothing is mailed.

## Sharing a deck

Sharing a deck works like sharing a dashboard. [Dashboards and Findings](12-dashboards.md) explains Shares, View Links and Versions in full. In short:

- **Share** gives people or Groups a role on the deck. A **Viewer** can present it. An **Editor** can also change it: its form, name, footer, Theme and Fonts. Only the owner shares the deck and makes View Links. Sharing a deck lets the person see the Metrics its slides show. A Metric on a shared deck is seen through it: see [Who sees a Metric](10-metrics.md#who-sees-a-metric-all-the-ways).
- The Share panel does not invite anyone: add a new person on **Members and Groups** first. It lists who has access and where it comes from, and a menu for each person and Group (see [Who sees a Metric: all the ways](10-metrics.md#who-sees-a-metric-all-the-ways)).
- **View link** lets someone outside the team watch the deck slide by slide, without signing in. Under **For**, say who it is for; under **Works until**, choose when it ends (at most 90 days ahead). Tick **Freeze today's numbers** to keep the values as they are now; otherwise the link shows live numbers until it ends. You can copy or revoke each link.
- **A View Link to a made deck** opens as its presented slides: only the slides and Metrics there when you made the link, without descriptions or Calculation Notes, with nothing to download and no link into Ziffr. A slide you show later is not part of the link. Names read "Someone" unless you ticked **Show names**.
- **A View Link to a deck made with the old editor** lists the typed words of the slides that name only Metrics the link shows, and none of a slide that kept numbers.

## Fill your own PowerPoint

You upload a presentation you already use, say once which number is which Metric, and then each period check the new figures and download the file. An **Own PowerPoint** is that uploaded file. It is not a Deck: Ziffr does not make it or show it. The file you download is a **Filled Copy**.

It needs a plan that includes it, or a running trial. Owners, Admins and Members can use it; Guests and Access Keys cannot, and it is not in the demo. Use it on a computer. It opens from **Fill your own PowerPoint** on the Decks page.

**Only you see your files.** Nobody else can list, open, fill or delete them, an Owner included. They are deleted when you leave the Workspace. **Delete** removes a file and your choices for it. A plan that no longer includes this still lets you delete.

**Upload.** Choose a PowerPoint file (.pptx). A file may be up to 10 MB, and you can keep 10 files, counted over all your Workspaces. Some files are refused, for example one with a password or with macros.

**Choose the numbers.** Ziffr lists the places it found, slide by slide: numbers, date words, tables and charts. Each such place you choose is a **Fill Spot**. For each, pick the **Metric** and **Which figure**: the chosen period, the one before it, the same period a year before, a change, or the target. That second choice is the **Period Rule**. A date word can follow the period, and you can set how a figure is written. Nothing is chosen for you. For a chart, choose a Metric for every series, or leave them all. Press **Save** or **Save and check**.

**Check.** Choose a period that has ended under **Period** and press **Show**. You see the old and the new for each place, the warnings, and what stays as typed. There is no picture of the slides, so open the downloaded file and look before you pass it on.

**n/a.** Where you have no value you can use (none yet, not approved, or not yours to see), the place reads n/a. In a chart, one missing figure clears the whole chart and its title says n/a.

**What stays as typed.** Everything you did not choose, speaker notes, the text of slide layouts, and what Ziffr cannot fill, for example pictures, SmartArt, think-cell charts and some kinds of chart. Colours and arrows are not changed to fit the new figures.

**Charts and outside links.** Ziffr writes the new figures into a chart and the workbook inside the file. A chart's link to a workbook outside the file is removed, and the check screen says so.

**Download.** Press **Download**. Ziffr keeps no Filled Copy: each one is made from the file you uploaded, which stays as it is. Once downloaded, the file is outside Ziffr. Whoever gets it sees everything in it, also workbook figures that no chart shows.

**New version.** When your presentation changes, open the file and use **Upload a new version**. It replaces the old file. Choices are kept where Ziffr can tell that the place is still the same. It tells you which choices you have to make again and which places are new.

## The App Content page

**App Content** is what the screens call a Theme: how Ziffr draws what it shows others (dashboards, decks, Snapshots, emails, View Links). It is the third section of the **Appearance** page, after **Look** and **App Look**. The page opens from **Appearance** in **Settings** under **Design and content**, from the **App Content** link on the Decks page, or next to the picker on any deck or dashboard; the old address /themes still works and brings you here. Ziffr's own screens are dressed by the section above it, [App Look](#the-app-look-section). Guests have no App Content section.

The page lists every App Content of the Workspace on the left. The one marked **team default** is used everywhere a dashboard or deck has not picked another. Choose one to see it and change it.

Below your own, **Standard App Content** lists the seven that come with Ziffr: Ziffr Light, Ziffr Dark, Tokyo (dark, vivid colours), Paris (warm, serif headlines), Oslo (cool and restrained), Print (black on white, for PDF and PowerPoint) and Survey (calm greys with one signal colour, light and dark). Ziffr Light is the look of Ziffr itself, with a blue accent, and what a new Workspace starts with. Choose one to see it on real Widgets, then **Add to this Workspace**: it becomes yours, which you can pick for dashboards and decks and change like any other. Every standard one keeps text readable on cards (WCAG AA) and keeps Good and Bad apart for people with red-green colour blindness. One you added never changes when Ziffr improves the original.

The page shows a sample slide and real Widgets drawn with the first Metrics you can see that have values, in the same way a dashboard or deck draws them, so you judge it on what it will really show. When it has a dark variant, **As designed** and **In a dark Appearance** above the preview switch between the two.

### Editing in the panel

**Edit App Content** above the preview opens the panel; it never opens by itself. Owners and Admins edit in a panel at the side of the screen, at the bottom on a phone, that opens over the page without dimming it: the Widgets change as you change a colour, before you save. The **X**, **Close** or Escape closes it. It is the same panel as the App Look editor and works the same way:

- **Groups.** The settings sit in groups that open and close: **Surfaces and text**, **Highlight and status**, **Data colours**, **On slides**, **Fonts**, **Corners and cards**, **In a dark Appearance** and **Slides**. A group with a colour to check says so beside its name.
- **Calm contrast.** When a colour makes some text hard to read, the panel names the colour once, in plain words, and gives **Undo this change** and **Fix it for me**, which moves colours the least that makes everything read. **Details** lists each pair with its ratio. App Content has always saved as you wrote it, so this only advises: you can save anyway.
- **Keep matching colours in step.** While it is on, changing the colour of the cards also moves the text and the ground behind them just enough to stay readable. A colour you set by hand is marked as set by you and never moves on its own; **Follow again** hands it back.
- **Save App Content** saves; **Close** (or Escape) asks first when there are changes. **Undo my changes** returns to what is saved.

At the top, Owners and Admins pick the team default **Fonts**. It saves at once. Any choice but **From the Theme** replaces every look's fonts in emails, on the form link and on dashboards and decks with no fonts of their own (their **Fonts** field then says **Team default (…)**). The slide and Widgets of the preview keep their own.

If you are not an Owner or Admin, the page says "Only owners and admins of the workspace change App Content. You can pick one for your dashboards and decks." You can still look at every one and its Versions. Nothing you do in the panel reaches a dashboard, deck or PowerPoint file until you save.

### Outside the app

The team default Theme also dresses what Ziffr sends and shows outside the app (it is not the same as a person's **Appearance**, which only changes Ziffr's own screens):

- **Emails** (Prompts, reminders, Alerts, invitations, the usage digest, Share Proposals) get the Theme's logo or the Workspace's name, a bar in its accent, its footer and its fonts (or the team default **Fonts**), in a layout that stays readable when the reader's mail app is dark: it then uses Ziffr's dark colours, with the accent kept from the Theme. Only a PNG or JPEG logo of up to about 150 KB is attached; for any other, the Workspace's name stands in its place. The plain text is always sent too. Links never show as long addresses: the main one is a button, such as **Open your form** or **Open in Ziffr**, in the Theme's accent; the others are a few words, with the unsubscribe link at the foot of the email. A link in words a person wrote shows where it leads, as the site's name and the start of the rest, and never becomes a button. In the plain-text version every link Ziffr added stands whole on a line of its own, between angle brackets. The brand never replaces Ziffr's own identity: the From name is always "<Workspace> via Ziffr", and the footer always says "Sent by Ziffr for …"; in an invitation or a shared dashboard it names the person who sent it and their email address. Sign-in emails, and other emails that belong to no Workspace, never carry a Workspace's brand: they are in Ziffr's own look, under the Ziffr wordmark.
- **The form link** and **View Link** pages show the logo or name under a bar in the accent (see [The personal form link](10-metrics.md#the-personal-form-link) and [View Links](12-dashboards.md#view-links)).
- **Ziffr's own frame** (the sidebar, the top bar on a phone, buttons and focus rings) wears the team default Theme's accent and fonts, and shows its logo next to the Workspace's name in place of its initial, and beside the Ziffr mark in the top bar on a phone. A Theme that is still Ziffr's starter changes nothing. The accent is held to the same contrast check as everywhere, on the frame's own white or dark ground, so a pale accent shows as a darker (or in dark, lighter) shade of itself. The high-contrast Appearance stays as it is, and dashboards and decks keep the Theme they were given.
- **Slack** messages get a side bar in the accent. Block Kit has no other colours.

Every colour is checked for contrast (WCAG AA) when it is used: an accent that is too pale to read on the cards is replaced by a darker shade of it. Under the sample Widgets, the **Email** previews, in light and dark colours, span the full width of the page and change as you edit. A Theme that came with a Starter Kit may show the Starter Kit's logo; **Make team default**, and picking it for one dashboard or deck, then asks once, naming whose logo it is, because the team default also dresses your emails, forms, View Link pages and Slack messages. Installing a Starter Kit never makes a Theme the team default. A logo may be at most 256 KB and 512 × 512 pixels, as a PNG, JPEG or SVG (not WebP); Ziffr refuses a bigger one. An SVG is accepted only when it is a plain drawing: one with a script, an event handler, a link to another site or embedded content is not kept.

### Name and colours

| Option | What it colours |
|---|---|
| **Name** | The theme's name, as shown in the theme picker. |
| **Behind the cards** | The background behind Widgets. |
| **Cards and slides** | The Widgets' cards and the slides. |
| **Text and values** | Text and numbers. |
| **Labels and axes** | Labels and chart axes. |
| **Lines and grid** | Lines and grid lines. |
| **Highlight** | Things picked out for attention. |
| **Good** | Values that are good, according to the Metric's Polarity. |
| **Bad** | Values that are bad. |
| **Target band** | The band that shows the Target Range. |
| **Data, first for single series** | Four colours for the lines and bars of charts. The first is used when a chart shows only one Metric. On a phone or a touch screen the four colour squares are larger, so each is easy to tap. |
| **Cover**, **Cover text**, **Cover accent**, **Soft accent** (under **On slides**) | Used on slides: a dark panel, the words and accent on it, and a pale accent. Until you set one it is worked out from the colours above; **Auto** goes back to that. |

### In a dark Appearance

When someone's [Appearance](17-your-settings.md#appearance) is dark, dashboards and decks in a Theme can go dark with it. The setting **In a dark Appearance** (under the Cards option) decides:

| Option | What it does |
|---|---|
| **Follows the viewer's Appearance** | The default. Dark viewers see the Theme's dark variant, everyone else the Theme as designed. This also holds in Present mode. |
| **Always as designed** | The Theme looks the same for everyone: for brand decks, or when the Theme must show your colours exactly. |

Every Theme has a dark variant. The Standard Themes carry one that was designed with them (Ziffr Dark and Tokyo are dark already and look the same in every Appearance), and so can a Theme from a Theme file. For any other Theme, Ziffr works out a dark variant from its colours and checks it for contrast (WCAG AA); if that fails, the colours of Ziffr Dark are used. The note under the setting says which one a Theme has. Fonts, corners and cards stay as they are.

Snapshots, View Links and exports (PowerPoint, PDF) keep the look they were made or shared with, in whatever Appearance the viewer has. A Theme file holds the colours as designed, with the designed dark variant if the Theme has one; a variant Ziffr worked out and the setting are not part of it. Changing a colour in the editor does not change a designed dark variant.

### Fonts and cards

| Option | What it does |
|---|---|
| **Headlines** | The font for headlines. |
| **Text** | The font for ordinary text. |
| **Figures** | The font for numbers. |
| **Corners** | How round the corners of cards are, from 0 to 16 pixels. |
| **Cards** | How cards are drawn: **Hairline and soft shadow** or **Plain, no edge**. |

The fonts to choose from are Inter, IBM Plex Sans, Libre Franklin, Source Serif, Playfair Display, Georgia, Arial, Geist Mono, IBM Plex Mono, Geologica, Geologica Sharp, Bricolage Grotesque, Bricolage Grotesque Condensed and Newsreader. Ziffr serves the last five itself, under the SIL Open Font License. A Theme that uses one of them is written as `ziffr.theme/3`, which Ziffr 0.23 or later reads. The slides of a deck that Ziffr makes are drawn in the headline and text fonts of the Theme, or of the [Fonts](#fonts-of-a-deck) that apply. A Theme that names General Sans shows Inter.

### Slides

These settings decide what every slide of a deck in this theme shows. A deck can set its own footer.

| Option | What it does |
|---|---|
| **Add logo** / **Replace logo** | Puts your logo on every slide. Use a PNG, JPEG or plain SVG of at most 256 KB and 512 × 512 pixels (not WebP). The bin icon removes it. |
| Logo position | **Top left**, **Top right**, **Bottom left** or **Bottom right**. Shown once there is a logo. A logo at the bottom left takes the footer's place, and a logo at the bottom right takes the slide number's place. |
| **Logo width** | How wide the logo is, from 40 to 400 pixels. |
| **Background image** / **Replace background** | An image behind every slide, filling it. Use a PNG, JPEG, WebP or SVG image under 2 MB. The bin icon removes it. |
| **Footer** | A line at the bottom left of every slide, such as "Company name, internal". |
| **Numbers** | Shows the slide number at the bottom right. |
| **Title px** | The size of slide titles, from 24 to 96. |
| **Body px** | The size of body text, from 12 to 48. |

### Saving and managing themes

| Option | What it does |
|---|---|
| **Save App Content** | In the panel. Saves your changes. Every dashboard and deck using it changes with it. |
| **Close** | In the panel. Throws away the changes you have not saved, after asking. |
| **Make team default** | Makes this theme the one used everywhere nothing else was picked. |
| **Duplicate** | Makes a copy of this theme. This is how you start a new theme. |
| **Export as file** | Downloads the theme as a `.ziffr-theme.json` file: colours (with a designed dark variant, if there is one), fonts, cards and slide settings, never a logo or an image. Open to everyone, and for standard Themes too. |
| **Import an App Content file** | Above the list of standard Themes. Paste a file or upload it; problems are shown with their line, and the file is checked again on Ziffr's side. **Add to the Workspace** makes it a new Theme. It is written in the Audit Log. |
| **Versions** | Shows earlier states of the theme and lets you go back to one. Open to everyone. |
| **Delete** | Deletes the theme after you confirm. Dashboards and decks that used it switch to the team default. The team default itself cannot be deleted: make another theme the default first. |

Only Owners and Admins see the panel, **Make team default**, **Duplicate**, **Delete**, **Add to this Workspace** and **Import an App Content file**. A Workspace keeps at most 50 Themes. How to write a Theme file by hand, and how to share Themes as a Starter Kit, is in the [Themes guide](../guides/themes.md).

Ziffr's own screens, such as menus, settings and this guide, keep their look whatever App Content you pick; they follow your Appearance.

## Picking a theme for a dashboard or deck

Every dashboard and deck has a theme picker, shown with a palette icon. The first choice is the team default, shown with its name and "(team default)". A dashboard or deck on that choice follows the team default, even when the default changes later. Any other choice sticks to that one theme.

Whoever may change the dashboard or deck may pick its theme: its owner and its Editors. Viewers see it in the theme that was picked. The **App Content** link next to the picker opens the App Content section of the Appearance page. The **Fonts** field beside the picker changes the fonts alone, for a [dashboard](12-dashboards.md) as for a [deck](#fonts-of-a-deck).

Owners and Admins also see the group **Standard App Content** in the picker, with those the Workspace does not have yet. Choosing one adds it to the Workspace and applies it at once.

In the demo, where visitors may change it, a deck that the demo started fresh without sends you to its new copy.

In the demo, where visitors may change it, you may copy a Theme, add a standard one, shape it, pick it for your own dashboards and delete it. A Theme the demo came with keeps its colours and name, the team default cannot be changed, and no logo or background picture can be added.

In the demo, where visitors may change it, you may make decks of your own from a dashboard or a Deck Template and delete them; changing their form and **Make the slides again** are not available there yet. The decks the demo came with are kept as they are. What you make is seen by every visitor who looks as the same made-up person and is gone when the demo starts fresh. Sharing and View Links are not available in the demo. Where the setting is off the demo saves nothing.

## The App Look section

The Appearance page has three sections, in this order: **Look** (yours), **App Look** (Ziffr's own screens, for the Workspace) and **App Content** (what Ziffr draws for others: dashboards, decks, Snapshots, emails and View Links). The App Look is edited over a real screen: **Start the Workspace's look** or **Edit the Workspace's look** in the App Look section opens a panel at the side of the screen, or at the bottom on a phone, and the whole page behind it wears your draft as you edit, with nothing to save first. Closing the panel without saving puts the saved look back at once. The panel is for Owners and Admins; add `?edit-look=1` to the address of any screen to open it there, or use **See it on another screen** inside it.

The panel groups the colours by what they do: **Brand**, **Backgrounds**, **Text**, **Borders**, **Status** (good and bad), **Sidebar** and **Charts**, then **Fonts**, **Corners** and **Shadow**. Each colour has a colour picker and a field for the hex value, light and dark side by side; a field left empty keeps Ziffr's value, and an empty dark colour is worked out from the light one. You can also write rgb(r g b) or oklch(L C H). **Light** and **Dark** switch how the page behind is shown. **Pick from the page** lets you click anything on the page (nothing you click is opened) and jumps to the colour that element uses; where Ziffr cannot tell, it says so. **Start from Ziffr's look** fills every field with Ziffr's own values, **Undo my changes** goes back to the saved look.

Ziffr checks contrast as you edit: text on its ground needs 4.5 : 1 (3 : 1 for outlines and chart colours). A pair that fails is named next to its colour in plain words, for example "Text on cards" is too faint against "Cards" in light (2.1 to 1, needs 4.5); **Save the look** stays off until every pair passes, and the page keeps the last good look meanwhile. Ziffr never changes a colour you chose. **Save the look** sets it as the Workspace's look for everyone who has not chosen Ziffr's look on their Appearance page. **Reset to Ziffr's look** removes it. **Download the look** writes a file; **Load a look file** reads one back through the same checks. High contrast ignores any look, so the page does not show the draft while it is on. Only Owners and Admins edit; others see nothing of the panel. The Ziffr wordmark stays whatever the look.
