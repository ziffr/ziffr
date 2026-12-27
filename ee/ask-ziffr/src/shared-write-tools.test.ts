// Drift test (spec 0123, ticket #3296), chat side: every `propose_` tool the model is given comes from the SDK's shared write
// definitions and only for a tool whose chat disposition is `propose`; no write tool of a class that reaches people, deletes or
// changes access gets one unless it is on the owner-approved exception list below. Ticket 1 gives the model no `propose_` tool
// yet (ticket 7 wires them into the loop), so the first check holds for an empty set today. The MCP side is
// packages/mcp/test/shared-write-tools.test.ts.
import { describe, expect, it } from "vitest";
import { MCP_WRITE_TOOLS_NOT_IN_CHAT, PROPOSE_DESCRIPTION, SHARED_WRITE_TOOLS, proposeInputSchema, proposeTools } from "@ziffr/sdk";
import { PROPOSE_DEFS } from "./tools";

// The first set of `propose_` tools the model may be given. A new name here is a change to the spec's table, by pull request.
const FIRST_SET = ["propose_record_values", "propose_undo_value", "propose_change_metrics"];

// Owner-approved exceptions: a write tool of a risky class that may have a `propose_` variant anyway, each with its reason.
// reply_to_action (reaches_people) is the next expected entry, when it is built with its safeguards.
const OWNER_APPROVED_EXCEPTIONS: Readonly<Record<string, string>> = {
  change_metrics: "Spec 0138 (approved): the chat proposes it with the same What happens list; the person's yes applies it and rights are checked again.",
};

describe("the chat's propose_ tools", () => {
  it("are generated from the shared definitions: the same inputs, a fixed description, only the first set", () => {
    const made = proposeTools();
    expect(made.map((t) => t.name).sort()).toEqual([...FIRST_SET].sort());
    for (const t of made) {
      expect(t.description).toBe(PROPOSE_DESCRIPTION);
      const def = SHARED_WRITE_TOOLS.find((d) => d.chat.proposeName === t.name && !d.chat.coveredBy)!;
      expect(t.input_schema, t.name).toEqual(proposeInputSchema(def));
    }
  });
  it("cover every shared tool whose disposition is propose, once, and none that is not", () => {
    const made = new Set(proposeTools().map((t) => t.name));
    for (const def of SHARED_WRITE_TOOLS) {
      expect(def.chat.disposition, def.name).toBe("propose");
      expect(made.has(def.chat.proposeName), `${def.name} has no propose_ variant`).toBe(true);
      if (def.chat.coveredBy) expect(SHARED_WRITE_TOOLS.some((d) => d.name === def.chat.coveredBy && d.chat.proposeName === def.chat.proposeName), `${def.name} is covered by a tool that does not share its propose_ tool`).toBe(true);
    }
    for (const [name, e] of Object.entries(MCP_WRITE_TOOLS_NOT_IN_CHAT)) {
      expect(["later", "never"], name).toContain(e.chat);
      expect(made.has(`propose_${name}`), `${name} must not have a propose_ variant`).toBe(false);
    }
  });
  it("give a risky class no propose_ variant unless the owner approved it", () => {
    for (const def of SHARED_WRITE_TOOLS) {
      if (["reaches_people", "destructive", "access_or_settings"].includes(def.risk)) expect(def.name in OWNER_APPROVED_EXCEPTIONS, `${def.name} is ${def.risk}: it needs an owner-approved exception with a reason`).toBe(true);
    }
    for (const [name, why] of Object.entries(OWNER_APPROVED_EXCEPTIONS)) expect(why.length, name).toBeGreaterThan(10);
  });
  it("are in the chat's tool list for this set only; mark_task_done and reply stay later", () => {
    const given = PROPOSE_DEFS;
    expect(given.map((t) => t.name).sort()).toEqual([...FIRST_SET].sort());
    // The one intended difference: in chat the period is the person's own words (a string of 1 to 40 characters); the shared (MCP) schema keeps its stricter period. Everything else is identical.
    const noPeriod = (schema: Record<string, unknown>): unknown => {
      const props = { ...(schema.properties as Record<string, any>) };
      delete props.period;
      if (props.values?.items?.properties) props.values = { ...props.values, items: { ...props.values.items, properties: Object.fromEntries(Object.entries(props.values.items.properties).filter(([k]) => k !== "period")) } };
      return { ...schema, properties: props };
    };
    const chatPeriod = (schema: Record<string, any>): any => schema.properties.values?.items?.properties?.period ?? schema.properties.period;
    for (const t of given) {
      const shared = proposeTools().find((p) => p.name === t.name)!.input_schema;
      // Change to many Metrics: the chat names a person, Group or Workflow in words, confirms through the proposal, and keeps the Metric's period choices.
      if (t.name === "propose_change_metrics") {
        const drop = (s: any) => Object.keys(s.properties).filter((k) => !["person", "group", "workflow", "confirmed"].includes(k)).map((k) => [k, s.properties[k]]);
        expect(drop(t.input_schema)).toEqual(drop(shared));
        expect(Object.keys((t.input_schema as any).properties)).not.toContain("confirmed");
        continue;
      }
      expect(noPeriod(t.input_schema), t.name).toEqual(noPeriod(shared));
      const period = chatPeriod(t.input_schema);
      if (period) expect(period, t.name).toMatchObject({ type: "string", minLength: 1, maxLength: 40 });
    }
    for (const name of ["mark_task_done", "reply"]) expect(PROPOSE_DEFS.some((t) => t.name === `propose_${name}`)).toBe(false);
  });
});
