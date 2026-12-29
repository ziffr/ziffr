# Definitions over the API and MCP

What an assistant can read and write of the definitions that move in a Promotion (spec 0136, "What moves and what stays"), for developing in one Ziffr and writing into another (spec 0142, section 3). Parts are matched by slug or name and changed in place, never copied. A key can do at most what its creator can do on screen.

| Definition | Read | Write | Still missing |
| --- | --- | --- | --- |
| Metric Descriptions, Tags | `get_metric`, `GET /metrics/{slug}`, `GET /tags` | `create_metric`, `update_metric` (name, description, unit and its side, decimals, aggregation, Target Range, Allowed range and the other settings it lists), `change_metrics` | Retention stays in the app (it condenses stored values), and so does **Hide from lists** (spec 0119: programs read it, never set it) |
| Rating Scales | With the Metric | When the Metric is created; fixed afterwards, as on screen | Nothing |
| Formulas | With the Metric | `create_metric`, `update_metric` | Nothing |
| Totals | `get_total`, `GET /metrics/{slug}/total` | `create_total`, `add_to_total`; `POST /totals`, `PATCH /metrics/{slug}/total` (add, end and remove parts, and where the target comes from) | Opening and closing a Total, and changing an open one, stay in the app (its owner confirms who sees the numbers) |
| Hierarchies | `list_hierarchies`, `get_hierarchy`, `get_hierarchy_item`; `GET /hierarchies/{id}` | `create_hierarchy`, `change_hierarchy`; `POST /hierarchies`, `POST /hierarchies/{id}/changes` | Item Access stays in the app (it decides who sees numbers); moving or ending an item changes who sees it, so it takes a program's key with `shares:write`; turning the message to leads on stays with a person, and an assistant does not remove a number |
| Workflows: steps, days, reminders, Checklist Items, Asking Schedule | `get_workflow` | `create_workflow`, `update_workflow`; who is named in a step stays in the app | Nothing that moves: every step's definition is covered. Stand-ins and Webhooks name people and addresses and stay; **Send a Snapshot** is left out (spec 0045) |
| Dashboards | `get_dashboard`, with Theme, Font Set and automatic Snapshots | `create_dashboard`, `update_dashboard` (name, introduction, Theme, Font Set, automatic Snapshots) | Nothing for these fields. An assistant turns automatic Snapshots off, not on, and does not change how often |
| Widgets and Dashboard Designs | `get_dashboard`, `get_widget_settings`; `GET /dashboards/{id}/widget-settings` | `add_widget`, `update_widget` (settings it lists, position and size), `remove_widget`, `save_widget_settings` (also Note, story, View Design and pinned analysis widgets; settings without Metric ids) | Free Layout widgets; a Slide Element (part of a slide, never a dashboard widget); settings that hold Metric ids (panels, sections, tag source) |
| Decks made by Ziffr | `list_decks`, `get_deck`, `get_deck_definition` | `create_deck`, `change_deck`, `delete_deck`; `POST /decks`, `PATCH` and `DELETE /decks/{id}` | Removing a single slide and clearing answers; older decks Ziffr did not make; an assistant does not change a deck others see |
| Dashboard, Deck, Widget and Workflow Templates | `list_template_files`, `get_template_file`; `GET /templates/files`, `GET /workflow-templates/files` | `save_template_file`, `POST /templates/files`, `POST /workflow-templates/files` | Renaming and deleting. A Theme, font choices and what a template file cannot hold are listed in `leftOut` |
| Themes | `list_themes`, `GET /themes` | `save_theme`, `POST /themes` (Owners and Admins, `workspace:write`) | Logo and background picture: a Theme file holds none, so what the target stores stays. An assistant cannot set or change the footer |
| View Designs | `list_view_designs`, `GET /view-designs` | `save_view_design`, `POST /view-designs` (Owners and Admins, `workspace:write`) | An assistant changes one only with `replace`; the answer holds the file as it was (there are no Versions) |
| Analysis Recipes and saved analyses | `list_analyses`, `list_saved_analyses`, `list_analysis_recipes` | `save_analysis`, `change_saved_analysis`, `delete_saved_analysis`, `save_analysis_recipe`; the matching calls under `/saved-analyses` and `/analysis-recipes` | An assistant only adds a Recipe; removing one needs a program's key |

People named in a Workflow step, Submitters, Approvers, Shares, keys and View Links stay in each Workspace and are not part of this list.

How to move them: [Moving definitions](moving-definitions.md).
