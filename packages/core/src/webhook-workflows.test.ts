import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { webhookWorkflowFile, webhookWorkflows } from "./webhook-workflows";
import type { Actor } from "./actor";

vi.mock("./workspace-settings", () => ({ workspaceName: async () => "Acme Trading and Holdings Group" }));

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
  it("hands out each listed file, named, tagged and with this Installation's address", async () => {
    for (const { file } of webhookWorkflows(true).flatMap((w) => w.files)) {
      const out = await webhookWorkflowFile(member, file, "https://ziffr.example/");
      expect(out.fileName).toBe(`ziffr-${file}`);
      const flow = JSON.parse(out.workflow) as { name: string; tags: { name: string }[] };
      expect(flow.name).toBe(`${(JSON.parse(docs(file)) as { name: string }).name} · Acme Trading and Holdings Group`);
      expect(flow.tags.map((t) => t.name)).toEqual(["Ziffr", "Acme Trading and Holdin…", file === "exports-from-ziffr.json" ? "Export" : file === "run-feed-again-from-ziffr.json" ? "Feed" : "Tasks"]);
      if (docs(file).includes("REPLACE-WITH-YOUR-ZIFFR-ADDRESS")) expect(out.workflow).toContain('"https://ziffr.example"');
      expect(out.workflow).not.toContain('"https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"');
    }
  });
  it("refuses any other name, a Guest and a key", async () => {
    for (const file of ["../../secrets.json", "constructor", "feed-templates.json"]) await expect(webhookWorkflowFile(member, file, null)).rejects.toThrow("no such workflow");
    await expect(webhookWorkflowFile({ ...member, role: "guest" }, "todoist-to-ziffr.json", null)).rejects.toThrow();
    await expect(webhookWorkflowFile({ ...member, key: { id: "k" } } as unknown as Actor, "todoist-to-ziffr.json", null)).rejects.toThrow();
  });
});
