# Ask Ziffr: paragraph for the data processing text (DRAFT)

**DRAFT for the owner and the lawyer. Not legal advice, not yet in force, not published.** The data processing page and the agreement for hosted Ziffr live on ziffr.net, outside this repository; no such file exists here (checked in `docs/`, `apps/web` and the legal links, which only point to ziffr.net). This is the paragraph spec 0119 asks for, ready to be placed there. Hosted switch-on of Ask Ziffr with a key needs the owner and the lawyer to have read it first.

## Paragraph

> **Ask Ziffr (answers to open questions in chat apps).** This is off until a Workspace Owner adds a key from their own model provider. The provider is then the customer's own processor, chosen and instructed by the customer; it is not a sub-processor of Ziffr. Ziffr passes the data to that provider on the customer's instruction, only what is needed to answer a question: the question the person typed and the figures, Metric names, descriptions and Takeaways that person may see. Ziffr keeps no copy at the provider. Ziffr itself keeps, for each question, a record sealed with the Workspace's key (when, who, which chat app, the question, the answer, steps and tokens); the question and the answer are deleted after 30 days, the counts stay.

## Same sentences elsewhere

- Workspace settings, Ask Ziffr: the box before **Save key** (see `apps/web/src/app/settings/workspace/ask-ziffr.tsx`) says where the questions go and that the provider's terms apply.
- User guide: `docs/user-guide/16-workspace-settings.md`, section Ask Ziffr, "What goes to your provider".
