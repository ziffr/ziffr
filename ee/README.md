# ee/

Paid features, under the Ziffr Business License (see `LICENSE`). Rule: they only add; the rest of Ziffr works without them,
and the gate that says who may use them (Feature Access, `packages/core/src/feature-access.ts`) lives in the open core.

- `promotion/`: Promotions, which bring definitions from one Workspace into another: compare, pair, apply and undo, and made-up values for a Workspace that holds what goes out (spec 0136). Holding itself is in the open code and stays on when a plan ends, and so does undo.
- `release-lists/`: Release Lists and the Owner-only Release (spec 0081).
- `own-powerpoint/`: a person's own uploaded PowerPoint that Ziffr fills (spec 0118): storage and its operations. Reading and filling a `.pptx` stays open (`packages/core/src/pptx`).
- `ask-ziffr/`: Ask Ziffr with a Workspace's own Model Key (spec 0119): registers the hook that step 5 of the chat router calls; the open core keeps the router, the gate and the hook.
- `analyses/`: the run code of the twelve paid questions of the Method picker (spec 0116), registered with the open core at start; the open core keeps the list, the gate and the picker entries.
- `goals/`: Ratings and Goals (spec 0122): making a Rating Metric with its Scale and copying one with a different Scale; the check-in and the Goal tile follow.
- `peer-standing/`: the Analysis "Where does each stand?" across peer Metrics (spec 0097). Free up to 3 peers, more with a grant (`peer_standing_peers`).
- `kit-unlock/`: the Unlock Number of an installed partner solution and the offline check of its Unlock Code (spec 0006). A valid code lifts the kit's lock (the lock itself is in the open core, `packages/core/src/kit-lock.ts`). No screen yet.
