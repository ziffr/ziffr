---
"@ziffr/core": minor
---

A Showcase Admin can now say which repository may update a Showcase: `showcase trust add|list|remove` and `showcase unlink` (spec 0102). The Trust names the repository by its numeric ids, exact branches and one workflow file; a key and a Builder cannot make or end one. Nothing uses it yet to accept pushes.
