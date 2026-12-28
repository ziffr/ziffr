---
name: ziffr-build-a-pack
description: Write a Ziffr Starter Kit file (a Pack, JSON) with Metrics and dashboards that others can install. Use when asked to build, extend or fix a Starter Kit or Pack for Ziffr.
---

# Build a Ziffr Starter Kit

A Starter Kit (in files and code: a Pack) is one JSON file that describes Metrics, dashboards, View Designs, Workflows and decks. It holds descriptions and layouts, never a value or a person. You write the file; the person tests and installs it in Ziffr.

## Read first

- The format: https://docs.ziffr.net/packs-and-themes/packs/
- Do not guess a field. Unknown fields and missing required fields are refused.

## Steps

1. Ask what the numbers are for, who types or sends each one, and how often.
2. If the Ziffr MCP server is connected, you may look at what exists with `list_workspaces`, `list_metrics`, `get_metric`, `list_dashboards` and `get_dashboard`, to reuse the names and units the person already uses. Copy no values and no people into the file. MCP cannot make, upload or install a Starter Kit.
3. Write `my-kit.pack.json`. Start from the example under "The file" in the format guide. Required: `format` (the lowest `ziffr.pack/N` that holds what you write), `id` (`handle/slug`), `name`, `version`, `summary`, `author`, `license`, `contents` (at least one item). Every item has a `key` that is unique in the whole file.
4. Say where each number comes from (`comesFrom`) and add a short `guide`.
5. If there is a copy of Ziffr's code (https://github.com/ziffr/ziffr), check the file:

   ```sh
   pnpm install
   pnpm --filter @ziffr/pack build
   node packages/pack/dist/cli.js check my-kit.pack.json
   ```

   Without the code, the check happens in Ziffr when the file is tested.
6. Tell the person to open **Developer**, then **Test**, upload the file and press **Install and check**. Fix every mistake Ziffr names, with its line.

## Rules

- Never invent a number, and put no real names, email addresses, phone numbers or secrets in the file.
- Raise `version` for every new version of the same kit; keep `id` and the item keys.
