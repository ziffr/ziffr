# Ask Ziffr: paragraph for the data processing text (DRAFT)

**DRAFT for the owner and the lawyer. Not legal advice, not yet in force, not published.** The data processing page and the agreement for hosted Ziffr live on ziffr.net, outside this repository; no such file exists here (checked in `docs/`, `apps/web` and the legal links, which only point to ziffr.net). This is the paragraph spec 0119 asks for, ready to be placed there. Hosted switch-on of Ask Ziffr with a key, and of Chat writes, needs the owner and the lawyer to have read it first.

## Paragraph

> **Ask Ziffr (answers to open questions in chat apps).** This is off until a Workspace Owner adds a key from their own model provider. The provider is then the customer's own processor, chosen and instructed by the customer; it is not a sub-processor of Ziffr. Ziffr passes the data to that provider on the customer's instruction, only what is needed to answer a question: the question the person typed and the figures, Metric names, descriptions and Takeaways that person may see. Ziffr keeps no copy at the provider. Ziffr itself keeps, for each question, a record sealed with the Workspace's key (when, who, which chat app, the question, the answer, steps and tokens); the question and the answer are deleted after 30 days, the counts stay.

## Paragraph for the Organisation's key

> **Organisation key.** An Organisation Admin may store one key from the customer's own model provider for the whole Organisation. Ziffr keeps it sealed with the Installation's secrets key and shows only its last four characters and the day it was set; no screen, log line or export holds it. A Workspace's Owner or Admin may choose to copy it into their Workspace after accepting the same notice there; the copy is sealed with the Workspace's key and is then the Workspace's own. Later changes to the Organisation's key do not change a Workspace's copy. An Organisation Admin never reads a Workspace's questions, answers or numbers.

## Paragraph for Chat writes (preparing changes for confirmation)

> **Chat writes (changes confirmed in the chat app).** This is a separate switch of the Workspace, off by default, that an Owner or Admin may turn on only where Ask Ziffr is on. The model provider then sees nothing new about values beyond what reading already shows it (the question the person typed and the figures, names and descriptions that person may see). The model only proposes a change as structured fields; Ziffr checks them, writes the summary the person reads and the confirmation itself, and records nothing until the same person confirms it in the same conversation, within 10 minutes. For each proposed change Ziffr keeps a Chat Proposal: its kind, state, times, the chat app, conversation and message it belongs to, and its arguments (the numbers) sealed with the Workspace's key. It holds no message text of the person. A Chat Proposal is deleted 30 days after it was made at the latest; the Audit Log keeps one line for each step (kind, count, Metric ids, who, when) without values or words, and recorded values are in the Metric's own history like any other value.

What this changes: the provider receives the same kinds of data as with reading, and no summary, confirmation or button text is created by the provider. Chat writes can only record a value or take one back; it cannot delete, share, approve or send anything. Nothing here says that Chat writes is switched on for any Workspace or Installation: it is off until an Owner or Admin switches it on.

## Same sentences elsewhere

- Workspace settings, Ask Ziffr: the box before **Save key** (see `apps/web/src/app/settings/workspace/ask-ziffr.tsx`) says where the questions go and that the provider's terms apply.
- User guide: `docs/user-guide/16-workspace-settings.md`, section Ask Ziffr, "What goes to your provider"; for Chat writes `docs/user-guide/04-connecting.md`, "Doing things by chat".
