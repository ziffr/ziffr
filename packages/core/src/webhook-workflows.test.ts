import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { webhookWorkflowFile, webhookWorkflows } from "./webhook-workflows";
import type { Actor } from "./actor";

const member: Actor = { personId: "p", workspaceId: "w", role: "member" };
const docs = (f: string) => readFileSync(new URL(`../../../docs/automations/${f}`, import.meta.url), "utf8");

describe("ready-made workflows for a Webhook", () => {
  it("says tried only where the guide says so", () => {
    for (const w of webhookWorkflows(true)) {
      const guide = docs(`${w.guide.split("automation-")[1]!.replace("/", "")}.md`);
      expect(!/not (yet )?(been )?tried against a real account/i.test(guide), w.system).toBe(w.tried);
    }
  });
  it("offers the Scheduled Export one only for the Workspace", () => {
    expect(webhookWorkflows(false).map((w) => w.system)).not.toContain("Scheduled Exports");
  });
  it("hands out each listed file with this Installation's address filled in", () => {
    for (const { file } of webhookWorkflows(true).flatMap((w) => w.files)) {
      const out = webhookWorkflowFile(member, file, "https://ziffr.example/");
      expect(out.fileName).toBe(`ziffr-${file}`);
      expect(out.workflow).toContain('"https://ziffr.example"');
      expect(out.workflow).not.toContain('"https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"');
    }
  });
  it("refuses any other name, a Guest and a key", () => {
    for (const file of ["../../secrets.json", "constructor", "feed-templates.json"]) expect(() => webhookWorkflowFile(member, file, null)).toThrow("no such workflow");
    expect(() => webhookWorkflowFile({ ...member, role: "guest" }, "todoist-to-ziffr.json", null)).toThrow();
    expect(() => webhookWorkflowFile({ ...member, key: { id: "k" } } as unknown as Actor, "todoist-to-ziffr.json", null)).toThrow();
  });
});
