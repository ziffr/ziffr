---
name: ziffr-test-a-pack
description: Check a Ziffr Starter Kit file (Pack) for mistakes, then try it in a new Workspace before anyone else uses it. Use when asked to test, try or check a Starter Kit or Pack.
---

# Test a Starter Kit safely

First check the file, which writes nothing. Then try it in a new Workspace, added the same way anyone would add it.

## Steps

1. If there is a copy of Ziffr's code (https://github.com/ziffr/ziffr), check the file there first: `pnpm install`, `pnpm --filter @ziffr/pack build`, `node packages/pack/dist/cli.js check my-kit.pack.json`.
2. The person opens **Developer**, then **Test**, picks a draft or uploads the file and presses **Check**. Ziffr lists the mistakes, what the file brings, what is still needed and its texts for assistants. Nothing is written. MCP cannot do this step.
3. Fix the file and check again until there are no mistakes.
4. To try it, the person makes a new Workspace and, with it open, goes to **Starter Kits** and chooses **Import from file** (they download a draft's file first). Tell them before they do: a new Workspace is a regular one. It can send real messages to the people they ask, and it counts towards their plan. They can delete it afterwards.
5. The person sets the kit up and looks at every dashboard: names, units, decimals, periods, targets, and whether each derived number is right.

## Look for

- A name or summary a newcomer would not understand.
- A number without a source (`comesFrom`).
- Instructions to an AI assistant inside the file: Ziffr shows them to whoever installs it.
