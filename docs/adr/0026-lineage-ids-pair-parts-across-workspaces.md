# A lineage id pairs a part with its counterpart in another Workspace

A Promotion (spec 0136) moves the set-up of one Workspace into another of the same Organisation, again and again, so it has to know which part over there is the same part as this one. Names change and database ids differ. **Every movable part gets a lineage id of its own when it is made, and a Promotion gives the copy the same one.** A renamed part is then updated, not made twice.

The id is in every Workspace's own rows (`lineage_id`, unique per Workspace and kind). It is never shown, never crosses Organisations and is never taken from a file.

## Considered Options

- **Match by name or slug every time:** nothing to store, but a rename makes a second part, and two parts that happen to share a name are written over each other. Names are still how two parts made separately are offered as a pair, once, before their first Promotion.
- **A table of pairs between Workspaces:** pairs would be explicit, but every Stage added to a chain (dev, test, production) needs its own rows, and they break when a Workspace moves to another Installation.
- **Write the lineage id into an export and read it back:** simplest for a Move, but anyone could edit a file so that its parts pair with those of an existing Workspace and are written over by the next Promotion.

## Consequences

- A Workspace Export holds a label made from the lineage id, only for a part that has a counterpart in another Workspace of the Organisation. An import gives equal labels one new id, the same across the files of one Organisation import. Pairs survive a Move of the Organisation; files imported one by one come in unpaired.
- A file with such a label is format `ziffr.workspace-export/6`, which an older Ziffr refuses by name. A file without pairs reads as before.
- Only what a Workspace Export carries can keep its pairs (Metrics, Themes, dashboards, decks, Workflows). The other kinds do not travel at all.
- Widgets put back from a Version are new rows with new lineage ids; a Promotion moves a dashboard's widgets with their dashboard.
- Code that copies a part inside a Workspace must not copy its lineage id (the column has a default and a unique index).
