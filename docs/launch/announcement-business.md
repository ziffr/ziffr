# Launch announcement: for people who work with numbers

Draft for the blog, LinkedIn and the newsletter. For the developer version see [announcement-developers.md](announcement-developers.md). Replace the `[…]` before publishing.

---

# Ziffr: the record of your numbers

A dashboard shows the numbers your systems already know. But the numbers that matter most are often not in a system. Cost comes from the accountant, headcount from HR, churn from a spreadsheet. Someone has to ask for them, wait, remind, and paste.

**Ziffr keeps the record of your numbers.** Paperless keeps your documents. Ziffr keeps your numbers.

You define the numbers you care about. Ziffr asks people for the values when they are due, or people and systems send them in on their own. Every value is kept with its history, where it came from and what people said about it. For one person, a team or a business.

## What a BI tool leaves open

If you have used a business intelligence tool, you know what it is good at: drawing charts from data that is already in a database. Ziffr is for what comes before and around that.

- **It shows numbers. It does not ask for them.** In Ziffr a Workflow asks the right people each period, reminds whoever forgets, and tells the owner when a value is late.
- **It shows today's value. It does not keep the story.** Ziffr keeps who sent each value, when, through which channel, and what happened to it: replaced, corrected, approved, locked.
- **It has no place for the question.** "Why did cost jump in August?" is asked and answered in a Thread on the value itself, or by replying to the email.
- **It needs a data warehouse first.** Ziffr does not. A number can start as a sentence in a message.

Ziffr is not a replacement for your charts. It has dashboards, decks and analyses, and it can sit next to your BI tool as the place where the numbers live.

## Numbers in, from where people already are

People answer in the tool they already use:

- a personal form link, with no account needed
- a reply to an email
- a message in Slack, Telegram or Microsoft Teams (Teams is in preview)
- one sentence, such as "KW 46: 2" (in six languages)
- a spreadsheet, pasted or dropped in

Systems send values in through the REST API or through a Feed, for example from a CRM or a data warehouse. An AI assistant, such as Claude, can record values through the MCP server.

## Numbers out, to where people work

- Dashboards you build by drag and drop, and Snapshots that fix a dashboard to one period
- Decks, exported to PowerPoint or PDF
- Alerts when a value reaches a share of its target, crosses a number, changes more than expected or is not in on time
- Signed webhooks and ready-made n8n templates, so a question or a task reaches the tool where your team works
- View Links for people outside your team

## A hub in the background

Ziffr does not ask you to move your work into it. It sits behind your tools as the one place where each number lives, the way a document archive sits behind your inbox. Search for "cost august" and you get the value, how it came to be and the discussion about it.

An AI assistant reads the same numbers through the MCP server, with the rights of the person it works for. It looks the number up instead of running a live query on every question.

## Numbers people can talk about

The number is the place for the conversation. Questions and tasks sit on the value. People can be asked, can answer, and can propose a correction that someone approves. Unusual values are held for approval before they count. A locked period stays as it was.

## Ready to start, and yours to shape

Start from the Metric Catalog and the ready-made dashboards, or pick a Pack from the Marketplace. A **Pack** is one file that adds Metrics, dashboards, decks, Workflows and more, for example for finance, sales, SaaS, support or a sports club. You can make your own and share them on the Marketplace, or pass the file on. View Designs and Analysis Recipes are plain files that change how a number is drawn or analysed, with no code.

## Yours to run, or ours

- **Try it:** the demo at [demo.ziffr.net](https://demo.ziffr.net) needs no account. "Try it for real" gives you a Workspace of your own for 30 days.
- **Hosted by us:** [Describe the hosted offer at ziffr.net and what it costs: to be filled in.]
- **On your own servers:** two commands start Ziffr with Docker. The source code is available, so you can read it, run it and change it for your own use. Ziffr is source-available, not open source: it uses the Business Source License 1.1, and every version turns AGPL after three years.

## Where Ziffr stands today

Ziffr is in its 0.x releases. It is used and tested, but names and settings may still change between versions. Not there yet: WhatsApp and ticket systems are simulated Connectors.

**[Try the demo](https://demo.ziffr.net)** · **[Read the user guide](https://github.com/ziffr/ziffr/blob/main/docs/user-guide/01-what-ziffr-is.md)** · **[Star Ziffr on GitHub](https://github.com/ziffr/ziffr)**
