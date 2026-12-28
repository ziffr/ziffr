# Definitions over the API and MCP

What an assistant can read and write of the definitions that move in a Promotion (spec 0136, "What moves and what stays"), for developing in one Ziffr and writing into another (spec 0142, section 3). Parts are matched by slug or name and changed in place, never copied. A key can do at most what its creator can do on screen.

| Definition | Read | Write | Still missing |
| --- | --- | --- | --- |
| Metric Descriptions, Tags | `get_metric`, `GET /metrics/{slug}`, `GET /tags` | `create_metric`, `update_metric` (name, description, unit and its side, decimals, aggregation, Target Range, Allowed range and the other settings it lists), `change_metrics` | Fields `update_metric` does not list |
| Rating Scales | With the Metric | When the Metric is created; fixed afterwards, as on screen | Nothing |
| Formulas | With the Metric | `create_metric`, `update_metric` | Nothing |
| Totals | Partly, with the Metric | No | Reading the parts and writing them |
| Hierarchies | `list_hierarchies`, `get_hierarchy_item` | No | Writing |
| Workflows: steps, days, reminders, Checklist Items, Asking Schedule | `get_workflow` | `create_workflow`, `update_workflow`; who is named in a step stays in the app | Not checked field by field against the Workflow editor |
| Dashboards | `get_dashboard`, with Theme, Font Set and automatic Snapshots | `create_dashboard`, `update_dashboard` (name, introduction, Theme, Font Set, automatic Snapshots) | Nothing for these fields |
| Widgets and Dashboard Designs | `get_dashboard`, `get_widget_settings`; `GET /dashboards/{id}/widget-settings` | `add_widget`, `update_widget` (settings it lists, position and size), `remove_widget`, `save_widget_settings` (also Note, story and View Design widgets; settings without Metric ids) | Slide and analysis widgets; settings that hold Metric ids (panels, sections, tag source) |
| Decks made by Ziffr | `list_decks`, `get_deck` | No | Writing |
| Dashboard, Deck, Widget and Workflow Templates | `list_template_files`, `get_template_file`; `GET /templates/files`, `GET /workflow-templates/files` | `save_template_file`, `POST /templates/files`, `POST /workflow-templates/files` | Renaming and deleting. A Theme, font choices and what a template file cannot hold are listed in `leftOut` |
| Themes | `list_themes`, `GET /themes` | `save_theme`, `POST /themes` (Owners and Admins, `workspace:write`) | Logo and background picture: a Theme file holds none, so what the target stores stays. An assistant cannot set or change the footer |
| View Designs | `list_view_designs`, `GET /view-designs` | `save_view_design`, `POST /view-designs` (Owners and Admins, `workspace:write`) | An assistant only adds; changing one is done in Ziffr or with a program's key |
| Analysis Recipes and saved analyses | `list_analyses` | No (`run_analysis` runs one) | Writing |

People named in a Workflow step, Submitters, Approvers, Shares, keys and View Links stay in each Workspace and are not part of this list.
