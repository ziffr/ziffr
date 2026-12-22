# 0129: A test that asks for a reply, on every channel

**Status:** in progress. Owner request and approved mock-up, 2026-12-22. Builds on spec 0052 (Test Messages), spec 0075 (WhatsApp), spec 0076 (Teams) and spec 0063 (Practice Workspaces).

## Why

A channel can be "Connected" and still not reach the person: a wrong address, a muted bot, a chat that was never opened. Today the person can send themselves a Test Message, but it cannot be answered, so Ziffr never learns that the way back works too. The owner asked for a button on every channel that sends a short test and asks the person to reply, so that Ziffr can show a check mark when the channel is fully established: it reaches the person, and the person's reply reaches Ziffr.

## What a person sees

One row per channel (email, Slack, Telegram, Teams, WhatsApp), on the Connections page (each app's page) and on Your channels, with four states: not tested, waiting for the reply, works (a check mark and the day and time), and reply not counted (an email reply that came from another address). A channel that is not set up has the button switched off and says "Available once the channel is connected." The page updates by itself while a test waits and stops looking when the test ends. On a phone the row is one column.

## Decisions

1. **A Channel Test is a Test Message that asks for a reply** (GLOSSARY: Channel Test). It goes through the normal send path (Outbox, held-back rules, blocks, Practice Workspace rules) as a Delivery of kind `test`, so everything that holds or stops a Test Message holds or stops it.
2. **Only to oneself.** The recipient is the acting person; no input names an address or an account. Never through an Access Key, in the demo, or for a Guest. The core checks the Workspace and the membership again.
3. **Limits.** The same claim as a Test Message (3 by one channel in 10 minutes, 20 a day, 5 in a trial; `claim_test_message`). A test expires after 24 hours. Pressing again ends the earlier waiting test.
4. **What counts as the reply, per channel.**
   - Email: a reply to the test email, from the address Ziffr sent it to. From any other address the test stays waiting and the row says "Reply from <address>" (the words of the first steps: `wrong_sender`). The email carries the same random reply address as any email Delivery.
   - Slack: a reply in the thread of the test message, or a plain direct message to the Ziffr app within 30 minutes after the test. The text asks for a reply in the thread.
   - Telegram: a reply to the test message (swipe or press and hold, then Reply), or a plain message to the bot within 30 minutes.
   - Teams: the next message the person writes to the app in that chat within 30 minutes (a Teams chat has no threads).
   - WhatsApp: a reply that quotes the test message, or a plain message within 30 minutes. A test sent outside WhatsApp's 24-hour window waits for an approved template like any other message.
   Only the person's own linked account counts, as linked now. Anyone else answers nothing.
5. **The reply is consumed by the test** and never taken as a number, a question or a note. Ziffr answers once: "Thank you, this channel works." (German where the Workspace reads German.)
6. **Data.** `channel_tests` holds one row per test: Workspace, person, channel, the Delivery, state (`waiting`, `works`, `wrong_sender`, `expired`, `replaced`), times. No address, no text, no token: the reply address token stays on the Delivery as for every email. It dies with its Workspace and its person (cascade, and the erase list). A person sees only their own row: the page reads through a core function that takes the acting person, because a channel's state is about one person's account.
7. **Audit.** `connector.channel_test_sent` and `connector.channel_test_confirmed`, with the channel only.
8. **Practice Workspace.** A Channel Test is a message a person sends to themself, so a Practice Workspace follows the same rules as for a Test Message: it goes only where `mayQueue` allows (the person's own recorded chat), otherwise it is kept and says why.

## Not in this spec

A test of a channel for another person ("test Anna's Slack"), reading the reply's words for anything, and repeated automatic tests.

## Done when

The five channels send a test that asks for a reply, the reply is consumed and shows the check mark on the rows, a wrong email sender shows its words, the limits and expiry hold, and the guide, glossary and release note say so.
