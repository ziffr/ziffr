// The steps of the Automation Templates are written once (docs/automations/template-steps.json): every shipped template
// has them, they carry the person's own values on screen and in the mail, and each guide holds exactly the same words.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import index from "../../../docs/automations/feed-templates.json";
import { MAKE_TEMPLATES } from "./make-blueprint";
import { allStepsKeys, nextStepsFor, shippedSteps } from "./template-steps-data";
import { guideBlock, plain, stepsOf } from "./template-steps";
// @ts-expect-error the script is plain JavaScript
import { targets, withBlock } from "../../../scripts/automation-templates/steps-docs.mjs";

const root = join(__dirname, "../../..");
const values = { address: "https://ziffr.example.com", feed: "Billing", slugs: ["mrr", "churn"], file: "ziffr-x.json" };

describe("the steps of every template", () => {
  const keys = [...index.templates.map((t) => `n8n/${t.id}`), ...MAKE_TEMPLATES.map((t) => `make/${t.id}`), "zapier/custom-request"];

  it.each(keys)("%s has steps and things to watch", (key) => {
    const [tool, id] = key.split("/") as ["n8n" | "make" | "zapier", string];
    const s = nextStepsFor(tool, id, values);
    expect(s?.steps.length).toBeGreaterThanOrEqual(3);
    expect(s?.watch.length).toBeGreaterThanOrEqual(1);
    // Every template says where a Feed Key is made, and the screen links there.
    expect(s?.steps.some((x) => x.link === "feeds")).toBe(true);
  });

  it("covers no template that does not exist", () => {
    expect([...allStepsKeys()].sort()).toEqual([...keys].sort());
  });

  it("puts the person's own values in, and leaves no placeholder behind", () => {
    for (const key of allStepsKeys()) {
      const s = stepsOf(shippedSteps, key, values)!;
      const all = [...s.steps.map((x) => x.text), ...s.watch].join("\n");
      expect(all, key).not.toMatch(/\{(address|slugs|feed|file)\}/);
      expect(all, key).not.toMatch(/\{[a-z]+\}/);
    }
    const make = stepsOf(shippedSteps, "make/send-values", values)!.steps.map((x) => x.text).join("\n");
    expect(make).toContain("https://ziffr.example.com");
    expect(make).toContain("`mrr`, `churn`");
  });

  it("holds no key or secret", () => {
    for (const key of allStepsKeys()) {
      const s = stepsOf(shippedSteps, key, values)!;
      expect([...s.steps.map((x) => x.text), ...s.watch].join("\n"), key).not.toMatch(/zfk_|eyJ|sk_live|secret key:/i);
    }
  });

  it("writes plain text for an email without marks", () => {
    expect(plain("Open **Settings** and `mrr`.")).toBe("Open Settings and mrr.");
  });
});

type Target = { file: string; key: string; name: string };
describe("the guides", () => {
  it.each(targets() as Target[])("$file holds the steps of $key as they are written", ({ file, key, name }) => {
    const text = readFileSync(join(root, file), "utf8");
    // Generated: change docs/automations/template-steps.json, then run node scripts/automation-templates/steps-docs.mjs.
    expect(withBlock(text, key, name)).toBe(text);
    expect(text).toContain(guideBlock(shippedSteps, key, name));
  });
});
