# Draft texts for the private starter kits

**DRAFT. Not published, not live, not part of any release.** The owner edits and approves every line. The privacy notice lives on ziffr.net (website repository), so the notice line below is a proposal to paste there; nothing in this repository changes the live notice. Part of spec 0105 (Private-use starter kits and ways in), ticket 2, issue #2759 (Draft the privacy line and Marketplace page text for the private starter kits). Owner decisions: Q3 (not for medical use in the first line of the check-in page), Q4 (an agent drafts, the owner edits), Q1 (one budget kit), Q6 (check-in keeps 8 Metrics).

Wording follows spec 0105 section "Privacy: what the notice must say", ADR 0012 (a key per Workspace, not end-to-end) and the threat model. Check each claim against them again before the line goes live.

## 1. Privacy notice line (proposal for ziffr.net)

**Health and money starter kits**

Some starter kits hold health or money numbers about you: mood, sleep, exercise and weight, or what you spend. Health data is a special category of personal data under the GDPR (Article 9). We keep it only because you choose to send it, and that choice is your explicit consent. You withdraw it by deleting the numbers.

What is kept: the numbers you send, with the date, and the names you give them. Nothing else about your body or your money, and never a bank login or a health account login.

Who can see it: only you, and anyone you share a dashboard or a Snapshot with. Your numbers are stored encrypted under a key that belongs to your Workspace, so a stolen copy of the database is unreadable. This is not end-to-end encryption. Ziffr's server has to read your numbers to do its job (to add them up, draw a dashboard or ask you for them each evening), so whoever runs the server can in principle read them. On the hosted service that is Ziffr. If you run Ziffr yourself, that is you.

On the way in: a message such as "mood 4" travels through the chat app you send it from (Telegram, Slack, Microsoft Teams or WhatsApp) or through your mail provider, under their terms and not ours. Every starter kit also works with the web form alone, with none of them.

Not medical advice: Ziffr does not read your numbers as a doctor would. It does not diagnose, warn or advise. A trend on a dashboard is only your own numbers drawn over time.

Deleting: you can download all your numbers at any time, delete a single Metric, or delete the whole Workspace. Deleting the Workspace destroys its key. Backups made earlier are kept for the backup period (30 days on the hosted service) and then gone. A dashboard, deck or link you shared keeps showing what it showed until you remove it.

## 2. Marketplace page: Daily check-in

**Title:** Daily check-in

**Not for medical use.** This starter kit keeps your own daily numbers. It does not give medical advice and it is not a medical product.

**Short line (under 140 characters):** Five numbers about your day and their weekly averages, asked each evening. Private to you.

**Text:**

Once a day, in the evening, Ziffr asks you for five numbers: mood, energy, stress, sleep and exercise. You answer in one message, by chat or email, for example "mood 4, energy 3, sleep 7". A dashboard shows how each number moves, and a weekly average of each is worked out for you. Water, weight and one good thing from the day are in the optional starter kit Daily check-in extras.

Only you see your numbers, unless you choose to share a dashboard. Health numbers are sensitive: read what we keep and who can see it in the privacy notice (link) before you start.

**What you need:** a chat app or an email address you already use with Ziffr, or just the web form. Room for 10 Metrics (five daily, five weekly averages): the Free plan holds 10, so this starter kit fills it. With the Daily check-in extras (3 more) or with the Project budget starter kit you need the Small plan.

**Tip:** on your phone, use the microphone on the keyboard and say "mood 4". The voice-message button does not work.

**Good to know:** a score from 1 to 5 is a habit, not a rule; Ziffr does not stop you from sending 9. A number sent in chat passes through the chat app's servers.

## 3. Marketplace page: Project budget (wedding)

**Title:** Project budget: wedding

**Short line (under 140 characters):** Spending in eight categories that adds up as you pay, with a total and guests confirmed. Private to you.

**Text:**

Send each cost when you pay it, for example "flowers 450", and Ziffr adds it to its category. Total spent adds the categories up. A dashboard shows the total, each category against the amount you planned, and how many guests have said yes.

Planning something else? Rename a category: Venue can become Materials, Flowers can become Flights. Your numbers stay. It works for a renovation, a trip or a move as well.

Money numbers are sensitive. Ziffr keeps only the amounts you send, never a bank login and never your guests' names (only a count). Only you see them, unless you share the dashboard with your partner; make them a Submitter if they should add costs too. Read what we keep and who can see it in the privacy notice (link). Leave account numbers out of anything you paste in.

**What you need:** your planned amount for each category, and a chat app, an email address or the web form. Room for 10 Metrics: the Free plan holds 10, so this starter kit fills it. Together with the Daily check-in you need the Small plan.

**Tip:** digits only, no currency word. Say "flowers 450" into the microphone on your phone keyboard; the voice-message button does not work.

## 4. Marketplace page: Spending, month by month (with Subscriptions)

**Title:** Spending, month by month

**Short line (under 140 characters):** What you spend each month in five categories, and what your subscriptions cost. Private to you.

**Text:**

Send each cost when you pay it, for example "food 45", and Ziffr adds it to its category for the month. Spent this month adds the categories up. A dashboard shows the month, each category against the amount you planned, and your subscriptions.

Once a month Ziffr asks what your subscriptions cost: the total per month and how many you pay for. It works out what that is over a year, and adds up what you saved by cancelling. Not using subscriptions? Leave those four Metrics out: the rest works on its own.

Money numbers are sensitive. Ziffr keeps only the amounts you send, never a bank login and never an account number. If you start from a bank export, add up each category in your own sheet and send only the totals. Only you see your numbers, unless you share the dashboard with your partner; make them a Submitter if they should add costs too. Read what we keep and who can see it in the privacy notice (link).

**What you need:** your planned amount for each category, and a chat app, an email address or the web form. Room for 10 Metrics: the Free plan holds 10, so this Starter Kit fills it (6 without the subscriptions). Together with another Starter Kit you need the Small plan.

**Tip:** digits only, no currency word. Say "food 45" into the microphone on your phone keyboard; the voice-message button does not work.

**Good to know:** the biggest category is not worked out for you: Ziffr's formulas have no "largest of" yet, so read it from the dashboard bars.

## Open points for the owner

- "starter kit" is the public word here. The Pack files and the app still say "Pack" (#2516, call a Pack a starter everywhere), so the app and these texts will disagree until that lands.
- The 30-day backup period is the hosted figure from the threat model; check it before the line goes live.
- Link targets for "privacy notice" are left as (link) until the notice is live.
- The kit JSON files are not touched here (#2758, tidy the two kits, owns them); the page texts above should be compared with their summary and guide once that lands.
