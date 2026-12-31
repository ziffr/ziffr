# @ziffr/stack-helper

The **Stack Helper** moves automations from one n8n to another, sets up Feeds and manages n8n credentials. You build and try an automation on your own development stack, then your assistant (or you, with a command) puts it on the live one. Secrets stay out of the chat. MIT licensed.

It is a small local [MCP](https://modelcontextprotocol.io) server, and every action is also a command. It talks to [n8n's public API](https://docs.n8n.io/api/), and is tested against the n8n version that Ziffr's Automation bundles.

For your Ziffr numbers themselves, use [@ziffr/mcp](../mcp/README.md).

## Get it

The package is not on npm yet. Until it is, build it from a checkout of Ziffr:

```sh skip="needs a checkout and builds the package; CI builds and runs it"
pnpm install
pnpm --filter @ziffr/stack-helper build
node packages/stack-helper/dist/stack-helper/src/cli.js --help
```

Below, `ziffr-stack-helper` stands for `node /path/to/ziffr/packages/stack-helper/dist/stack-helper/src/cli.js`. In a [developer stack](../../docker/README.md#a-developer-stack) there is nothing to build: the script wrote the command as `~/ziffr-dev/stack-helper`, so in that folder type `./stack-helper` wherever this page says `ziffr-stack-helper`.

## An n8n API key is full control

In the n8n of each stack, open **Settings → n8n API** and create an API key. Know what you are handing over:

- Whoever holds the key can read, change and delete every automation, and use every stored credential. An assistant with full access to n8n could write an automation that sends a stored credential somewhere else.
- The Stack Helper asks before the risky steps it takes itself. It cannot guard against what is done with the key around it.
- Give the key an end date, and revoke it in n8n when you are done. If your n8n offers scopes, give only those for workflows and credentials.

## Settings

The helper gets addresses and keys only from its own settings, never from a tool call. It calls `https` addresses, or `http` on this machine, and follows no redirect.

Either a file `settings.json` in `~/.ziffr-stack-helper/`, readable by you alone (`chmod 600`):

```json
{
  "folder": "/path/to/your/work",
  "targets": {
    "dev": { "n8nUrl": "http://localhost:5678", "n8nApiKey": "...", "ziffrUrl": "http://localhost:3000", "workspaceId": "..." },
    "live": { "n8nUrl": "https://automation.example.com", "n8nApiKey": "...", "ziffrUrl": "https://ziffr.example.com", "workspaceId": "..." }
  }
}
```

or environment variables, which win: `ZIFFR_STACK_<NAME>_N8N_URL`, `ZIFFR_STACK_<NAME>_N8N_API_KEY` `ZIFFR_STACK_<NAME>_ZIFFR_URL` and `ZIFFR_STACK_<NAME>_WORKSPACE_ID` (the Workspace, also shown on Ziffr's Start-up page). A target whose webhooks are reached at another address than n8n itself (a tunnel or your own proxy) also takes `webhookUrl` (`ZIFFR_STACK_<NAME>_WEBHOOK_URL`); `webhooks <target> <automation>` (MCP: `webhook_addresses`) then shows the full address to enter in the source system. An overwrite keeps the target's webhook address, switch and secrets. `ZIFFR_STACK_HELPER_HOME` moves the helper's home folder and `ZIFFR_STACK_HELPER_FOLDER` sets the work folder (otherwise the folder it is started in). Automation files and link files are written only inside the work folder.

## Connect your assistant

Any assistant that runs a local MCP server over stdio can use it. The command is `ziffr-stack-helper mcp`. Put the keys in the settings file rather than in the assistant's set-up, and never paste them into a chat.

## Set up a Feed

A **Feed** sends figures from another system into Ziffr. Your assistant proposes it, you confirm it on screen in Ziffr, and the helper does the rest, so the Feed's key never passes through the chat. The target needs its `ziffrUrl` and its `workspaceId`, and the assistant needs a Ziffr connection ([@ziffr/mcp](../mcp/README.md)) with **Propose Feeds**.

**The Workspace id.** The helper installs a Feed Key only when it belongs to the Workspace in `workspaceId`, so a proposal made in another Workspace never reaches your n8n. It is the `id` that Ziffr's API answers for [`GET /api/v1/workspace`](../../docs/reference/api.md) with an Access Key of that Workspace (scope `metrics:read`):

```sh skip="needs a running Ziffr and an Access Key"
curl -H "Authorization: Bearer $ZIFFR_ACCESS_KEY" https://ziffr.example.com/api/v1/workspace
```

You can also ask your connected assistant for your Workspace's id; check that the name beside it is the Workspace you mean.

With an assistant:

1. It asks the helper to prepare (`prepare_feed`) and gets the `code_challenge` and `return_port` to propose with.
2. It proposes the Feed in Ziffr (`propose_feed`).
3. It asks the helper to claim it (`claim_feed`). Ziffr's confirm page opens in your browser. Check it, confirm, and follow the link back to the helper.

Or yourself, at a terminal:

```sh skip="needs a running Ziffr and n8n; test/feed.test.ts runs these steps"
ziffr-stack-helper feed connect live
```

It prints the two values to propose the Feed with, asks for the proposal's number, opens the confirm page and takes the code from the browser, or typed.

The helper names the Workspace the key belongs to. If it is not the one in `workspaceId`, or Ziffr names another host than your `ziffrUrl`, nothing is made in n8n and you are told to revoke the key. Otherwise the helper stores the key in an n8n credential that n8n sends only to the host of your `ziffrUrl`, imports the automation template switched off, and lists what is left: other sign-ins, values to fill in, and switching it on. An automation that is already there for this Feed is not changed; you are told which nodes need the new credential. It also suggests to Ziffr where the new automation is called, for **Run now** (`POST /api/v1/feed/run-address`, with the Feed Key). Ziffr does not call that address until an Owner or Admin accepts it on the Feed.

The code comes back to `http://127.0.0.1:<port>/ziffr-feed` on the machine the helper runs on. If your browser is on another machine, type the code instead (ask your assistant to claim with `typeCode`, or use the command). The helper keeps its side of the exchange in memory only, for 30 minutes: after a restart, prepare and propose again. If something fails after the key was made, the helper says so: revoke the key in Ziffr (Connections, Coming in, Feeds), then choose **New code** on the proposal's page.

## Put an automation into a Starter Kit

```sh skip="needs an export of a real automation; src/kit.test.ts runs these actions"
ziffr-stack-helper export dev "Monthly figures"
ziffr-stack-helper kit automations/monthly-figures.json kits/monthly
```

Two things to know about names and folders:

- An automation is named by its name or by its id (`list dev` shows both). A developer stack already holds the ready-made automations, so if yours has the same name as one of them, give the id, or rename yours in Automation.
- File and folder paths are read inside the work folder, not where you stand. In a developer stack the work folder is `~/ziffr-dev/automations`, so the export above is `~/ziffr-dev/automations/automations/monthly-figures.json`.

A Kit Folder is an ordinary folder in the work folder, such as `kits/monthly`: there is nothing to create first. [Kit Folders](../../docs/guides/packs.md#kit-folders) says what else belongs in it.

`kit` writes `kits/monthly/flows/monthly-figures.json` in the work folder, a copy for other people: no credential and no credential name, no webhook id, no text in the Settings node (numbers, switches and references to other values stay), no id, sheet, channel or list you picked, no cached column names, and no web path of your own. Each place to fill in reads `<fill in ...>`, and the answer names them, the logins the nodes need, and the [flow report](../../docs/guides/packs.md#the-flow-report): where the flow reads from and sends to, and what a person has to look at. A Settings node in a shape the helper does not know is refused. It does not publish anything. Read the file: names, notes, other expressions and other text you typed into nodes stay. Then see [From your developer stack to a Starter Kit](../../docs/guides/packs.md#from-your-developer-stack-to-a-starter-kit).

## Move an automation

```sh skip="needs two running n8n stacks; test/n8n.test.ts runs these actions against one"
ziffr-stack-helper list dev
ziffr-stack-helper export dev "Monthly figures"          # writes automations/monthly-figures.json
ziffr-stack-helper apply live automations/monthly-figures.json
```

`import live template.json` does the same with an [Automation Template](../../docs/automations/README.md).

**The export** holds no credential ids and no typed secrets: what looks like one is replaced by `<removed: secret>`. That is recognised by the field's name and the value's shape, so read the file before you share it. It names the development settings (Settings values, schedule) that the target keeps.

**The first time**, the automation is created switched off. Give it its credentials, set its Settings node, check it, and switch it on in n8n.

**Later**, the same file overwrites that automation. It keeps what is yours on the target:

- the Settings node as it is (only new settings are added, and you are told),
- the credential of each node,
- the schedule,
- whether it is on or off.

If a new node needs a credential, the automation is switched off and the node is named. The helper asks first:

- when the automation on the target was changed by hand since the helper wrote it (it shows the difference), and
- separately, when the target keeps a credential or a Settings value and the new version works differently: any node removed or changed, any node added, a different wiring, name or workflow setting. The kept sign-in could end up somewhere else, and the helper does not try to guess from the parameters whether it would.

Only moving nodes, notes, and adding a node that is connected to nothing and is of a type that runs no code and addresses nobody (No Operation, Manual Trigger, Schedule Trigger, Limit, without expressions) go through without that yes. Expect to be asked after most real changes: read the node names and the old and new values. A question always shows the host an address goes to; user names, passwords, query values and keys are hidden, and it says so.

The error workflow and the settings for who may call an automation are always the target's own.

With a terminal the helper asks there. An assistant that can show a question of its own asks you itself. One that cannot changes nothing and gives you the command to run in a terminal.

Without a terminal, a command answers with the question and a code, and `--yes <code>` goes ahead. That is for a person, such as in your own script. An assistant that can run commands on your machine could use it too, and nothing in the helper can stop that: do not let an assistant run these commands unattended.

**Put it back.** The version on the target is saved before every overwrite, in the helper's home folder (`backups/`, which may hold secrets typed into nodes, so only you can read it).

```sh skip="needs a running n8n"
ziffr-stack-helper versions live "Monthly figures"
ziffr-stack-helper put-back live "Monthly figures"        # the newest; --version names another
```

Putting back always asks first, and lists what changes, including whether the automation will be switched on.

**Already there under your own hand?** Say which one it is, so it is changed and not copied: `link <target> <key> <automation>`, with the key from the export file (`template:<file name>` for a template). When a name is already taken, the helper asks you to say, it does not guess.

## Credentials

A secret is never an argument and never appears in an answer. At a terminal, `credential create live "Ziffr Feed Key"` asks for each field without showing it. For an assistant, write a file yourself, in `~/.ziffr-stack-helper/secrets/`, readable by you alone:

```json
{ "type": "httpHeaderAuth", "data": { "name": "Authorization", "value": "Bearer ..." }, "allowedHosts": ["ziffr.example.com"] }
```

`allowedHosts` limits where n8n sends it. `credential fields <target> <type>` lists what a type wants. Then tell your assistant the file's name, or use `--secrets-file`. Delete the file afterwards.

`credential use`, to give a node a credential, and `credential delete` ask first. A credential that needs an OAuth sign-in is finished in n8n: that click is yours.

## Move definitions from your development Ziffr to the live one

Give each target a `ziffrApiKey` (or `ZIFFR_STACK_<NAME>_ZIFFR_API_KEY`), a program's Access Key of that Workspace: it reads on the development side, and on the live side also creates and changes Metrics, Workflows, dashboards and Templates (Themes and View Designs need an Owner's or Admin's key with `workspace:write`).

```sh skip="needs two real Ziffr Workspaces; src/definitions.test.ts covers the actions"
ziffr-stack-helper compare dev live
ziffr-stack-helper apply-definitions dev live --new costs
```

`compare` writes nothing. `apply-definitions` shows old and new of every change and asks first; an assistant cannot answer that question for you. `--new <slug>` says an unclear Metric is a new one. The MCP tools are `compare_definitions` and `apply_definitions`. What is and is not moved: [Moving definitions](../../docs/guides/moving-definitions.md).

## The link file

`links/<target>.json` in the work folder says which Metric on your development stack is which on the target (`link-metric`), which automation belongs to which, and each Feed's Metrics, figures, schedule and template. It holds no key, value or sign-in, so you can keep it in your repository. `links <target>` shows it.

## Test

`pnpm --filter @ziffr/stack-helper test` runs the rules and claims a Feed from a stand-in Ziffr. To run the tests against a real n8n too, start a throw-away one and give its address and an API key in `STACK_HELPER_TEST_N8N_URL` and `STACK_HELPER_TEST_N8N_KEY`: the tests create and delete things there.
