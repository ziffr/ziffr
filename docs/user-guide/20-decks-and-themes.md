<!-- part: Present and understand -->
<!-- screens: apps/web/src/app/decks/**, apps/web/src/app/themes/**, apps/web/src/decks/**, apps/web/src/components/theme-picker.tsx, apps/web/src/components/theme-scope.tsx -->
<!-- covers: packages/core/src/decks.ts, packages/core/src/deck-*.ts, packages/core/src/standard-themes.ts, ee/own-powerpoint/src/*.ts; terms: Deck, Theme, Snapshot, Own PowerPoint, Fill Spot, Period Rule, Filled Copy -->
# Decks and Themes

Here you turn your Metrics into slides for a board meeting or a weekly review, present and share them, and download them. You also set the colours, fonts and logo of what your Workspace shows.

A **Deck** is a set of 16:9 slides that Ziffr makes from your Metrics. A **Theme** decides how dashboards and decks look; the screens call it **App Content**.

| Who | What they can do |
|---|---|
| Owner, Admin | Make and share decks, and change App Content. |
| Member | Make and share decks. Pick a Theme for their own dashboards and decks. |
| Guest | See the decks someone shared with them. |

## Make your first deck

Northwind wants its monthly numbers on slides for the management meeting.

1. Open **Decks** in the sidebar.
2. With no deck yet, the card **From your dashboard** names one; choose **Make a deck from it**, or **Pick another dashboard** first. Without a dashboard, choose **Create a dashboard**. With decks already there, pick under **Dashboard to make a deck from** and choose **Make a deck from a dashboard**.
3. The deck opens on its own page: a cover, a summary, one chart per Metric, a table, definitions and **About these slides**.
4. Choose **Present** to show it, or **Export** to download it.

The new deck is yours. Nobody else sees it until you share it.

## Making a deck

### From a dashboard

Use the steps above, or choose **Make a deck** beside **Present** on the dashboard itself.

- You must see every Metric on the dashboard. Otherwise Ziffr says "This dashboard shows a Metric you cannot see, so no slides are made from it." Ask the Metric's owner to share it, or ask someone who sees them all to make the deck.
- The summary shows up to four Metrics. There is one chart per Metric while there is room.
- A Widget added to the dashboard later does not appear in the deck. Make the deck again.
- A dashboard with [Sections](17-dashboards.md#sections) gets a slide per Section instead. See [below](#a-dashboard-with-sections).

### A dashboard with Sections

The deck follows the [Sections](17-dashboards.md#sections), with live numbers and from a Snapshot alike.

| Slide | What is on it |
|---|---|
| **Summary** | Each Section's heading with its line. Only when there are two Sections or more. |
| One per Section | The heading small, its line as the headline, and the cards placed as on the dashboard. Without a line the heading is the headline. |
| **Appendix**, at the end | The Sections that start folded. |

- Each widget stands in a card of its own with its title. A number card shows the newest value, its period, whether it is on target and the change; its card is tinted. A chart or a table stands as on the printed dashboard, in a thin rounded frame on the slide itself; under a chart a line says how far it is from its target and how it changed on the period and the year before. The chip and the Section's line judge a Metric as the dashboard card does: by its Target Range, or by its Target Series where it has no range.
- A Section with more than about four numbers or two charts goes on over more slides, marked "(2 of 2)". Each repeats the headline. A long table gets slides of its own, with its column headings on each.
- Widgets above the first Section become slides as on a dashboard without Sections.
- With live numbers the lines are worked out anew for each reader. From a Snapshot they stay as they were.
- A reader who may not see every card gets the others. The line then counts only those, and a headline or words you typed about the whole Section are left out for them.
- A downloaded file, a printout and a mail of the deck never say that values are late. That stays in Ziffr.
- A Section with only notes or Ratings gets no slide.
- If the deck would have more than 40 slides, Ziffr says so before it makes it. Untick Sections to leave them out.

**Example.** "Monthly overview" has the Sections "Sales" and "Costs". The deck opens with a summary, "Sales: 2 of 4 below target" and "Costs: All on target", then a slide for each.

### From a Deck Template

A Deck Template is a deck with its Metrics left open as Slots. Your team saves them, and some [Starter Kits](23-starter-kits.md) bring them (**Sales forecast** brings **Weekly forecast meeting**, **Board meeting** brings **Quarterly board meeting**). If you added one of these Starter Kits long ago, an Owner or Admin takes its update on the Starter Kits page first.

1. On the Decks page, choose **From a Deck Template**. A panel opens beside the page. The button shows only when there is a template you can use.
2. Pick a template.
3. Pick a Metric for each Slot, once, even if several slides show it. A Slot starts filled when you see the Metric the template was saved with, or one with exactly the Slot's name.
4. Choose **Create deck**.
5. If Ziffr lists slides it could not make, read the reasons and choose **Open the deck**.

The deck takes the template's fonts, and its Theme if the Workspace still has it. Changing the deck never changes the template. A slide your Metrics cannot carry, such as a mosaic of a Metric without a Breakdown, is left out.

A template saved from a deck of the old slide editor still works: Ziffr makes its own slides and leaves out the old words and layout. A template with no Slot makes no deck.

### From a dashboard or a Snapshot's numbers

**Make a deck…** on a dashboard or a Snapshot lets you choose between two kinds of deck:

| Choice | What you get | Default on |
|---|---|---|
| **Live numbers** | Slides about the dashboard's Metrics as they are now. Numbers change as values are recorded or corrected. You must see every Metric. | A dashboard, and a Snapshot that is still a draft |
| **A Snapshot's numbers** | A cover, then one slide for each part of the Snapshot that draws a Metric you may see. The numbers never change. | A Snapshot that has been shown |

Only a shown Snapshot can be chosen. On a Snapshot that is still a draft, the choice is greyed out until you choose **Show to everyone with access**.

### Add a Snapshot to a deck

1. Open a Snapshot that has been shown.
2. Choose **Add to a deck…**.
3. Pick a deck you own or may edit, or **New deck**.

Its slides go to the end and nothing already there changes. Adding the same Snapshot twice adds it twice.

| Rule | Detail |
|---|---|
| Who can | People who can create things (not Guests) and who can open the Snapshot. |
| Size | A deck holds at most 40 slides and takes parts from at most 20 Snapshots. |
| On a slide | The part's title as headline, and "Numbers as of …" with the dashboard and period, "interim" or the day it was closed, and "Missing then" with the Metrics on the slide that were not in ([What was missing](18-findings-and-sharing.md#interim-and-closing-snapshots)). |
| Left out | The opening part and introduction, sentences on Widgets, notes, parts without a Metric, parts with more than 12 Metrics. |
| Later changes | A corrected value or changed target changes nothing on the slide, and the slide does not say "Corrected since". |
| Who sees it | Only someone who may open that dashboard, when the Snapshot is shown, and who may see every Metric the part draws. Otherwise the slide is left out and the deck says how many. |
| Elsewhere | View Links, Deck Templates, Starter Kits and the Workspace Export never carry these slides. Deleting the Snapshot removes its numbers. |

### Add one Widget to a deck

1. On a dashboard, open the Widget's **⋯** menu.
2. Choose **Add to…**, then **Deck…**.
3. Pick a deck, or **New deck**.

The Widget becomes a new slide before **About these slides**. One or two Metrics make chart slides; three to twelve, or a table or scoreboard Widget, make a table slide. The Widget's title becomes the headline if it has one of up to 140 characters. Only the Metrics and title are taken. A Widget that follows a Tag brings the Metrics you see now.

A Note Widget, a Widget with more than twelve Metrics and a deck of 40 slides are refused. You must own the deck or be its Editor and see every Metric of the Widget. Everyone the deck is shared with then sees the slide; a View Link made earlier does not show it.

### The slides Ziffr makes

| Slide | What it shows |
|---|---|
| **Cover** | The deck's name, the period and an agenda from the headlines. |
| **Summary** | Up to four figures and one chart ([Compact](#compact): up to seven). |
| **Chart** | One or two Metrics as [columns or a line](#how-a-chart-is-drawn), with the target. |
| **Table** | Every figure: latest period, the one before, change, trend and whether on target. **What is behind it** shows notes. |
| **Gap table** | Two Breakdowns, or a Total and its parts, with the difference. |
| **Bridge** | The change since the period before, a step for each part. |
| **Mosaic** | Columns as wide as their share, cut into parts. |
| **Driver tree** | A Derived Metric and what its formula reads. |
| **Questions** | Up to three questions with the answers you type. |
| **Definitions** | Each Metric and how it is defined. |
| **About** | **About these slides**: always last; it cannot be changed, hidden or moved. |

**About these slides** says that Ziffr made the slides and when, that changes to a downloaded file stay in that file, and for each Metric where its numbers come from, its latest period and a link that asks for sign-in. It names no people, Feeds or email addresses.

Ziffr writes each headline from the numbers and never claims a cause. While the newest period is still running, the headline says "so far". In a table the latest value is bold, a change for better or worse is coloured, and a row off target is shaded; a long table goes on to another slide. A slide reads only the Metrics it was made with, each time it is shown; if the numbers can no longer carry it, it says so.

#### How a chart is drawn

Unless you choose, Ziffr picks for each Metric (also in decks made earlier):

| Chart | Used for |
|---|---|
| **Columns** | Amounts that add up over periods, such as sales or sign-ups, and charts with a filled part, a reference line or figure cards beside them. |
| **Line** | Levels, rates and percentages (in %, a Rating, or periods combined as average, last value or not at all, such as headcount), and any chart over more than 16 periods. |

Where a Metric has a Breakdown, you can show the newest period's parts instead: **Ranked bars** (largest first) or **Part of the whole** (one bar cut into shares, with a list). Smaller parts become **Other** where values add up. Both need parts that fit every Metric of the chart, and neither shows a target.

A Metric with a target shows it as a thin line that steps where the target changes, named at the end with the newest figure. The newest period is in the deck's colour, earlier ones in a soft shade. A one-chart slide notes the newest change, on the same period a year before if the chart shows it, else on the period before. Without a target, a dashed average appears only where values go up and down around a level.

### Offered numbers in a deck

A deck can use up to 20 Metrics another Workspace of your Organisation offers to you, on slides that can carry them; a slide that needs more says so when you pick it. If an Offer ends, only those slides go dark and say "No longer available". A Snapshot keeps its numbers for your Workspace's members only. Downloads show the source on each such slide (see [Offered Metrics](16-offered-metrics.md)). Someone outside the members sees offered numbers only if the Offer was switched on for people beyond the members.

## The Decks page

The page lists your decks and those shared with you, with a picture of the first slide, the name and when it last changed. It says **Slides made by Ziffr** or **Made with the old editor**, and on someone else's deck who it is from and whether you can edit or only present it.

- Choose a card to open a deck. If you may change it, it opens on [its own page](#changing-a-made-deck); if you may only present it, it opens for presenting.
- **From a Starter Kit** (Owners and Admins) opens [Starter Kits](23-starter-kits.md). With no decks yet, those who may make one see two cards: one to start from a dashboard and, where the plan includes it, **Or use your own PowerPoint**, where you drop or choose a file and go straight on to say which number is which. Below them is **Start from a Starter Kit**.
- **App Content** opens the Theme settings, and **Fill your own PowerPoint** is [described below](#fill-your-own-powerpoint).
- A Guest with nothing shared sees "Nothing has been shared with you yet".
- A link to a deck that is not shared with you says "This deck isn't shared with you" and lets you ask the owner for access.

## Changing a made deck

The deck's page has its name as the title (type in it to rename), a status line (**Saved**, **Saving…** or **Unsaved changes**), and these buttons: **Present**, **Share** and **View links** (owner only), **Export** and a **⋯** menu with **Clear answers** and **Delete deck…**. Ziffr saves a moment after you stop typing. If a save is refused it says **Not saved** with **Try again**.

### Change one slide

1. Choose the slide in the **Slides** list, or use **Previous** and **Next** (the arrow keys work too when no field has the cursor).
2. Type your own words under **Own headline**, or leave it empty and Ziffr writes it.
3. On a chart, summary or table slide, set the **Chart** fields.
4. Untick **Show** to leave the slide out. The cover and last slide are always shown.
5. **Enlarge** shows the slide larger; **Close** or Escape shuts it.

| Field | What it does |
|---|---|
| **Own headline** | Up to 140 characters, kept as typed (no placeholders). |
| **Type** | **Automatic**, **Columns**, **Line**, **Ranked bars**, **Part of the whole** or **Table**. Only those that fit are offered. **Table** turns a chart slide into a table slide and back. |
| **Periods in the chart** | 4 to 52 periods, newest last. Automatic is 8. Not for Ranked bars or Part of the whole. |
| **Show target** | On by default. Not for Ranked bars, Part of the whole or Table. |
| A question's box | Your answer, up to 400 characters in at most four lines. An answer shows the day it was written once a newer period has begun. |

**Clear answers** empties all answers at once, ready for the next meeting. You cannot add or reorder slides. Editors can change the deck; Viewers only present and download. A slide with a Metric you cannot see is left out completely, and the page says how many, for example "1 slide is left out: it shows a Metric you cannot see."

### Change the look of the whole deck

Open **Look** above the slides. Every change applies at once.

| Field | What it does |
|---|---|
| **Design** | Where headlines and the so-what stand: **Band** (headline on top), **Column left**, **Column right**, **Takeaway bar** (so-what at the bottom), **Editorial** (large ruled headlines), **Open** (no filled area), **Big number** (one figure large at the left), **Compact** (dense, [more figures](#compact)), **Accent bar** (a coloured bar on top and a short section line for each slide). |
| **Emphasis** | **Strong** fills the design's coloured area with the Theme's cover colour; **Quiet** keeps it pale. |
| **App Content** | The Theme of every slide. The first choice is the team default. |
| **Fonts** | **From the Theme**, or a [Font Set](#fonts-of-a-deck). |
| **Footer** | A footer for this deck only (up to 120 characters). Empty uses the Theme's. |

### Fonts of a deck

A deck's fonts are picked apart from its colours. The first of these applies: the deck's own pick, the team default **Fonts**, the Theme's fonts. The same fonts are used on the page, when presenting, printing, downloading and on View Links (a frozen View Link keeps the fonts it was made with). Versions keep the deck's own pick.

The **PowerPoint or Keynote** file uses Arial and Georgia, which every computer has, so there a font only changes serif or sans: **Editorial** is Georgia throughout, **Classic** has Georgia headlines, all others are Arial.

A made deck has no Versions panel yet and is not carried by a [Workspace Export](25-workspace-settings.md#from-a-workspace-export).

### Saving a made deck as a Deck Template

1. Open a deck of your own and wait for **Saved**.
2. Choose **Export**, then **Save as Deck Template…**.
3. Name the Slots; the whole team reads these names.

Each Metric becomes one Slot. The template keeps the design, the shown slides, their questions, and the deck's Theme and Fonts. It keeps no numbers, answers, hidden slides or footer, and no slides of [Sections](#a-dashboard-with-sections). Your own headlines and typed numbers or names are left out unless you tick to keep them. You must see every Metric of the deck, hidden slides included. A [Starter Kit](23-starter-kits.md) can include a made deck and then keeps none of the typed words.

### Compact

The **Compact** design writes out more figures:

| Slide | Extra figures |
|---|---|
| **Summary** | Up to seven Metrics, each with its newest target. |
| **Chart** (one Metric) | Up to eight periods in a table below, with target and gap, and beside it the change since earlier periods, highest and lowest value. |
| **Table** | Up to four earlier periods and the target, where all Metrics share periods, and names of rows off and on target where there is room. |

View Links leave these extra figures out.

## Presenting

1. Choose **Present**. The deck fills the window with live numbers, without hidden slides. Choose **Full screen** to hide the browser around it (an iPhone offers no full screen).
2. Move through it, then choose **×** (**Leave the presentation**) or press Escape to go back.

| To | Do this |
|---|---|
| Next slide | Right or down arrow, Page Down, space bar or Enter, swipe left, or **›** |
| Previous slide | Left or up arrow, Page Up, Backspace or Shift and space bar, swipe right, or **‹** |
| First or last slide | Home or End |

The top bar shows the deck's name, **PDF** and **Download**. The bottom bar shows the slide number, such as "3 / 12". People you shared the deck with as Viewers always open it this way.

## Downloading and printing a made deck

1. On the deck page choose **Export**.
2. Choose a file:

| Choice | The file |
|---|---|
| **PowerPoint or Keynote** | A .pptx file in Arial and Georgia. |
| **Google Slides** | A .pptx in the deck's fonts, with spacing and bullets set for Google Slides. Upload it to Google Drive and open it in Google Slides. |
| **Plain, for your own template** | White slides in Office's colours and Arial, without the Theme's logo and footer, so you can apply your own design. Headlines are real titles. A footer you typed for the deck, the sources and the page numbers stay. Text and charts do not move to your template's places. |

3. Or choose **Print or PDF**, then **Print or save as PDF**, and pick **Save as PDF** where your browser asks for a printer. Slides print one per page (13.333 by 7.5 in); choose landscape if the paper is not set for you.

Anyone who may open the deck, Viewers included, can download and print. The file holds the slides and numbers you may see at that moment, without hidden slides, and each download and print is in the Workspace's Audit Log. Numbers offered by another Workspace are in it only where the Offer reaches people beyond the members, and then unnamed; see [Offered Metrics](16-offered-metrics.md).

Charts in the file are shapes, not editable chart data: change numbers in Ziffr and download again. Changes to the file do not come back. The PowerPoint and Keynote file was checked in both programs. How Google Slides converts its file, applying your own template and printing in browsers have not been checked, so look through the preview before you send or print.

## Sharing a deck

1. Open your deck and choose **Share**.
2. Under **Share with a person** or **Share with a Group**, choose **Viewer** (can present it) or **Editor** (can also change its slides, name, footer, Theme and Fonts).
3. The list under **Who has access** shows who sees the deck and where it comes from.

Sharing a deck lets the person see the Metrics its slides show live. Ziffr says which Metrics they will also see; see [Who sees a Metric](12-managing-metrics.md#who-sees-a-metric-all-the-ways). Only the owner shares a deck. Owners and Admins can also invite someone new here under **Invite someone new and share this** (**Invite and share**); they see the deck once they accept. Others add people on **Members and Groups** first. [Findings, sharing and Snapshots](18-findings-and-sharing.md) explains Shares, View Links and Versions in full.

When you add a slide with a Metric that the owner or someone the deck is shared with cannot see yet, Ziffr first asks "N people will also see this Metric. Add it?"; choose **Add** or **Cancel**.

### Make a View Link

A View Link lets someone without an account watch the slides.

1. On your deck choose **View links**.
2. Under **For**, say who it is for, for example "Board member".
3. Under **Works until**, pick an end date, at most 90 days ahead.
4. Tick **Freeze today's numbers** to keep today's values; otherwise the link shows live numbers until it ends.
5. Tick **Show names** only for an internal link; otherwise names read "Someone".
6. Tick **Show notes** to include notes.
7. Choose **Make link and copy it**. The link appears in the list, where you can **Revoke** it.

Anyone with the link can read it until it ends. It shows only the slides and Metrics that were there when you made it, without descriptions or Calculation Notes, with nothing to download and no link into Ziffr. A View Link to a deck made with the old editor lists only the typed words of slides whose Metrics the link shows, and none of a slide that kept numbers.

## Decks made with the old editor

Ziffr once had a slide editor in which people drew decks themselves. Such a deck is kept, but Ziffr cannot show, present, download or change its slides. Its page says "This deck was made with the old editor, which Ziffr no longer has. Its slides cannot be shown. The words typed on them are below." and lists the words slide by slide, with "…" where a live number stood.

- A slide naming a Metric you cannot see is left out, and the page says how many. A slide that kept a Snapshot's numbers is listed only for the owner and Editors.
- **Make the slides again** makes a new deck of yours about the Metrics you can see. The old words and layout are not copied and the old deck stays.
- The owner can still **Share** it, manage **View links** and **Delete deck**.

## Getting a deck through an assistant or a program

You can ask a connected assistant "give me the quarterly deck with the latest numbers". It needs the permission **Read decks**, which is off unless you tick it when you [connect the assistant](28-your-settings.md#connecting-an-assistant) or create an Access Key. It can list your decks, read the slides with their current numbers and fetch one as PowerPoint or PDF (PDF only where your Ziffr has the PDF service; otherwise you download the PDF yourself). To let it make, change and delete decks of yours, tick **Build and delete decks** too. Making one from a dashboard, widget or Snapshot also needs **Read dashboards**, from a deck or Deck Template **Read metrics**, and reading how a deck is built **Read decks**. It never changes or deletes a deck other people can see; you do that here. A deck an assistant or a key made or changed is not mailed by any of them: check it, then press **Send** yourself on a mail prepared before the change, download it and send it, or open it and change something on its slides (the design or a headline, say), after which it can be prepared again. A page opened before the assistant's change does not count: load the deck again first. A Nordwind Workspace has no Access Keys or connected assistants.

| Rule | Detail |
|---|---|
| What the file holds | What you may see. It can be passed on, so tick the permission only for an assistant you would give the file to. |
| Sending | Fetching sends nothing. To mail it, see below. |
| Offered numbers | Only where the Offer is on for **Beyond members**, without the other Workspace's name. |
| Logo | An SVG Theme logo is left out. |
| Limits | At most 5 MB per file and 20 files a day. Each is in the Audit Log with the key. Guests cannot. |

## Sending a deck by mail

You can ask an assistant to "send the quarterly deck to chair@example.com". It needs **Read decks** and **Send decks**, both off unless you tick them. The assistant prepares the mail and asks for the format (PowerPoint, or PDF where available); Ziffr sends it.

To approve a mail to a new address:

1. Open the link the assistant gives you, or **Schedule**, where it waits under **Decks waiting for your Send**.
2. Check **Send this deck?**: the address, deck and file.
3. Choose **Send**, or **Decline** to throw it away. Nothing is sent before **Send**.

If you tick **Next time, a spoken yes is enough for this address** before **Send**, the assistant may later send decks to exactly that address after reading back deck, format and address and hearing your yes. It cannot add or change an approved address. You see and remove approved addresses under **Connected assistants**.

| Rule | Detail |
|---|---|
| From | Ziffr's address with your name; replies go to you. The words are fixed; nothing the assistant writes is in the mail. |
| File | What you may see at the moment of sending, at most 10 MB. |
| Totals | A slide with a closed Total goes only to someone who may see that Total: a member of your Workspace who sees everything it adds up, or anyone whose file itself shows every Metric it adds up, for the same periods. Hidden slides are not in the file, so they do not count. Otherwise the whole slide is left out, and Ziffr's mail to you says how many; an assistant that asks for your spoken yes says it before. If only the cover or closing slide would be left, nothing is sent. |
| Afterwards | Ziffr mails you what went to whom, and the Audit Log keeps it. The recipient can stop these mails with the link in them. |
| Tries | A prepared mail can be tried once, within 24 hours. A PDF that cannot be made sends nothing and waits for another try, up to three. |
| Limits | In 24 hours: 10 by you, 50 by your Workspace, 5 to one address. |
| Addresses | Plain letters, digits and signs only. Ziffr does not report bounces, so check the address. An address that bounced for good or reported spam is refused. |
| Not available | Guests. Trials and the demo mail nothing. Where your Ziffr has no email set up, **Send** says so and you download the deck instead. |

## Fill your own PowerPoint

You upload a presentation you already use, say once which number is which Metric, and each period download it with the new figures. The uploaded file is your **Own PowerPoint**; the download is a **Filled Copy**. It is not a Deck.

You need a plan that includes it or a running trial. Owners, Admins and Members can use it; Guests and Access Keys cannot, and the demo does not have it. Use it on a computer. Only you can see your files.

1. On the Decks page, drop your file on **Or use your own PowerPoint** or, once you have decks, choose **Fill your own PowerPoint**.
2. Choose **Upload a PowerPoint (.pptx, up to 10 MB)** and pick the file. Ziffr lists what it found, slide by slide: numbers, date words, tables and charts.
3. For each number to fill, pick the **Metric** and **Which figure**. Each one you choose is a **Fill Spot**, and **Which figure** is its **Period Rule**. A date word can **Follows the period**. Nothing is chosen for you. For a chart, choose a Metric for every series or leave them all.
4. Choose **Save and check**.
5. Under **Period**, pick a period that has ended and choose **Show**. You see old and new for each place, warnings such as "Longer than before: check that it still fits.", and everything under **Stays as typed**.
6. Choose **Download**. For Northwind, a "Revenue" number placed on the cover came out as "140,351" in a file named after the upload and the period.

There is no picture of the slides, so open the file and look before you pass it on.

| Topic | Rule |
|---|---|
| Limits | Up to 10 MB a file, 10 files across all your Workspaces. Files with a password or macros are refused. |
| **Which figure** | **The chosen period**, **The period before it**, **The same period a year before**, **The target**, **Change from the period before**, **Change from a year before**. |
| No value | Shows n/a (not recorded, not approved or not yours to see). In a chart, one missing value clears the whole chart and its title says n/a. |
| Stays as typed | What you did not choose, speaker notes, layout text, pictures, SmartArt, think-cell and some chart kinds. Colours and arrows are not changed. |
| Charts | Figures go into the chart and its workbook. A link to a workbook outside the file is removed. |
| Downloads | Ziffr keeps no Filled Copy. Whoever gets the file sees everything in it, including workbook figures no chart shows. |

**Change the presentation later:** open the file and choose **Upload a new version (.pptx, up to 10 MB)**. It replaces the old file and keeps the choices where the place is still the same; it tells you what to choose again and what is new. **Delete** removes the file and your choices, even if your plan no longer includes this or the screens were switched off. Then Ziffr shows no link to the page, but `/decks/own-powerpoint` stays while you still have files to delete. Files are also deleted when you leave the Workspace.

## The App Content page

**App Content** is what the screens call a Theme: how Ziffr draws dashboards, decks, Snapshots, mails and View Links. Ziffr's own screens are set on [the App tab](#the-app-tab).

Open it from **Appearance** in **Settings** (the **Content** tab), or with the **App Content** link on the Decks page. The old address /themes brings you there too. Guests have no **Content** tab. Everyone can look; only Owners and Admins change it.

The tab opens on the editor. Its top bar names the Theme shown, with its colours and, for the one used wherever nothing else was picked, **Team default**. **All looks** opens a panel at the side (the whole screen on a phone) with the Workspace's Themes under **This Workspace** and the standard ones under **Standard**. Choose a name to show it in the editor; the panel stays open until you close it.

**New look** and **Load a look file** stand at the top of the panel. **New look** adds a copy of Ziffr Light named "New look" and opens it. **More for …** at the end of a row has **Download**, on a Theme of the Workspace also **Make team default**, and on a standard one **Add to Workspace**.

The standard ones are:

| Standard | Look |
|---|---|
| Ziffr Light | Ziffr's own look, deep slate navy accent; what a new Workspace starts with. |
| Ziffr Dark | Dark. |
| Quiet | Slate navy, forest green and muted brick red on cool grey. |
| Oslo | Cool and restrained. |
| Print | Black on white, for PDF and PowerPoint. |

All standard ones keep text readable on cards (WCAG AA) and keep Good and Bad apart for red-green colour blindness. One you added never changes when Ziffr improves the original.

### Add and change a Theme

1. Choose a standard one in the table, for example **Quiet**. The page shows a sample slide and real Widgets with your Metrics.
2. Choose **Add to this Workspace to edit**. It is now yours.
3. Change a colour, font or corner. The preview changes at once; click a part of the preview to jump to its setting.
4. Choose **Save App Content**. Every dashboard and deck using it changes with it. **Discard** returns to the saved version and **Reset to Ziffr's** puts Ziffr's colours, fonts and corners in the draft. Leaving with changes asks first.

**As designed** and **In dark** switch the preview. If a colour makes text hard to read, the bar offers **Make readable** (and **Undo this change**); it only advises, so you can save anyway. While **Keep matching colours in step** is on, a change to the cards' colour also moves text and ground just enough to stay readable; a colour you set yourself stays put until you choose **Follow again**. In the chart colours a period on target is green and one that missed it red.

To give Ziffr's own screens other chart, Good and Bad colours, use the **Status** and **Charts** groups of the [App tab](#the-app-tab).

### Name and colours

| Setting | What it colours |
|---|---|
| **Name** | The Theme's name in the picker. |
| **Behind the cards** | The background behind Widgets. |
| **Cards and slides** | Cards and slides. |
| **Text and values** | Text and numbers. |
| **Labels and axes** | Labels and chart axes. |
| **Lines and grid** | Lines and grid lines. |
| **Highlight** | Things picked out for attention. |
| **Good**, **Bad** | Good and bad values, according to the Metric's Polarity. |
| **Target band** | The Target Range. |
| Data colour 1 to 5 | Chart lines and bars; the first is used for a single Metric. |
| **Cover**, **Cover text**, **Cover accent**, **Soft accent** | On slides: a dark panel, its words and accent, and a pale accent. Each is worked out from the colours above until you set it; **Auto** goes back. |

### In a dark Appearance

The setting **In a dark Appearance** decides what happens for viewers whose [Appearance](28-your-settings.md#appearance) is dark:

| Option | What it does |
|---|---|
| **Follows the viewer's Appearance** | The default: dark viewers see the Theme's dark variant, also when presenting. |
| **Always as designed** | Looks the same for everyone, for brand decks. |

Every Theme has a dark variant. Standard Themes and Themes from a file may carry one designed with them (Ziffr Dark is dark already). Otherwise Ziffr works one out and checks contrast; if that fails it uses Ziffr Dark's colours. The note under the setting says which you have. Snapshots, View Links and PowerPoint and PDF exports keep the look they were made with. A Theme file holds only the designed dark variant, not a worked-out one, and changing a colour does not change it.

### Fonts and cards

| Setting | What it does |
|---|---|
| **Headlines**, **Text**, **Figures** | The fonts for headlines, text and numbers. |
| **Corners** | 0 to 16 pixels. |
| **Cards** | **Hairline and soft shadow** or **Plain, no edge**. |

Fonts: Inter, IBM Plex Sans, Libre Franklin, Source Serif, Playfair Display, Georgia, Arial, Geist Mono, IBM Plex Mono, Geologica, Geologica Sharp, Bricolage Grotesque, Bricolage Grotesque Condensed and Newsreader. Ziffr serves the last five itself (SIL Open Font License); a Theme using one needs Ziffr 0.23 or later. A Theme naming General Sans shows Inter.

Below the groups, Owners and Admins pick the team default **Fonts**, saved at once. Anything but **From the Theme** replaces every Theme's fonts in mails, the form link, and dashboards and decks without fonts of their own.

### Slides and logo

| Setting | What it does |
|---|---|
| **Add logo** | Puts your logo on every slide. PNG, JPEG or plain SVG, up to 256 KB and 512 × 512 pixels (not WebP). Then choose its place (**Top left**, **Top right**, **Bottom left**, **Bottom right**) and **Logo width** (40 to 400). Bottom left replaces the footer, bottom right the slide number. |
| **Background image** | A picture behind every slide: PNG, JPEG, WebP or SVG under 2 MB. |
| **Footer** | A line at the bottom left, such as "Northwind Goods, internal". A deck can set its own. |
| **Numbers** | Shows slide numbers. |
| **Title px** | 24 to 96. |
| **Body px** | 12 to 48. |

### Manage Themes

Most choices are in a row's menu in the panel (**More for …**); some are also above the picture.

| Choice | What it does |
|---|---|
| **Duplicate** | Copies the Theme. **New look**, and **Add to Workspace** on a standard one, start a Theme too. |
| **Download** (above the picture: **Download the look**) | Saves a `.ziffr-theme.json` file (colours, fonts, cards, slide settings; no logo or image). Open to everyone, also for Standards. |
| **Versions** | Shows earlier states and lets you go back. |
| **Make team default** | Uses it wherever nothing else was picked. |
| **Rename** | Changes the name; the **Name** field does the same. |
| **Delete** | Removes it after you confirm; dashboards and decks switch to the team default. The team default itself cannot be deleted. |

**Make team default**, **Duplicate**, **Rename** and **Delete** are for Owners and Admins. A Workspace keeps at most 50 Themes.

**Load a Theme file:** open **All looks**, choose **Load a look file**, paste or upload the file, and choose **Add to the Workspace** once it "passes the checks". It becomes a new Theme and is noted in the Audit Log. How to write a file is in the [Themes guide](../guides/themes.md).

### Outside the app

The team default Theme also dresses what Ziffr sends and shows outside the app (this is not a person's **Appearance**):

| Where | What it takes |
|---|---|
| Mails (Prompts, reminders, Alerts, invitations, usage digest, Share Proposals) | Logo or Workspace name, accent bar, footer and fonts. Only a PNG or JPEG logo up to about 150 KB is attached. Dark mail apps get Ziffr's dark colours with your accent. Plain text is always sent too. |
| Form link and View Link pages | Logo or name under an accent bar (see [the personal form link](11-adding-values.md#the-personal-form-link) and [View Links](18-findings-and-sharing.md#view-links)). |
| Ziffr's own frame | Accent, fonts and logo, unless a look on the App tab is the team default or someone chose another. A starter Theme changes nothing; high contrast stays as it is. |
| Slack | A side bar in the accent. |

In mails the From name is always "<Workspace> via Ziffr" and the footer "Sent by Ziffr for …"; an invitation or shared dashboard names the sender. Sign-in mails and mails without a Workspace stay in Ziffr's own look. Links are buttons or short words, never long addresses; the plain-text version has every link in full between angle brackets.

Too pale an accent is replaced by a darker shade where it would be unreadable. The **Email** previews change as you edit. A Theme from a Starter Kit may show the Starter Kit's logo, so **Make team default** (and picking it for a dashboard or deck) asks once and names whose logo it is. Installing a Starter Kit never changes the team default.

## Picking a theme for a dashboard or deck

1. On a dashboard or deck you own or edit, open the theme picker (the palette icon; on a deck, **App Content** under **Look**).
2. Choose a Theme. The first choice, shown with "(team default)", follows the default even when it changes later. Any other sticks.

Viewers see the chosen Theme. **Edit App Content** next to it opens the settings, and **Fonts** changes only the fonts (for [dashboards](17-dashboards.md) as for [decks](#fonts-of-a-deck)). Owners and Admins also see **Standard App Content** in the picker; choosing one adds it to the Workspace and applies it.

In the demo, where visitors may change things, you can copy, add and shape Themes and use them on your own dashboards, but the demo's own Themes and the team default stay as they are and no logo or background picture can be added. You can make and delete your own decks, but not change their look or **Make the slides again**; the demo's decks stay, and sharing and View Links are off. What you make is seen by others who look as the same made-up person and is gone when the demo starts fresh. Where changing is switched off, the demo saves nothing.

## The App tab

The **App** tab holds the Workspace's looks for Ziffr's own screens. One of them is the **Team default**: everyone in the Workspace wears it who has not chosen another. Owners and Admins manage the looks. Members see the list, pick their own and download looks. Guests do not have the tab.

The tab opens on the editor. Its top bar names the look shown, with its colours and **Team default** where it is one. **All looks** opens the panel of looks, like the one on [the Content tab](#the-app-content-page): the Workspace's saved looks (at most 20) under **This Workspace**, and **Ziffr's look** under **Standard**. Choose a name to show it in the editor.

The dot in front of a look is your own pick. It changes your screens only, is saved for each Workspace on its own and is kept when you sign out. Picking the team default follows it, also when it changes later. Picking any other look keeps that one; if it is deleted, you see the team default again.

| Choice | What it does |
|---|---|
| **Make team default** | Makes it the Workspace's look, after you confirm. On **Ziffr's look** this goes back to Ziffr's colours for everyone; saved looks and the logo stay. |
| **Download** | Saves it as a file. Open to everyone. |
| **Rename**, **Duplicate**, **Delete** | For Owners and Admins. **Ziffr's look** only has **Duplicate**. The team default cannot be deleted. |

These are in a row's menu (**More for …**). **New look** saves a copy of Ziffr's look under the name "New look" and opens it. **Load a look file** takes a pasted or uploaded file, lists what is wrong with it, and saves it at once, named after the file (else "Loaded look"). Neither changes anything for anyone until the look is picked or made the team default.

To edit a look:

1. Open **Appearance** and the **App** tab, choose **All looks**, pick the look and close the panel. **Ziffr's look** is read-only: choose **Duplicate to edit** to work on a copy.
2. Set the **Name**, then pick a section: **Menu**, **Logo**, **Buttons**, **Page**, **Text**, **Lines**, **Status**, **Charts**, **Fonts** or **Corners**. Each colour has a picker and a hex field (rgb(r g b) and oklch(L C H) work too). Choose **Light** or **Dark** to set each.
3. Watch the picture; nothing changes until you save.
4. Choose **Save**. If this is the team default, everyone who wears it sees the change.

Empty fields keep Ziffr's value, and an empty dark colour is worked out from the light one. **Duplicate** and **Download the look** are above the picture. The logo is the team default App Content's, so it shows on slides and mails too; you can add, replace or remove it and **Save** whichever look is shown, also **Ziffr's look**. These colours and fonts replace the ones App Content gives the app.

Ziffr checks contrast: text needs 4.5:1, outlines and chart colours 3:1. A failing pair is named, **Make readable** fixes it, and **Save** stays off until all pass. **Discard** returns to the saved look. **Reset to Ziffr's** fills the fields with Ziffr's values; nothing changes until you save. High contrast ignores any look, and the Ziffr wordmark stays.

## Related

- [Dashboards](17-dashboards.md)
- [Findings, sharing and Snapshots](18-findings-and-sharing.md)
- [Starter Kits](23-starter-kits.md)
- [Making your own Theme](../guides/themes.md)
