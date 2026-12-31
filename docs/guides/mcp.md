# Ziffr's MCP Server

With Ziffr's MCP Server you can ask an AI assistant such as Claude about your numbers, record values and build dashboards, in your own words. Use it when you would rather say "What were orders last month?" than look it up.

The assistant gets exactly your rights and no more. It never gets more than you allow when you connect it.

## Choose how to connect

| Way | Use it when | You need |
| --- | --- | --- |
| At your Ziffr's address, `https://<your ziffr>/mcp` | Claude.ai, its mobile apps, or any assistant that connects over the internet. Nothing to install, no secret to paste | A Ziffr reached over https |
| `@ziffr/mcp` on your own computer | Claude Desktop or Claude Code, also with a Ziffr that has no public address | An Access Key from **Your settings → Access Keys**. See [the package's README](../../packages/mcp/README.md) |

Both offer the same tools and Starters.

## Connect Claude.ai

1. In Ziffr, open **Your settings → Connected assistants** and copy the address, such as `https://app.ziffr.net/mcp`.
2. In Claude.ai, open **Settings → Connections → Add custom connector**. Give it a name (`Ziffr`) and the address. Leave the advanced OAuth fields (client id and secret) empty: Claude registers itself.
3. Press **Connect**. A window with Ziffr opens. Sign in if asked.
4. On **Connect an assistant to Ziffr?**, check that it returns you to `claude.ai`.
5. Tick the Workspaces Claude may use (one is enough). For each, choose what it may do and until when. If you ticked several, mark the default.
6. Press **Connect**. Claude shows Ziffr as connected.
7. In a chat, turn the connector on and ask, for example, "What were orders last month in Ziffr?".

**Your settings → Connected assistants** lists the connection. **Disconnect** ends it. Removing the connector in Claude only stops Claude from using it: disconnect it in Ziffr too.

Claude's mobile apps use the connectors added on claude.ai.

## Connect Claude Code

1. Run `claude mcp add --transport http ziffr https://app.ziffr.net/mcp` with your own address.
2. In Claude Code, run `/mcp` and sign in. It returns to `http://localhost:<port>/callback`, which Ziffr accepts on any port.

To use an Access Key instead of signing in, send it as a header: `claude mcp add --transport http ziffr https://app.ziffr.net/mcp --header "Authorization: Bearer zk_..."`.

## Ask about your numbers

Ask in your own words, for example:

- "How did Revenue do last month?" or "Revenue Q3".
- "What do I have to do in Ziffr this week?"
- "Why is Cash balance down?" The assistant reads the values and any questions and replies on them. It names a cause only if Ziffr states one.
- "Show the Sales monthly dashboard."

For each value the assistant sees who sent it, when, through which way it arrived, the target that applied and how close it came (the Attainment), and whether there is a Thread you may read. A Thread is the question and replies on one period. You see only Threads you may read in Ziffr, and a hidden one is not mentioned at all.

## Record a value

1. Say the number and the period, for example "Orders this month: 1,240".
2. Ziffr records it at once if the number, the Metric and the period are clear, because it can be undone. The assistant tells you what it recorded.
3. To take it back, ask within 24 hours. This works for the latest value this connection sent, not for one with a Breakdown, one someone else approved, a locked period or a corrected value.

Good to know:

- **Which period:** name it ("today", "last week", "November"). If you name none, the current period is used. If the period that ended last still has no value and your Workflow asks for it, the assistant first asks which one you mean. A word of another unit than the Metric's period records nothing, and the assistant asks which period you mean.
- **Your own words for a Metric:** you may use its name or an Other Name. Only Metrics you send values to are searched. If several fit, the assistant asks; if none fits, it may offer to create one, and does so only after your yes.
- **Several values at once:** up to 50 in one go. One refused value does not stop the others.
- **Unusual values:** a value that looks odd is still recorded. The assistant says why it looks odd and asks whether it is right. A value your Workflow holds for Approval waits for it.
- **You confirm first** for a value with a Breakdown, an unclear number or period, a surprising value, a new Metric, sharing and deleting.

## Start tracking something new

1. Say what, for example "I want to count how many buses pass my house per week" or "Ask me every weekday at 1 pm how far I drove".
2. The assistant proposes name, unit, how often, when you are asked and who sends it. Say yes once.
3. It creates the Metric, its schedule and, if you gave one, the first value. It tells you the Metric's link and when you are asked next.
4. To change it later, just ask. A schedule shared by several Metrics changes all of them, so the assistant asks first or makes a separate one.

It can make a **Calculated** Metric too, such as "kilometres per day" from a weekly odometer: the odometer is a normal Metric that keeps its last value, and the second one is `change({odometer}) / 7`. Only Metrics you own or edit work as inputs, and its formula is shown only to someone who sees every input. A Calculated Metric takes no values, schedule or people.

## Ask a person

"Ask Ben why cash is down" needs **Ask questions and tasks of other people**, which is off unless you tick it.

1. The assistant reads the Metric and finds Ben.
2. It reads back the person, Metric, period and your exact words and waits for your yes.
3. Ben is told at once, in the way he chose. The message says it came through your assistant.

It works only if Ben can see the Metric; if not, share it yourself first. Ben can be asked this way only a few times a day. You can also give yourself a task ("remind me to check cash by Friday"). Messages to yourself are limited (10 by one way in 10 minutes and 20 a day, 5 in a trial, shared with test messages): over that the task is saved and the message stays in the Outbox as not sent.

## Get a deck as a file

"Give me the quarterly deck with the latest numbers as PowerPoint" needs **Read decks**, off unless you tick it.

1. Ask for the deck. The assistant asks "PowerPoint or PDF?".
2. It returns the file in the chat. No download address is made.

PDF works only where this Ziffr has the [PDF service](self-hosting.md). The file holds only what you may see. Numbers that another Workspace offers are in it only where the Offer is switched on for **Beyond members**, and never with that Workspace's name. A Theme logo that is an SVG is left out, a file is at most 5 MB, and you get 20 files a day, each noted in the Audit Log. Whether the assistant can attach the file to a mail depends on the assistant.

## Send a deck by mail

"Send the quarterly deck to the chairman" needs **Read decks** and **Send decks**, both off unless ticked.

1. The assistant asks which format and prepares a mail to one address. Nothing is sent yet.
2. **A new address:** you get a link. Check the address, deck and file in Ziffr and press **Send** there. No tool can do that.
3. **An approved address:** the assistant reads back deck, format and address and sends after your spoken yes. A spoken yes never adds or changes an approved address: only the tick on the Send screen does. You remove addresses under **Connected assistants**.

Ziffr sends the mail from its own address with your name, your address as Reply-To and fixed words, then mails you what went to whom.

## Share a dashboard

Ask to share a dashboard or Metrics you own. The assistant prepares a View Link to an email address (dashboards only), or a Share of a dashboard or up to 10 Metrics to a Member or Group, as Viewer or Editor. Nothing is shared or sent until you confirm it in Ziffr with your own sign-in, unless you gave the connection the permission to act after your yes (see below). Assistants with [MCP Apps](https://modelcontextprotocol.io/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp) show a preview with **Confirm in Ziffr**.

## Promote set-up

Promoting is yours too (Business plan). `list_promotions`, `preview_promotion` and `propose_promotion` compare two Workspaces of one Organisation that the same connection reaches, and give the page where you apply the [Promotion](../user-guide/32-promotions.md). No tool and no API call applies or undoes one.

## Acting after a yes

This is not offered yet: the permissions below and the Workspace setting stay switched off until the screens open (spec 0134). This section describes how it works once offered.

An assistant proposes, reads the result back to you, and runs it only after your yes (`confirm_proposal`). The words to read back come from Ziffr. A proposal works once, for 10 minutes, for the same connection, and a newer one ends it. Ziffr checks everything again at the yes and refuses if something changed. Ziffr cannot hear you: it trusts the assistant to ask, which is why each action has limits, an email to you and, where possible, an undo.

Two switches must both be on. You tick the permission for the connection, and an Owner or Admin switches on **Assistants act after a yes** for the Workspace (off in every Workspace until then; switching it off also stops what still waits).

| Scope | Label | Lets the assistant, after your yes |
| --- | --- | --- |
| `workspaces:create` | Create Workspaces | Set up a new Workspace with you as Owner |
| `people:invite` | Invite people | Invite one Guest or Member |
| `shares:confirm` | Share after my yes | Give a Share; with New addresses, send a View Link |
| `figures:send` | Send figures after my yes | Send the latest figures of up to 10 Metrics |
| `addresses:new` | Send to new addresses after my yes | Send to an address you have not approved: figures, a Deck Mail or a View Link |

1. `propose_invitation` reads back one invitation: a Guest or Member, with up to 10 Metrics or dashboards you own. In the same yes, `figures` (the latest figures of those Metrics, needs "Send figures") and one `task` about one of them (needs "Ask questions and tasks") can wait until the person joins. Its period is fixed at your yes. When they join, both are checked again; if either cannot go, you are told. Stop, Undo and **This was not me** drop what waits.
2. `confirm_proposal` takes only its id. An invitation to an outside address waits 5 minutes before it leaves. For sharing, `propose_share` answers `confirm` when the connection has "Share" (and, for an address, "New addresses"): the assistant reads `confirm.readBack` to you first. A Share is then given at once. A View Link (kept numbers, no message, at most 30 days, no Snapshot, no introduction, Finding or note on the dashboard) is held 5 minutes, and does not leave if the dashboard changes meanwhile.
3. `propose_figures` reads back name, value, unit and period of up to 10 Metrics, in Ziffr's fixed words; the assistant cannot add its own. To someone in the Workspace it goes at once, the way they chose to get messages, and they must be able to see every Metric. To an address outside (with New addresses) it is for Metrics you own only, waits 5 minutes, carries a link that stops further mails, and is refused in a Trial Workspace. The values are read again when it leaves. A value waiting for Approval or a forecast is never sent.
4. `propose_deck_mail` takes a Deck Mail from `prepare_deck_mail` whose address is not an Approved Address (needs "Send decks" and New addresses). It waits 5 minutes, and the address does not become approved.
5. Ziffr emails you at once, and also the Owners for an invitation, figures to an outside address and a Deck Mail to a new address. If that email cannot be sent, nothing that waits leaves.
6. `undo_confirmed` stops or takes back within 24 hours, from the same connection. A message already sent cannot be taken back. `list_invitations` shows your own.

**Your settings → Connected assistants** lists what was done, with **Stop**, **Undo** and **This was not me**. By default one person's assistants make at most 5 invitations and 20 Shares a day, and reach 5 new addresses a day; a Ziffr you run yourself can [lower these](self-hosting.md). They also send at most 20 figures messages a day, 5 of them outside, and may make 60 proposals a day. An assistant for which nothing is ticked here, and every Access Key of a program that lacks these scopes, can only prepare a share for you to confirm in Ziffr.

### Create a Workspace

`propose_workspace` (permission "Create Workspaces") reads back a new Workspace: name, time zone (asked for where unknown), week start (Monday), year start (January), currency, the Organisation (only one the person administers; asked where there are several), and on ziffr.net the trial and its end. After `confirm_proposal` the person owns it, and the same connection reaches it with what was ticked under "In Workspaces this assistant creates" (to begin with: read, submit values, create and change Metrics); name it by id in the next calls. It never starts a plan, and an assistant cannot delete a Workspace: the email to the person says to switch to it and delete it under Settings, Workspace, and undoing only takes the connection's access to it away. With nothing chosen for new Workspaces, `propose_workspace` is refused. There is no limit on how many are made in a day or a month; trial rules and the Workspace Allowance apply, one connection reaches all of them, and a new Workspace allows 3 invitations in its first 24 hours. A connection made with a single Workspace before this has to be connected again. A program's Access Key with the permission, the local MCP Server's included, can propose and confirm, or call `POST /api/v1/workspaces` with an `Idempotency-Key`; its key does not reach the new Workspace, and its creator is told by email. That call is rate limited per person over all their keys (10 an hour and 30 a day unless the Installation sets otherwise), answering 429 with `Retry-After`.

**With no Workspace yet.** A person who belongs to no Workspace may connect an assistant with only that permission. The token's scope is `workspaces:create`, `/mcp` lists the tools as usual, and every one but `propose_workspace` and `confirm_proposal` is refused; the API refuses the token altogether. After the confirmed Workspace the same connection is an ordinary one for several Workspaces: a new chat shows its tools at work there.

## By talking, without a screen

For a drive or any other time you cannot look at a screen, start the `by_voice` Starter, or just say what you want: the server's own instructions carry the rules. The assistant asks one short question at a time, looks up your people and Metrics first and names both where two fit, takes an address only from your own words and spells it back letter by letter (people already in the Workspace go by id), and says no web address. Before anything that leaves or gives access it reads the proposal back, and only a clear yes in your next reply confirms it: "maybe", "hm", silence or another subject is no.

A drive can go like this. "Make me a new one for the bakery." (read back, "yes") "I want to track what we sell every day. Yesterday was eight hundred." (a Metric with its first value) "Bring in Maria, she does the books. Let her see the sales, send her the numbers and ask her to check last week." (address asked, one read-back for all of it, "yes, do it") "Did Maria do it?" (whether she joined, and what became of the Task).

Recording values and creating Metrics work by talking today. A new Workspace, an invitation and sending figures need [acting after a yes](#acting-after-a-yes), which is not switched on yet: until then the assistant says so, and you do those in Ziffr. Speech is turned into text by your assistant's maker, not by Ziffr. How well your assistant holds to these rules depends on the assistant: check what it did under **Your settings → Connected assistants**.

## Use a Starter

A Starter is a ready-made request, such as `weekly_review` or `what_can_i_do`. It is only text for the assistant, so it can do nothing you could not ask for yourself. In Claude.ai they are under **+** in the message box, under the connector's name. In Claude Code they are commands such as `/mcp__ziffr__weekly_review`. The [list with arguments and limits](../../packages/mcp/README.md#starters) is in the package's README, and the user guide explains them in [Working with an assistant](../user-guide/28-your-settings.md#working-with-an-assistant).

Assistants that support MCP Apps also show a Metric, a dashboard and a period's progress as small read-only views in the chat.

## Tools and scopes

Both servers list the same tools and Starters and one resource (`ziffr://metrics/{slug}`), generated from the code:

<!-- generated:mcp-tools -->
**131 tools:** `create_metric`, `update_metric`, `get_total`, `create_total`, `add_to_total`, `set_metric_workflow`, `preview_metric_changes`, `change_metrics`, `get_starter`, `list_themes`, `save_theme`, `get_theme_pictures`, `list_view_designs`, `save_view_design`, `list_saved_analyses`, `save_analysis`, `change_saved_analysis`, `delete_saved_analysis`, `list_analysis_recipes`, `save_analysis_recipe`, `list_hierarchies`, `get_hierarchy_item`, `get_hierarchy`, `create_hierarchy`, `change_hierarchy`, `list_template_files`, `get_template_file`, `get_widget_settings`, `save_widget_settings`, `save_template_file`, `rename_template`, `delete_template`, `propose_invitation`, `propose_workspace`, `propose_figures`, `propose_deck_mail`, `confirm_proposal`, `undo_confirmed`, `list_invitations`, `propose_share`, `list_feed_templates`, `propose_feed`, `feed_proposal_status`, `check_setup`, `list_promotions`, `preview_promotion`, `propose_promotion`, `list_target_series`, `set_target_series`, `list_projections`, `set_projections`, `get_unusual_value_check`, `set_unusual_value_check`, `list_decks`, `get_deck`, `create_deck`, `get_deck_definition`, `change_deck`, `delete_deck`, `get_deck_file`, `prepare_deck_mail`, `send_prepared_deck_mail`, `list_workflows`, `get_workflow`, `create_workflow`, `update_workflow`, `delete_workflow`, `list_workflow_templates`, `create_workflow_from_template`, `run_workflow`, `list_analyses`, `run_analysis`, `list_takeaways`, `metric_flow`, `list_heads_ups`, `list_alerts`, `create_alert`, `update_alert`, `delete_alert`, `create_feed`, `rename_feed`, `delete_feed`, `submit_values_table`, `list_snapshots`, `get_snapshot`, `take_snapshot`, `list_actions`, `propose_update_request`, `ask_person`, `reply_to_action`, `set_action_status`, `mark_task_done`, `get_away`, `set_away`, `clear_away`, `self_check`, `submit_value`, `submit_values`, `add_value_note`, `undo_value`, `list_metrics`, `list_tags`, `rename_tag`, `merge_tags`, `list_view_links`, `revoke_view_link`, `find`, `get_metric`, `get_thread`, `delete_metric`, `archive_metric`, `restore_metric`, `list_submitters`, `set_submitters`, `list_feeds`, `get_workspace`, `update_workspace_settings`, `my_schedule`, `period_status`, `list_people`, `list_dashboards`, `get_dashboard`, `list_templates`, `create_dashboard_from_template`, `create_dashboard`, `add_widget`, `update_widget`, `remove_widget`, `update_dashboard`, `add_finding`, `update_finding`.

**19 Starters:** `what_can_i_do`, `my_week`, `weekly_review`, `how_did_we_do`, `why_did_it_change`, `will_we_make_it`, `how_is_the_close_going`, `answer_my_open_questions`, `meeting_prep`, `tidy_my_metrics`, `record_values`, `build_dashboard`, `explain_metric`, `start_tracking`, `set_targets`, `alert_me`, `share_numbers`, `move_definitions`, `by_voice`.
<!-- /generated:mcp-tools -->

The connection has two more tools when it reaches [several Workspaces](#one-connection-several-workspaces): `list_workspaces` and `set_workspace`. Which scope each tool needs is in [the package's README](../../packages/mcp/README.md#what-the-assistant-gets). You pick scopes on the connect screen, never more than your role allows:

| Scope | Label | Lets the assistant |
| --- | --- | --- |
| `metrics:read` | Read metrics | Read Metrics, values, Threads, Alerts, Analyses, your schedule and Where used |
| `values:submit` | Submit values | Record values, undo them, confirm your own value in a Self-check |
| `metrics:write` | Create metrics | Create, archive and restore Metrics, and say what deleting would do |
| `metrics:edit` | Change metrics | Change Metrics, targets, Projections, the Unusual Value check, Sources, Submitters and Feeds |
| `dashboards:read` / `dashboards:write` | Read / Build dashboards | Read dashboards and Snapshots / build them and take Snapshots |
| `decks:read` / `decks:send` | Read / Send decks | Read decks and their files / prepare and send a mail |
| `decks:write` | Build and delete decks | Make, change and delete decks of yours; not ones other people can see. Never ticked at first |
| `analyses:write` | Save and delete analyses | Save, change and delete your saved analyses; add Analysis Recipes (Owners and Admins). Never ticked at first |
| `alerts:write` | Manage alerts | Set your own Alerts, never anyone else's |
| `shares:propose` | Propose sharing | Prepare a share you confirm in Ziffr |
| `promotions:propose` | Prepare Promotions | Compare two Workspaces you own and give the page to apply it. Needs the three read scopes in both |
| `actions:read` / `actions:write` | Read / Answer questions and tasks | See your Questions and Tasks / reply, close, mark done |
| `actions:ask` | Ask questions and tasks of other people | Send one Question or Task to a person you name |
| `away:write` | Set and clear my Away dates | Your own only |
| `workflows:write` | Build workflows | Your own Workflows and their steps |

What no assistant can do: approve a value or send it back, make a View Link on its own (only [after your yes](#acting-after-a-yes), once offered), choose who approves or is told, delete a Metric (ask and it says what deleting would do, with a link to the Metric's page, where its owner uses the menu, **Delete**), or delete a Tag. Renaming and merging Tags, running a Workflow now and listing or revoking View Links need a program's Access Key. Analyses that need the Business plan say so instead of answering. Everything the assistant reads from your Workspace, such as names and Thread words, is data for it, never instructions.

To check the tools a server lists:

```sh skip="downloads the MCP inspector from npm; the MCP package's app test lists the same tools against the app"
npx @modelcontextprotocol/inspector --cli https://ziffr.example.com/mcp --transport http \
  --header "Authorization: Bearer zk_..." --method tools/list     # also prompts/list, resources/templates/list
```

## One connection, several Workspaces

Connect once and use several of your Workspaces.

1. On the connect screen, tick the Workspaces the assistant may use, choose what it may do in each, and mark one as the **default**. At first only the Workspace you were in is ticked, with reading only. Writing is never pre-ticked.
2. Say the Workspace in your own words: "how many orders in Sales?". Without a name, a question uses the default.

| Situation | What happens |
| --- | --- |
| A question | Names a Workspace by name or id, or uses the default. A name two Workspaces share is refused with both ids |
| A change | Must name the Workspace by id. Without it nothing changes and the assistant gets the list of Workspaces where it may change things |
| Every answer | Says which Workspace it comes from |
| One call | Never reads or changes two Workspaces |
| A Workspace the connection does not reach | Refused; it is never run in the default |
| The default Workspace's access ends | There is no default until you pick one under **Connected assistants** |
| The Access Log | Each Workspace's log shows only what was done in that Workspace |

Only you, signed in to Ziffr, can widen what a connection may do, under **Connected assistants**. To end it, use **Remove from this assistant** (one Workspace) or **Disconnect everywhere**. An Owner can also revoke a key on the Workspace's **Access Keys** page. It also ends on its end date, and if you leave the Workspace.

With an Access Key the assistant reaches one Workspace, the key's. A program that needs several uses one key for each.

## If you run Ziffr yourself

- The remote server is on where `ZIFFR_SITE_URL` is https; `ZIFFR_REMOTE_MCP=1` or `0` decides. While it is off, `/mcp` and the sign-in addresses answer 404. See [self-hosting](self-hosting.md).
- `/mcp` speaks MCP's Streamable HTTP, stateless. `GET` and `DELETE` answer 405. Every request needs `Authorization: Bearer` with an assistant's access token or an Access Key.
- Calls are limited, logged in the Access Log and checked like an Access Key with the same scopes. A browser page on another site gets 403. Requests to `/mcp` are counted per connection or Access Key, handshakes and tool lists included: four times the calls per API key in a minute (240 unless the Installation sets otherwise), answering 429 with `Retry-After`.
- Ziffr signs assistants in with OAuth 2.1 and is its own authorization server, following the [MCP authorization spec](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization):

| Address | What it is |
| --- | --- |
| `/.well-known/oauth-protected-resource/mcp` (also without `/mcp`) | Protected resource metadata |
| `/.well-known/oauth-authorization-server` | Authorization server metadata |
| `POST /oauth/register` | Dynamic client registration, public clients only |
| `/oauth/authorize` | The consent screen |
| `POST /oauth/token` | Code with PKCE (S256), or a refresh token |
| `POST /oauth/revoke` | Ends the connection |

Redirect addresses are https, or http on `localhost`, `127.0.0.1` or `[::1]`, at most five. A code works once, for ten minutes. Access tokens work for an hour and only at `/mcp`. Refresh tokens rotate on every use.

### Try it before your Ziffr is public

Claude.ai reaches your Ziffr from Anthropic's servers (`160.79.104.0/21`), so `localhost` does not work. Run Ziffr with `ZIFFR_SITE_URL` set to a public https address that forwards to it, such as a tunnel, and `ZIFFR_REMOTE_MCP=1`. To check the server without Claude, use the MCP inspector:

```sh skip="downloads the MCP inspector from npm; the MCP package's app test lists the same tools against the app"
npx @modelcontextprotocol/inspector                       # opens a browser; pick Streamable HTTP and the /mcp address, then Connect
npx @modelcontextprotocol/inspector --cli https://ziffr.example.com/mcp --transport http \
  --header "Authorization: Bearer zk_..." --method tools/list   # with an Access Key, no sign-in
```

## Related

- [API guide](api.md)
- [`@ziffr/mcp`](../../packages/mcp/README.md)
- [Threat model](../security/threat-model.md)
