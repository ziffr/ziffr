# 0116: Which Analyses are free and which are paid

**Status:** accepted, 2026-12-14 (owner decisions recorded below). Owner decision of 2026-12-14 (not reopened): nothing has shipped and there is no history to protect, so code moves freely and nothing needs a migration or a compatibility path. Builds on spec 0087 (Feature Access, Catalogue, License), spec 0097 (peer standing, the first paid Analysis, in `ee/peer-standing`) and spec 0041 (the Method picker).

## Why

Numbers are free to keep and show; the reading of them is what a business pays for. Four questions are enough to feel the product on day one. Twelve more are for a team that decides from its numbers.

## The rule

**Changed 2027-01-01 (owner), replaces the plan split below.** Business and the Trial have all sixteen questions and Analysis Recipes; Team has only the four (new key `analyses_basic`; `analyses_paid` includes them); Free and Founder have no analysis, Recipes or "Where does each stand?" (which follows `analyses_paid`). It applies to existing payers too, and to self-hosted installations without a License once licensing is enforced. Takeaways and Heads-ups Ziffr sends on its own stay free, the demo keeps everything, and a result saved while the plan allowed it stays readable.

- **Free (4), for everyone, always:** "Where is it heading?" (`forecast`), "Will we reach the Target?" (`reach-target`), "What is usual for it? Is this value unusual?" (`usual`), "Does A move with B?" (`correlation`).
- **Paid (12), "Included in Business":** `change-point`, `after-date`, `bridge`, `top-share`, `pareto`, `matrix`, `rank`, `partial`, `lag`, `moves`, `needs`, `what-if`.
- **Always free:** automatic Heads-ups and Takeaways, and the Methods guide.
- **"Where does each stand?"** (spec 0097) keeps its own rule: free up to 3 peers, more with a grant (`peer_standing_peers`). Not changed here.
- **Plans:** only Team and Business include the twelve (`analyses_paid`). The Trial includes all twelve; the Founder Plan does **not**. The Founder Plan holds 3 Workspaces (was 1; tickets #3063 public text, ziffr/cloud #77 catalogue); the pricing text is changed ahead of the code. Recipes (`analysis_recipes`) are included in Founder, Team and Business and in the Trial; Free has none.
- **Self-hosted is the same gate.** No License means the four free questions, with unlimited Workspaces (spec 0087). A License or grant carrying the key opens the twelve.
- **One line for the future:** a result saved while the plan allowed it stays readable, dated, if the plan later lapses; it is not re-run until a plan returns.

## The gate

**Decided: one flag key, `analyses_paid`** (`tier: "paid"`, `default: false`), not twelve. The line is one product decision, so a Catalogue Entry carries one value and the Plan page and the push stay small; a thirteenth paid question later is one line in a list. Twelve keys would only allow selling single questions, which nobody asked for. If that is ever wanted, a number key can come later, as `peer_standing_peers` shows. Which entries are paid is one constant, `PAID_ANALYSES`, in the open core next to `ENTRIES`; the picker, API and tests all read it.

`assertAnalysisAllowed(actor, entryId)` (free ids return at once; otherwise `assertFeature(actor, "analyses_paid")`, checked for the account that owns the Workspace) runs where a paid question runs or is saved: the picker run (`analysis-picker.ts`), `runAnalysisWithKey` in `api-analysis.ts`, the MCP tool, saving as a widget, Pin or Offer, and a Workflow step or Analysis Recipe that uses a paid Method.

| Surface | When a paid question is not allowed |
|---|---|
| Analysis Canvas picker | Stays **visible**, greyed, one line "Included in Business". Cannot be run. Never hidden. |
| Save, Pin, Offer | Refused in words; nothing is made. |
| API | Refused with the usual `FeatureUnavailable` (403) and a plain message; the method list still names the twelve and marks them "Business". |
| MCP | The same sentence as a readable tool answer, never a crash; the list marks the twelve. |
| Workflow, Recipe | The step stops with the same sentence, naming the question; earlier free steps keep their result. |

A person who may not see a Metric gets "not available" before any plan sentence, so the plan message never shows that a Metric exists.

## What moves into `ee/` and what stays open

- **Into `ee/analyses/`** (new package, Ziffr Business License, like `ee/peer-standing/`): for each of the twelve, its run code (the branches of `method-picker-run.ts`), the Takeaway rule and wording only it uses, and its chart.
- **Stays open:** the Methods library statistics (`quantile`, `topShare`, regression, correlation and their suitability checks); any Method a free question also uses (it never moves); the `ENTRIES` registry, so the locked line can be shown; the picker UI; the Analysis Recipe format and checker; the Heads-up and Takeaway layers; `analyses_paid` and `assertAnalysisAllowed`.
- Open code is not the barrier: a patcher can remove the gate, and the License terms carry the line (spec 0087, "Making a bypass not trivial").

## "Paid only adds" check (AGENTS.md rule 9)

Without `ee/analyses` the picker still lists all 16, runs the four free ones and shows the twelve as "Included in Business". Nothing free imports from `ee/`; a static test fails on it. The registry entry, in the open code:

`analyses_paid: { kind: "flag", combine: "override_replaces_size", tier: "paid", default: false, description: "Analyses: the twelve questions of the Method picker that are included in Business." }`

Until spec 0087 ticket 8 switches licensing on, a self-hosted Installation resolves paid keys on (as spec 0097 notes for peers). The four free questions need no key.

## Words for people

- Locked line in the picker, only this: **Included in Business**. Under an opened locked question a button: "See the Business plan".
- Refusal (API, MCP, Workflow): "This question is included in the Business plan. Where is it heading?, Will we reach the Target?, What is usual for it? and Does A move with B? are free."
- Plan page row "Analyses": Free and Founder "4 questions: heading, Target, usual, moves with"; Team and Business "All 16 questions". Under it: "Takeaways and Heads-ups are always free."

## Tests to write

- Core db tests (`*.db.test.ts`): each of the twelve refused without the grant (picker run, API, saving) and allowed with it; the four always allowed; the exact refusal sentence; "not available" wins over the plan sentence.
- API and MCP: refused in words, no trace; lists mark the twelve; a free question works with no grant.
- Workflow and Recipe: a paid step stops with the sentence, free steps keep their result. Without `analysis_recipes` a Recipe cannot be added, run or imported (the Starter Kit says which Recipes were left out); an existing Recipe stays readable but does not run.
- Plans: Trial resolves `analyses_paid` on and `analysis_recipes` on; Founder `analyses_paid` off and `analysis_recipes` on; Team and Business both on; Free both off.
- Lapse: a saved paid result still renders, dated, and the runner is not called; it runs again when the grant returns.
- Static: no import from `ee/` in the free four or in Heads-ups; `PAID_ANALYSES` equals the entries whose code is in `ee/analyses`.
- Registry: `analyses_paid` is paid, default false; peer standing unchanged.

## Tickets

1. **Key, list and `assertAnalysisAllowed`** (S). **Opus review**: it is the gate.
2. **Picker: locked line, no run** (S; phone check at 390 and 320). Sonnet.
3. **API and MCP refusals and marked lists** (S, after 1). **Opus review**: untrusted input and what is returned.
4. **Save, Pin, Offer, Workflow, Recipe refuse** (M, after 1; Recipe rule is decision 1). **Opus review**: who may save or offer what.
5. **Move the twelve into `ee/analyses`** (L, after 1; three groups of four: changed, together, the rest). Sonnet.
6. **Plan page row, glossary, guide chapter** (S). Sonnet; no review.

## Not in scope

Prices; a Business Catalogue Entry (spec 0087); selling single questions; changing "Where does each stand?"; new Analyses; limits on how often a free question runs; any change to Heads-ups or Takeaways.

## Decisions (owner, 2026-12-14)

**Decided** on 2026-12-14, each as recommended except 2:

1. **Recipes (writing your own analyses in the Playground and Library, and running them) are a paid feature: included in the Founder, Team and Business Plans and in the Trial, not in Free.** Gate: its own key `analysis_recipes` (paid, default false), checked where a Recipe is added, run, or carried in by a Starter Kit. A Recipe that also uses a paid Method needs `analyses_paid` for that step too (none of today's building blocks reach one). **Changed 2026-12-14** (the owner first agreed that Recipes stay free, then decided they belong to the paid plans, Founder included).
2. **The Trial includes all twelve; the Founder Plan does not; only Team and Business include them.** Reason: a Trial shows the real product; the Founder Plan is not the paid reading tier.
3. **One key, `analyses_paid`.** Reason: one product line, small Catalogue.
4. **A View Link, a Snapshot and a deck show no kept paid result: after a lapse they say the plan sentence.** Only the person who saved a result sees it, dated, after a lapse, on their own screens, while they still see every Metric in it (the server sends it only then; otherwise they get the plan sentence too). **Changed 2026-12-15** (an owner-delegated decision at the security review of ticket #3126; it overrides the first wording, "a View Link may keep showing a paid result saved while the plan was on"). Reason: the saved result is the saver's own run and is not cut for the viewer (Guests, outsider and range cuts, a Total's closed periods, hidden inputs, a Snapshot's day), and visibility is the product. While the plan allows, the widget runs live for each viewer and nothing kept goes out; the server removes it before anything is sent (`withoutKeptResult`).
5. **The demo Workspace resolves both keys (`analyses_paid`, `analysis_recipes`) on; a Practice Workspace follows its plan.** Decided by the builder of ticket #3124 under the owner's delegation, 2026-12-14. Reason: the demo shows the whole product, and it holds no plan of its own (`featureAccess` answers for it before any plan is read); a Practice Workspace is a person's own try-out and shows what their plan gives.
