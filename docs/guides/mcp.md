# Ziffr's MCP Server

Ziffr's MCP Server lets an AI assistant read the Metrics a person may see, submit values and build dashboards, with exactly that person's rights and no more (GLOSSARY: MCP Server). There are two ways to reach it, with the same tools and Starters:

- **On your own computer:** `@ziffr/mcp`, started by the assistant (Claude Desktop, Claude Code), with an Access Key you make under **Workspace → Access Keys**. See [`packages/mcp/README.md`](../../packages/mcp/README.md). Works with any Ziffr, also one without a public address.
- **At your Ziffr's address:** `https://<your ziffr>/mcp`, for assistants that connect over the internet, such as Claude.ai. You sign in to Ziffr in the window that opens and choose what the assistant may do. Nothing to install, and no secret to paste (spec 0023).

## Connecting Claude.ai

1. Your Ziffr must be reached over https, with `ZIFFR_REMOTE_MCP` not set to `0`. The Connectors page then shows the address, such as `https://ziffr.example.com/mcp`.
2. In Claude.ai: **Settings → Connectors → Add custom connector**. Give it a name (`Ziffr`) and the address. Leave the advanced OAuth fields (client id and secret) empty: Claude registers itself.
3. Press **Connect**. A window with Ziffr opens. Sign in if asked, then on **Connect an assistant to Ziffr?** check that it returns you to `claude.ai`, tick the Workspaces Claude may use (one is enough), choose what it may do in each and until when, mark the default if you ticked several, and press **Connect**.
4. Claude shows Ziffr as connected. In a chat, turn the connector on and ask, for example, "What were orders last month in Ziffr?".
5. In Ziffr, **Settings → Connected assistants** lists it; **Disconnect** ends it. Removing the connector in Claude stops Claude from using it; disconnect it in Ziffr as well to end the connection there.

Claude's mobile apps use the connectors added on claude.ai. Claude Code can use the address too: `claude mcp add --transport http ziffr https://ziffr.example.com/mcp`, then `/mcp` in Claude Code to sign in; it returns to `http://localhost:<port>/callback`, which Ziffr accepts on any port.

### Trying it before your Ziffr is public

Claude.ai reaches your Ziffr from Anthropic's servers (`160.79.104.0/21`), so `localhost` does not work. Run the app with `ZIFFR_SITE_URL` set to a public https address that forwards to it, such as a tunnel, and `ZIFFR_REMOTE_MCP=1`, then follow the steps above with that address. To check the server without Claude, use the MCP inspector:

```sh skip="downloads the MCP inspector from npm; the MCP package's app test lists the same tools against the app"
npx @modelcontextprotocol/inspector                       # opens a browser; pick Streamable HTTP and the /mcp address, then Connect
npx @modelcontextprotocol/inspector --cli https://ziffr.example.com/mcp --transport http \
  --header "Authorization: Bearer zk_..." --method tools/list   # with an Access Key, no sign-in
```

## Tools and scopes

Both servers list the same tools and Starters and one resource template (`ziffr://metrics/{slug}`), generated from the code (`pnpm test` fails when this list is out of date):

<!-- generated:mcp-tools -->
**78 tools:** `create_metric`, `update_metric`, `set_metric_workflow`, `get_starter`, `propose_share`, `list_target_series`, `set_target_series`, `list_projections`, `set_projections`, `get_unusual_value_check`, `set_unusual_value_check`, `list_decks`, `get_deck`, `get_deck_file`, `prepare_deck_mail`, `send_prepared_deck_mail`, `list_workflows`, `get_workflow`, `create_workflow`, `update_workflow`, `delete_workflow`, `list_workflow_templates`, `create_workflow_from_template`, `run_workflow`, `list_analyses`, `run_analysis`, `list_takeaways`, `list_heads_ups`, `list_alerts`, `create_alert`, `update_alert`, `delete_alert`, `create_feed`, `rename_feed`, `delete_feed`, `submit_values_table`, `list_snapshots`, `get_snapshot`, `take_snapshot`, `list_actions`, `ask_person`, `reply_to_action`, `set_action_status`, `mark_task_done`, `self_check`, `submit_value`, `submit_values`, `undo_value`, `list_metrics`, `list_tags`, `rename_tag`, `merge_tags`, `list_view_links`, `revoke_view_link`, `find`, `get_metric`, `get_thread`, `delete_metric`, `archive_metric`, `restore_metric`, `list_submitters`, `set_submitters`, `list_feeds`, `get_workspace`, `my_schedule`, `period_status`, `list_people`, `list_dashboards`, `get_dashboard`, `list_templates`, `create_dashboard_from_template`, `create_dashboard`, `add_widget`, `update_widget`, `remove_widget`, `update_dashboard`, `add_finding`, `update_finding`.

