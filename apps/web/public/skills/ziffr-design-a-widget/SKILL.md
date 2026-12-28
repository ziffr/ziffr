---
name: ziffr-design-a-widget
description: Write or change a Ziffr View Design file (ziffr.view/1), a widget that draws one or several Metrics. Use when asked to design, restyle or fix a Ziffr widget or chart.
---

# Design a Ziffr widget

A View Design is a JSON file that says what a widget draws. It holds no code and no numbers.

## Read first

- The guide: https://docs.ziffr.net/packs-and-themes/view-designs/
- The JSON Schema: https://docs.ziffr.net/schemas/ziffr.view-1.json

## Steps

1. Ask what the widget should show, for how many Metrics and over how many periods.
2. Best start: ask the person to open **Developer**, then **Design**, pick a built-in View closest to it and download the file. Or write one from the schema.
3. The file starts with `"$schema": "https://docs.ziffr.net/schemas/ziffr.view-1.json"` and `"format": "ziffr.view/1"`, and has `name`, `kind` (`metric` or `analysis`), `slots`, `size` (`w` 1 to 12, `h` 2 to 24) and `parts`. Use only the parts, marks, option keys and tones the schema lists.
4. Tell the person to upload it under **Developer**, **Design**, and look at it with sample data, then with their own numbers. Fix what Ziffr names.
5. To keep it: an Owner or Admin adds it to the Workspace from the same screen.

If the Ziffr MCP server is connected, `list_metrics` and `get_metric` show which Metrics and periods exist. MCP cannot upload a design.
