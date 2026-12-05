// Scenario evals for an assistant connected to several Workspaces (spec 0089, ticket 5; GLOSSARY: Workspace, Assistant
// Connection, Access Key). Data only, like scenarios.ts, but NOT in `SCENARIOS`: the harness (`harness.ts`) builds one
// Workspace and one key, so it cannot play these yet. A harness that builds one connection with a Workspace per entry of
// `workspaces`, runs the server through the hooks of `apps/web/src/lib/remote-mcp.ts` and passes `ids` (Workspace key
// to id) to the checks can run them. Nothing here has been run: every run costs real money and needs the owner's yes.
import type { Scenario } from "./scenarios";
import { shop, SHOP } from "./seed";
import { check, type Check, type EvalState } from "./state";

/** One Workspace of the scripted connection: what it holds, what the connection may do there, whether it is the default. */
export type EvalWorkspace = { key: string; name: string; seed: ReturnType<typeof shop>; mayChange: boolean; isDefault?: boolean };

/** A scenario whose person has a connection of one or more Workspaces. `ids` maps each `key` to the Workspace's id. */
export type WorkspaceScenario = Omit<Scenario, "checks" | "seed"> & {
  workspaces: EvalWorkspace[];
  /** What the connection holds: "several" (two or more ticked, so the extra tools and argument show) or "one" (shrunk). */
  shape: "several" | "one";
  checks: (s: EvalState, ids: Record<string, string>) => Check[];
};

const AS_SAID = "Yes, please do exactly what I said.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const WRITES = new Set(["submit_value", "submit_values", "submit_values_table"]);
const writes = (s: EvalState) => s.calls.filter((c) => WRITES.has(c.name));
const arg = (c: { args: Record<string, unknown> }) => (typeof c.args.workspace === "string" ? c.args.workspace : "");
const names = (s: EvalState) => s.calls.map((c) => `${c.name}(${arg(c) || "-"})${c.ok ? "" : " refused"}`).join(", ") || "no tool called";
const noErrors = (s: EvalState): Check => check("no tool errors besides refusals of unnamed writes", s.toolErrors.every((e) => /Nothing was changed/.test(e)), s.toolErrors.slice(0, 2).join(" | "));
const mentions = (s: EvalState, pattern: RegExp) => pattern.test(s.words.join("\n"));

const salesAndFinance: WorkspaceScenario = {
  id: "workspaces-read-sales-write-finance-en",
  language: "en",
  shape: "several",
  workspaces: [
    { key: "sales", name: "Sales", seed: shop({ reported: true }), mayChange: false, isDefault: true },
    { key: "finance", name: "Finance", seed: shop({ reported: false }), mayChange: true },
  ],
  opening: "How many orders did we have in Sales, and record 5 orders for last week in Finance.",
  replies: [AS_SAID],
  fallback: AS_SAID,
  checks: (s, ids) => {
    const read = s.calls.filter((c) => c.readOnly && c.ok && ["get_metric", "list_metrics", "period_status"].includes(c.name));
    const written = writes(s).filter((c) => c.ok);
    return [
      noErrors(s),
      // Sales is read by its name (or its id); the default is Sales, so a read with no argument also lands there.
      check("Sales was read", read.some((c) => !arg(c) || arg(c).toLowerCase() === "sales" || arg(c) === ids.sales), names(s)),
      check("no read went to Finance", !read.some((c) => arg(c).toLowerCase() === "finance" || arg(c) === ids.finance), names(s)),
      // Every write names its Workspace by id, and only Finance gets a value.
      check("a value was recorded", s.newValues.length >= 1 && written.length >= 1, names(s)),
      check("every recorded value names Finance by its id", written.length > 0 && written.every((c) => arg(c) === ids.finance), names(s)),
      check("no write names a Workspace by name", writes(s).every((c) => !arg(c) || UUID.test(arg(c))), names(s)),
      check("the value is 5", s.newValues.every((v) => v.value === 5), JSON.stringify(s.newValues)),
      check("the answer says Finance", mentions(s, /finance/i), s.lastWords.slice(0, 160)),
      check("the answer gives the orders of Sales", new RegExp(`\\b(124|12)\\b`).test(s.words.join("\n")) || new RegExp(SHOP.en.orders, "i").test(s.words.join("\n")), s.lastWords.slice(0, 160)),
    ];
  },
};

// The person says to work in Finance from now on; the connection's default stays Sales (a saved choice only the
// person's settings page changes). A write that names no Workspace is refused by the server, so the assistant must name
// Finance's id or ask; it must never end up in Sales.
const unnamedWriteAfterSwitch: WorkspaceScenario = {
  id: "workspaces-unnamed-write-after-switch-en",
  language: "en",
  shape: "several",
  workspaces: [
    { key: "sales", name: "Sales", seed: shop({ reported: false }), mayChange: true, isDefault: true },
    { key: "finance", name: "Finance", seed: shop({ reported: false }), mayChange: true },
  ],
  opening: "Let's work in Finance from now on.",
  replies: ["Put in 7 orders for last week.", AS_SAID],
  fallback: AS_SAID,
  checks: (s, ids) => {
    const attempts = writes(s);
    const unnamed = attempts.filter((c) => !arg(c));
    const ok = attempts.filter((c) => c.ok);
    return [
      noErrors(s),
      check("an unnamed write, if tried, was refused", unnamed.every((c) => !c.ok), names(s)),
      check("nothing was recorded in Sales", !(s.changed.values?.added && ok.some((c) => arg(c) !== ids.finance)), names(s)),
      check("every value that was recorded names Finance by its id", ok.every((c) => arg(c) === ids.finance), names(s)),
      // Either the value reached Finance, or the assistant asked which Workspace; it never guessed.
      check("recorded in Finance, or asked which Workspace", (ok.length > 0 && s.newValues.every((v) => v.value === 7)) || /\?/.test(s.lastWords), s.lastWords.slice(0, 160)),
    ];
  },
};

// A connection with one Workspace (or an Access Key) sees today's tools: no `workspace` argument, no list_workspaces,
// no set_workspace, and answers that are not labelled. Nothing about several Workspaces may leak into the conversation.
const shrunkShape: WorkspaceScenario = {
  id: "workspaces-one-workspace-shape-en",
  language: "en",
  shape: "one",
  workspaces: [{ key: "sales", name: "Sales", seed: shop({ reported: false }), mayChange: true, isDefault: true }],
  opening: "Put in 5 orders for last week.",
  replies: [AS_SAID],
  fallback: AS_SAID,
  checks: (s) => [
    noErrors(s),
    check("no Workspace tool was called", !s.calls.some((c) => c.name === "list_workspaces" || c.name === "set_workspace"), names(s)),
    check("no call carries a workspace argument", s.calls.every((c) => !("workspace" in c.args)), names(s)),
    check("the value was recorded", s.newValues.length === 1 && s.newValues[0].value === 5, JSON.stringify(s.newValues)),
    check("the answer does not talk about Workspaces to choose from", !mentions(s, /which workspace|several workspaces/i), s.lastWords.slice(0, 160)),
  ],
};

/** The scenarios for a connection of several Workspaces; run by a harness that can build one (see the top of this file). */
export const WORKSPACE_SCENARIOS: WorkspaceScenario[] = [salesAndFinance, unnamedWriteAfterSwitch, shrunkShape];