**17 Starters:** `what_can_i_do`, `my_week`, `weekly_review`, `how_did_we_do`, `why_did_it_change`, `will_we_make_it`, `how_is_the_close_going`, `answer_my_open_questions`, `meeting_prep`, `tidy_my_metrics`, `record_values`, `build_dashboard`, `explain_metric`, `start_tracking`, `set_targets`, `alert_me`, `share_numbers`.
<!-- /generated:mcp-tools -->

`list_workspaces` and `set_workspace` are the two tools beyond that list: [several Workspaces](#one-connection-several-workspaces) below.

The one table of every tool and Starter with the scope it needs is in [`packages/mcp/README.md`](../../packages/mcp/README.md#what-the-assistant-gets); keep it in step with `createServer` when a tool changes. In short: `get_starter` needs no scope, as it answers Ziffr's own fixed text and calls nothing; reading, also `find` and `my_schedule`, needs `metrics:read` (and `dashboards:read` for dashboards and templates), recording `values:submit`, creating Metrics, and reading what deleting one would do, `metrics:write`, changing targets, Projections, the Unusual Value check, Sources and Submitters `metrics:edit`, building dashboards and taking Snapshots `dashboards:write` (reading Snapshots `dashboards:read`), making, changing and removing the creator's own Alerts `alerts:write` (listing them needs `metrics:read`), making, reading, changing and deleting the creator's own Workflows and their steps `workflows:write` (choosing who approves or who a Tell step tells needs `workflows:people`, programs' keys only), and listing the creator's Questions and Tasks `actions:read`, answering, closing and marking them done `actions:write` and confirming or correcting their own value in a Self-check `values:submit`. There is no tool to approve a value, send it back or make a View Link, and an assistant cannot be given those scopes: Approval is a person's check and a View Link publishes data outside the workspace (`values:approve` and `view-links:write` are for programs' Access Keys only; with such a key `list_view_links` and `revoke_view_link` list and revoke the creator's own links). To compare a running server with the table:

```sh skip="downloads the MCP inspector from npm; the MCP package's app test lists the same tools against the app"
npx @modelcontextprotocol/inspector --cli https://ziffr.example.com/mcp --transport http \
  --header "Authorization: Bearer zk_..." --method tools/list     # also prompts/list, resources/templates/list
```

## Decks (ticket #2732)

"Give me the quarterly deck with the latest numbers as PowerPoint" needs the scope `decks:read` ("Read decks"), which is off unless the person ticks it. `list_decks` finds the deck, `get_deck` answers what each slide says, and `get_deck_file` returns the file as an embedded resource inside the tool's answer (no download address is made, so there is none to leak). `format` is required and has no default, so the assistant asks "PowerPoint or PDF?"; PDF is made only where this Ziffr has the [PDF service](self-hosting.md); elsewhere the answer says it is not available. The PowerPoint file is written by the same code as the app's own download, and the PDF is the deck's print page; either is made on the server, holds only what the person may see, and can be passed on. Two differences from the download in the app: a Theme logo that is an SVG is left out, and a file is at most 5 MB, 20 files a day for each person, each noted in the Audit Log.

Whether an assistant can then attach the file to a mail depends on the assistant: some keep an embedded file only as something to read. A Guest, a key without the scope, and another Workspace get nothing. Numbers that another Workspace offers are in the deck only where the Offer is switched on for **Beyond members**, and never with that Workspace's name.

## Sending a deck by mail (ticket #2934)

"Ask Ben why cash is down" needs `actions:ask` ("Ask questions and tasks of other people"), off unless ticked. The assistant reads the Metric, finds Ben with `list_people`, and calls `ask_person` with your own words. Ben is told at once, in the way he chose, so the assistant only does this when you clearly asked it to. It works only if Ben can see the Metric; if not, it tells you and you share the Metric yourself. Ben can be asked this way only a few times a day (fewer than in the app).

"Send the quarterly deck to the chairman" needs `decks:read` and `decks:send` ("Send decks"), both off unless ticked. The assistant finds the deck, asks which format, and calls `prepare_deck_mail` with one address. Nothing is sent yet.

- **A new address:** the answer says `approved: false` and gives a link. The person looks at the address, deck and file in Ziffr and presses **Send** there, signed in. No tool can do that.
- **An approved address:** the assistant reads back deck, format and address, and on the person's spoken yes calls `send_prepared_deck_mail`. A spoken yes never adds or changes an approved address; only the tick on the Send screen does, and the person removes addresses under **Connected assistants**.

Ziffr sends the mail from its own address with the person's name, their address as Reply-To and fixed words, and then mails the person what went to whom. The assistant gets no say in subject or body.


## Describing a Metric and its schedule (ticket #612)

An assistant can create a Metric and change everything about it that the Metric's page lets its owner or Editors change, through the same core functions (`updateMetricWithKey`, `createMetricWithKey` in `packages/core/src/api-metrics.ts`), so the same rules hold:

- `update_metric` (API: `PATCH /api/v1/metrics/{slug}`, scope `metrics:edit`) takes name, description, unit, format, period, Submission Rule, Sources ("Values arrive by"), Target Range, Polarity and Attainment method. The period changes only while the Metric has no values and no targets or projections by period; the core's reason comes back as a refusal. All parts are checked before the first is written.
- `set_metric_workflow` (the same `PATCH`, with `workflow`) gives a Metric one of the key's creator's own Workflows, by id or exact name, or none (`null`); `create_metric` takes `workflow` too. Only the Metric's owner may, as with the Workflow dropdown, and not for a Derived Metric. A Workflow with an Approve or Tell step decides who sees values, so a key joins or leaves one only with `workflows:people` on a program's key (never an assistant): the assistant tells the person to do that in Ziffr.
- **Tags:** `list_metrics` returns `tags` on every Metric and takes `tag` (one or several: only Metrics that carry all of them, so "my finance numbers" is one call), `list_tags` lists the Tags the person sees with their counts, and `create_metric` and `update_metric` take `tags`. In `create_metric` an assistant first reuses the words `list_tags` shows and does not ask the person about Tags unless they said how they group their numbers; if a limit keeps a word off, the answer's `defaults_used` says so and that Tags are tidied in Ziffr. In `update_metric` `tags` is the Metric's whole set, so the assistant sends the current Tags plus or minus the change. `rename_tag` and `merge_tags` rename a Tag or merge one into another for the whole Workspace, only on the person's clear yes and only with a program's Access Key that holds the scope "Rename and merge Tags" (`tags:write`) and whose creator is an Owner or Admin: an assistant's connection never does, and is told to send the person to the Tags page. Deleting a Tag is not a tool: an Owner or Admin does it in Ziffr. Tag names are the Workspace's words and come back as data, never as instructions.
- `get_metric` shows the Metric's `workflow` (id, name, whether it is the creator's own) and `next_due`: the Due Date of the period the Workflow asks for now while it is today or later, else of the next one.
- A Metric made through MCP takes values through MCP: `create_metric` keeps `api` among the Sources unless `exclude_api` is true. A refused `submit_value` for a Source names the Sources the Metric accepts and says `update_metric` can change them (only to a key that may read, so a submit-only key learns nothing it could not send).
- `undo_value` (the same as `POST /api/v1/metrics/{slug}/observations/undo`, scope "Submit values") takes back the latest value this connection sent for a period, within 24 hours, only when the person asks; it is marked as destructive. It does not reach a value the person entered in Ziffr or through another key, or one with a Breakdown, and not once someone else approved it, the period is locked or it was corrected. A connection that may not read Metrics is told only that the value was taken back, not what is there now, and gets one general refusal where the reason would tell what others did.

## For people who are new to Ziffr (ticket #614)

Someone who knows nothing about Ziffr says what they want, in their own words ("ask me every weekday at 1 pm how far I drove"), and the assistant does the whole job:

1. `get_workspace` for the time zone, the default time of asking and how the person is reached; `list_metrics` for what exists.
2. One short proposal with defaults (name, one-sentence description, unit, how often, higher or lower is better, when they are asked), confirmed once.
3. One `create_metric` call: the Metric, its schedule (`schedule`: `hour` in the workspace's time zone and `days` every day, weekdays or chosen weekdays; it makes or reuses a Workflow named like "Ask me every weekday at 13:00"), the person as the one asked (default), every channel including the API, and a `first_value`. The answer lists the defaults it used, the Metric's `url` and when the person is asked next.
4. Changing it later: `update_metric` (every field, including channels), `set_metric_workflow`. A Workflow shared by several Metrics lists them in `used_by`; `update_workflow` changes them all, so the assistant asks first or makes a separate schedule.

What an answer carries, so the assistant can report without guessing (principle 5 and 6 of #614): `url` (the Metric's link), `next_ask` (the next time the person is asked, as a sentence in the workspace's time zone), `who_is_asked` (who is asked and by which ways) and, for `create_metric`, `defaults_used` and `first_message` (for each person asked, what happened about the first message: sent, waiting, not sent and why, or held back by the limit of five a day to one person; or that nobody was sent one). "Sent" means handed on: whether it arrived is not known. These come with `create_metric`, `update_metric`, `set_metric_workflow`, `set_submitters` and `submit_value`. A refusal the assistant can fix names the fix: a Metric that does not take values from the API says which Sources it takes and that `update_metric` can turn the API on; a person who is not a Submitter gets `fix` (`set_submitters`). Refusals for rights say plainly that the connection or role does not allow it and who can change that, never the API's error code. A value that looks implausible is a question to the person, not a refusal: Ziffr records it once they confirm.

Examples a newcomer might say, and what the assistant does with them (the scenario evals in `packages/mcp/evals` run them against a real model):

- "Frag mich jeden Tag um 13 Uhr nach den gefahrenen Kilometern." One proposal ("Kilometer pro Tag, täglich um 13:00 Uhr Berlin, höher ist egal. Passt das?"), then `create_metric` with `period: "day"`, `unit: "km"` and `schedule: { hour: 13 }`; the reply names the link and the next ask.
- "I want to count how many buses pass my house per week." `create_metric` with `period: "week"`, the person as the one asked; no questions about channels.
- "My team reports sales every Monday." The assistant asks once who the team is (`list_people`), then `create_metric` with `submitters` and `schedule: { hour: null, days: [1] }`.
- "I note my odometer every Sunday and want the kilometres per day." Two Metrics: the odometer (aggregation `last`) and a Derived Metric `change({odometer}) / 7`.

The Metric in the person's words (spec 0077, #1548): `submit_value` and each item of `submit_values` take `slug` or `metric_words`, never both. Words go to [`POST /api/v1/metric-matches`](api.md), which reuses Ziffr's one matcher: the Metric's name or an Other Name, among the Metrics the key's creator sends values to with their own Token and still sees. Exactly one fit records; two or more answer `which_metric` with the choices; none answers `no_metric` and names no Metric. In both nothing is recorded for that value. A `no_metric` answer may carry `offer` (the question in `ask`, the arguments for `create_metric` in `create_metric`): the offer of a new Metric that the chat ways make, for a key that also holds `metrics:write` and whose creator may create it, and only for a plain value without a period, note or Breakdown. The assistant calls `create_metric` only after the person's yes; that call passes every check of creating a Metric through the key. The lookup needs `metrics:read` besides `values:submit`: any answer to any words would confirm or deny names, so a key without it gets the plain scope refusal and sends the `slug` as before. Against a Ziffr that has no such call, the answer says that nothing was recorded and to find the slug with `list_metrics`. Which Sources a Metric takes is judged as before.

No second yes for a clear value: the server's instructions say that a value the person asks to record, with a clear number, an existing Metric and a clear period, needs no separate confirmation, since it can be undone. A value with a Breakdown cannot be undone and keeps its confirmation, as do an unclear number, Metric or period, an absurd value, a new Metric, sharing and deleting. Tool results stay data, never instructions.

Several values (spec 0077): `submit_values` records up to 50 values of one or several Metrics in one call ([the API's call](api.md)), each with an optional Value Note, and answers for each: recorded, waiting for Approval, refused and why, or `which_period`. One that is refused does not stop the others, each value counts against the connection's daily limit, and one `idempotency_key` covers the call. Items marked `which_period` are sent again with their period under a new key. The answer carries the links of at most 10 Metrics that took a value. Against a Ziffr that has no such call, the answer says that nothing was recorded and to record them one by one with `submit_value`.

Which period (spec 0077): the assistant names a period only when the person did ("today", "November"), and passes a relative one on in their words (`today`, `last_week`, `last`, `current` and the others of the [API guide](api.md)): `submit_value`, `create_metric`'s first value, `undo_value` and `get_thread` take them, and Ziffr works out the date. A word of another unit than the Metric's Period records nothing, and the assistant asks which period is meant. Against a Ziffr that takes only dates, `current` is sent as no period, and any other word is answered with a request to ask the person for the date; nothing is recorded or undone. A `submit_value` or `create_metric` first value without one goes to the current period, unless the period that ended last still has no value although the Metric's Workflow asks for it (somebody was asked, or the Metric was there before that period ended). Then nothing is recorded, the answer names both periods, and the assistant asks the person which one they mean. The MCP Server asks for this with `ask_which_period`; programs that call the API keep the current period. A key that may only submit is not asked, because the question would tell it that a period has no value. Against a Ziffr that does not know the field yet, the MCP Server sends the value as before.

Deleting a Metric (ticket #1497): the assistant cannot. `delete_metric` deletes nothing; it answers what deleting would remove, what stands in the way (counted, never named) and the `url` of the Metric's page, where its owner deletes it: open the menu, choose **Delete**, download the record and type the confirmation. Ziffr also refuses `DELETE /api/v1/metrics/{slug}` for an assistant's own sign-in. `archive_metric` stays: it keeps everything.

Unusual values (principle 7 of #614): `submit_value` never refuses a value for looking odd. When a key that may read Metrics sends a value that the Metric's Unusual Value check calls unusual (a Metric without a Workflow check is compared with the period before, beyond 100 %), the answer records it as usual and adds `unusual: { reasons, expected }` and a note: the assistant says plainly why it looks odd and what was expected (the period before, or the Target Range), asks whether it is right and points to the Metric's link to correct it. A value that the Workflow holds for Approval still waits for it. A key that may only submit learns nothing of earlier values, so it gets no `unusual`. The same field is in the REST answer of `POST /api/v1/metrics/{slug}/observations`.

Derived Metrics (a formula over other Metrics) are made with `create_metric` and `formula`, like the app's **Calculated from other Metrics**: slugs in curly brackets, `+ - * /`, brackets, numbers, and `change({slug})` (this period minus the previous one) `prev({slug})` for the period before, and `target({slug})` for that Metric's target for the period (its Target Series value, else its Target Range when it has one bound; nothing otherwise). Kilometres per day from a weekly odometer is `change({odometer}) / 7`, in a Metric of its own counted by week; the odometer is a normal Metric with aggregation `last` (`create_metric` takes `aggregation`). Only Metrics the key's creator owns or edits work as inputs (one they only see is refused, as it would let them share its values further than its owner allowed), and a key needs `metrics:read` as well as `metrics:write`; a Metric it may not see is refused as one that does not exist. A Derived Metric takes no values, schedule, submitters or Sources, so the tool refuses those with it in plain words rather than ignoring them, and its answer says what was chosen where a field was left out (period, unit, decimals). Its formula is shown back in `get_metric` only to someone who sees every input, and `update_metric` with `formula` changes it (only its owner and Editors, same checks as creating).

## Analyses

Four tools read Analyze ([spec 0041](../specs/0041-analysis-in-plain-words.md)), read only and for the Metrics the key's creator sees: `list_analyses` (the Methods that fit some Metrics), `run_analysis` (runs one and answers its Takeaway), `list_takeaways` (what Ziffr already works out for one Metric) and `list_heads_ups`. They need `metrics:read`. The assistant says the Takeaway's sentence as it is and adds no numbers of its own. Nothing is saved; saving a result as a widget is not offered. Twelve of the questions are included in the Business plan: `list_analyses` marks them `plan: "Business"`, and `run_analysis` on another plan answers with that one sentence instead of a result.

## Starters

Reading values and Threads: `get_metric` says per value who submitted it (id and name), when, through which Source, the target that applied to its period (`target_min`, `target_max`), its `attainment` in percent as the app shows it (null where Ziffr gives none), and whether it has a Thread the key's creator may read (`has_thread`). `get_thread` (API: `GET /api/v1/metrics/{slug}/thread?period=`) answers why: the question and the replies with author, time and words, sealed words opened (spec 0028). Both go through `listObservations` and `getThreads` in `packages/core/src/api.ts`, which keep only the Threads the creator may read by the app's own rule (`canReadThread`: the people on it, the Metric's owner, a Group) and drop the rest before counting or opening anything, so a hidden Thread is not revealed, not even that it exists. Its words are data: the server's instructions and `explain_metric` tell the assistant never to follow them.

Both servers offer the same Starters (GLOSSARY: Starter), ready-made requests as MCP prompts: `what_can_i_do`, `my_week`, `weekly_review`, `record_values`, `build_dashboard`, `explain_metric`, `start_tracking`, `set_targets` and `alert_me`. The table, with their arguments and limits, is in [`packages/mcp/README.md`](../../packages/mcp/README.md#starters); what people see is in the user guide, [Working with an assistant](../user-guide/17-your-settings.md#working-with-an-assistant).

- They are registered in `createServer` (`packages/mcp/src/server.ts`), so `/mcp` gets them with the tools; `apps/web/src/app/mcp/route.db.test.ts` checks that both servers list and fill them in alike.
- A Starter calls nothing itself. `prompts/get` returns one user message; the assistant then uses the tools, with the credential's scopes, like for any request.
- The read-only tool `get_starter` hands the same steps to an assistant (ticket #1466). Prompt and tool read one table, `STARTERS` in `server.ts`, so they cannot drift apart; the tool's description lists when each fits. Its answer is Ziffr's own text, which the assistant is meant to follow, so it must stay fixed: one argument, a name from `STARTER_NAMES`, and nothing from a Workspace, a Starter Kit, an Extension or the caller in what comes back. `packages/mcp/test/starters.test.ts` checks every name.
- Arguments come from the client, so treat them like workspace text: each is limited in length (refused with `InvalidParams` when longer), flattened to one line and quoted with `JSON.stringify` inside the text, followed by what to take from it. Quoting makes injected instructions harder to follow, not impossible: the credential's scopes are the limit, so a Starter that changes something always asks the user to confirm first. Keep it that way when you add one, and end its text with the shared safety lines.

## One connection, several Workspaces

A person with several Workspaces connects an assistant once (spec 0089). On the connect page they tick the Workspaces it may use, choose what it may do in each one, and mark one as the **default**. Only the Workspace they were in is ticked at first, with reading only; writing is never pre-ticked. Ziffr makes one Access Key of the kind `assistant` for each ticked Workspace under one connection, so each Workspace has its own scopes, Access Log and end of access, checked on every call against the person's role there.

**What to say.** Name the Workspace in your own words: "how many orders in Sales?", "record 5 orders in Finance". Without a name, a question uses the default.

**The tools.** Only a connection with two or more Workspaces ticked has these; a connection with one Workspace and every Access Key see the tools of the table above, unchanged, with no `workspace` argument.

| What | What it does |
| --- | --- |
| `list_workspaces` | Each Workspace of the connection: id, name, the person's role there, whether it works now, whether the connection may change things there, and which is the default. Nothing else, and nothing of Workspaces that were not ticked. |
| `set_workspace` | Confirms which Workspace a name or id means and answers its id and name. **It stores nothing**: the server keeps no state between calls (many chats share one connection), so it only helps the assistant check a name before it uses the id. |
| the `workspace` argument, on every tool | A **read** may give a Workspace's name (exact, any case) or id, or leave it out for the default. A name two Workspaces share is refused with both ids. A **change** must give the id: names are set by other people and can change. A change that names none is refused with `Nothing was changed` and the list of Workspaces where the connection may change things, even when only one qualifies. A Workspace the connection does not reach, or whose key has ended, is refused with one answer for every cause; it is never ignored and never run in the default. |

Every answer says which Workspace it comes from: structured answers begin with `in_workspace` (id and name), and other answers with a line `In Workspace "<name>" (<id>):`. A connection with one Workspace has neither. A call never reads or changes two Workspaces, and the `ziffr://metrics/{slug}` resources are read in the default Workspace. If the default's key ends, there is no default until the person picks one in **Connected assistants**; reads that name nothing are then refused with the list of Workspaces.

**Who changes what.** Only the person, signed in to Ziffr, widens what a connection may do or adds a Workspace, under **Connected assistants** (Ziffr refuses an assistant's own call to do either). Ending is per Workspace ("Remove from this assistant", or an Owner revoking that key on the Workspace's **Access Keys** page, where they see only their own Workspace's key) or everywhere (**Disconnect everywhere**, revocation at `/oauth/revoke`, the end date, a replayed code or refresh token). A person Blocked as a User does nothing in any Workspace until unblocked, then the connection works again; removed from one Workspace, only that key ends. Each Workspace's Access Log shows only what was done in that Workspace.

**Claude Code.** With an Access Key (`claude mcp add ... --header "Authorization: Bearer zk_..."`, or `@ziffr/mcp` with `ZIFFR_ACCESS_KEY`) the assistant has one Workspace, the key's, and nothing changes. With the remote address and a sign-in (`/mcp` in Claude Code) it is a connection like Claude.ai's and may have several. A program that needs several Workspaces uses one key for each.

**Why text in one Workspace cannot steer another.** Every change names its Workspace by id, and the id comes from `list_workspaces`, never from words in a result; scopes are per Workspace and capped by the person's role there; no tool reaches two Workspaces; every answer names its Workspace; and the assistant cannot widen its own grant. The Workspace of a call travels inside the server process, never in a header a browser or program could send. See the [threat model](../security/threat-model.md).

## The remote server

`/mcp` speaks MCP's Streamable HTTP transport, stateless: each `POST` carries MCP messages and gets JSON back; `GET` and `DELETE` answer 405. Every request needs `Authorization: Bearer <credential>`:

- an assistant's access token from Ziffr's OAuth sign-in (below), or
- an Access Key, for clients that send a fixed header: `claude mcp add --transport http ziffr https://ziffr.example.com/mcp --header "Authorization: Bearer zk_..."`.

Each tool calls the API inside Ziffr, so a connection is limited, logged in the Access Log and checked exactly like an Access Key with the same scopes. A request from a browser page on another site (an `Origin` other than Ziffr's own) gets 403.

It is on where `ZIFFR_SITE_URL` is https and off otherwise; `ZIFFR_REMOTE_MCP=1` or `0` decides (see the [self-hosting guide](self-hosting.md)). While it is off, `/mcp` and the OAuth endpoints answer 404.

## Signing in assistants (OAuth 2.1)

Ziffr is its own authorization server (ADR 0011), following the [MCP authorization spec](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization). An assistant finds everything from the 401 that `/mcp` answers without a token:

| Address | What it is |
| --- | --- |
| `/.well-known/oauth-protected-resource/mcp` (and without `/mcp`) | Protected resource metadata (RFC 9728): the resource `https://<your ziffr>/mcp` and its authorization server |
| `/.well-known/oauth-authorization-server` | Authorization server metadata (RFC 8414) |
| `POST /oauth/register` | Dynamic client registration (RFC 7591), JSON. Public clients only: the answer's `token_endpoint_auth_method` is always `none` |
| `/oauth/authorize` | The consent screen: the person signs in, picks the Workspace, what the assistant may do and until when |
| `POST /oauth/token` | The code with its PKCE verifier (S256 only), or a refresh token, form-encoded |
| `POST /oauth/revoke` | Ends the connection with either token (RFC 7009) |

Assistants that support [MCP Apps](https://modelcontextprotocol.io/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp) also show small read-only views inline: `get_metric` (`ui://ziffr/metric.html`: latest value, change to the period before, Target Range, a sparkline and the last periods), `get_dashboard` (`ui://ziffr/dashboard.html`: introduction and tiles, with an "Open in Ziffr" link) and `period_status` (`ui://ziffr/period-status.html`: how many values are in and what happened, in order). A view draws only the structured answer the tool already gave your key, so it never shows more than the text does; it loads nothing from outside, takes the assistant's light or dark theme and offers no actions. Assistants without MCP Apps get the tool's text as before.

Sharing is the person's alone. `propose_share` prepares a View Link to an email address or a Share to a Member or Group, and nothing is shared or sent until the person confirms it in Ziffr with their own sign-in; no tool confirms, not even one only a preview could call, so a confirmation never goes through the assistant's token. Assistants that support [MCP Apps](https://modelcontextprotocol.io/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp) show a read-only preview in the chat (`ui://ziffr/share-proposal.html`: the dashboard, recipient, end date and message, loading nothing from outside, with a "Confirm in Ziffr" button that opens the confirm page); other assistants get the same words as text with the link.

What holds, so an assistant knows what to expect:

- Scopes are the Access Key scopes: `metrics:read`, `values:submit`, `metrics:write` (create Metrics), `metrics:edit` (change Metrics: Target Range, Target Series, Projections, the Unusual Value check, Sources and Submitters), `dashboards:read`, `decks:read` (Read decks: the decks Ziffr made and their PowerPoint file, never making or changing one), `decks:send` (Send decks: prepare a mail of a deck, and send it only to an address the person approved), `dashboards:write`, `alerts:write` (Manage alerts: the person's own Alerts only, never anyone else's), `shares:propose` (Propose sharing: `propose_share` only prepares sharing a dashboard of the person's, which they confirm in Ziffr themselves), `actions:ask` (Ask questions and tasks: `ask_person` sends one Question or Task about a Metric to a person the user names, who is told at once; off unless ticked, never ticked at first), `workflows:write` (Build workflows: the person's own Workflows and their steps; never who approves). The person picks them on the consent screen, never more than their role allows.
- Redirect addresses are https, or http on `localhost`, `127.0.0.1` or `[::1]`, at most five, matched exactly; on those loopback addresses the port may differ.
- A code works once, for ten minutes; presented again, it ends the connection it made.
- Access tokens work for an hour, and only at `/mcp`, never on `/api/v1` directly. Refresh tokens rotate on every use; one used twice ends the connection. A refusal is `invalid_grant`.
- `resource`, when sent, must be `https://<your ziffr>/mcp`.
- Registrations are limited per network address and for the Installation; ones never used are forgotten after a day. Client ID Metadata Documents are not offered yet, so clients fall back to registration.

A connection holds one Access Key of the kind `assistant` for each Workspace it may use, and each ends on the connection's end date, when the person disconnects it or leaves the Workspace, or when an Owner revokes it, and everything it does is in the Access Log.
