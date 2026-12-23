// The steps of the Automation Templates are written once (docs/automations/template-steps.json): every shipped template
// has them, they carry the person's own values on screen and in the mail, and each guide holds exactly the same words.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import index from "../../../docs/automations/feed-templates.json";
import { MAKE_TEMPLATES } from "./make-blueprint";
import { allStepsKeys, nextStepsFor, shippedSteps } from "./template-steps-data";
import { feedCheckLink, feedCheckPath, guideBlock, plain, stepsOf } from "./template-steps";
// @ts-expect-error the script is plain JavaScript
import { targets, withBlock } from "../../../scripts/automation-templates/steps-docs.mjs";

const root = join(__dirname, "../../..");
const FEED_ID = "feed-0b9a6d3e-1c2f-4a5b-8c7d-9e0f1a2b3c4d";
const values = { address: "https://ziffr.example.com", feed: "Billing", slugs: ["mrr", "churn"], file: "ziffr-x.json", credential: "Ziffr Feed Key: Billing", checkLink: feedCheckLink("https://ziffr.example.com", FEED_ID) };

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
      expect(all, key).not.toMatch(/\{(address|slugs|feed|file|credential|checkLink)\}/);
      expect(all, key).not.toMatch(/\{[a-z]+\}/);
    }
    const make = stepsOf(shippedSteps, "make/send-values", values)!.steps.map((x) => x.text).join("\n");
    expect(make).toContain("https://ziffr.example.com");
    expect(make).toContain("`mrr`, `churn`");
  });

  it("ends every template with Check my setup and its watch line, and names the credential once", () => {
    for (const key of allStepsKeys()) {
      const s = stepsOf(shippedSteps, key, values)!;
      const last = s.steps[s.steps.length - 1];
      expect(last.link, key).toBe("check");
      expect(last.text, key).toContain(`https://ziffr.example.com/connectors/coming-in/feeds?check=${FEED_ID}`);
      expect(s.watch.join("\n"), key).toContain("Check my setup** lists every Metric as ready");
      // One credential step, never the two the CRM templates used to have, and no step that asks to add the Feed by hand.
      expect(s.steps.filter((x) => x.text.includes("Ziffr Feed Key: Billing")).length, key).toBeLessThanOrEqual(1);
      expect(s.steps.slice(0, -1).some((x) => /add the Feed under/i.test(x.text)), key).toBe(false);
    }
    const crm = stepsOf(shippedSteps, "n8n/zoho-forecast", values)!.steps.map((x) => x.text).join("\n");
    expect(crm).toContain("`Ziffr Feed Key: Billing`");
    expect(stepsOf(shippedSteps, "n8n/attio-forecast", values)!.steps.map((x) => x.text).join("\n")).toContain("`Ziffr Feed Key: Billing`");
  });

  it("gives nothing for a template that has no steps", () => {
    expect(stepsOf(shippedSteps, "n8n/does-not-exist", values)).toBeNull();
    expect(() => stepsOf({ ...shippedSteps, templates: { x: { steps: ["@nope"], watch: [] } } }, "x", values)).toThrow(/not in the shared steps/);
  });

  it("makes the check link only from this address and a real Feed id", () => {
    expect(feedCheckPath(FEED_ID)).toBe(`/connectors/coming-in/feeds?check=${FEED_ID}`);
    expect(feedCheckLink("https://ziffr.example.com/", FEED_ID)).toBe(`https://ziffr.example.com/connectors/coming-in/feeds?check=${FEED_ID}`);
    expect(feedCheckPath(FEED_ID.slice(5))).toBe(`/connectors/coming-in/feeds?check=${FEED_ID.slice(5)}`);
    expect(feedCheckLink("https://ziffr.example.com", "x&y")).toBe("https://ziffr.example.com/connectors/coming-in/feeds");
    for (const bad of ["", "x", "../x", `${FEED_ID}&next=https://evil.example`, `${FEED_ID}#x`, "javascript:alert(1)"]) expect(() => feedCheckPath(bad)).toThrow();
  });

  it("ends every template with Check my setup and its watch line, and names the credential once", () => {
    for (const key of allStepsKeys()) {
      const s = stepsOf(shippedSteps, key, values)!;
      const last = s.steps[s.steps.length - 1];
      expect(last.link, key).toBe("check");
      expect(last.text, key).toContain(`https://ziffr.example.com/connectors/coming-in/feeds?check=${FEED_ID}`);
      expect(s.watch.join("\n"), key).toContain("Check my setup** lists every Metric as ready");
      // One credential step, never the two the CRM templates used to have, and no step that asks to add the Feed by hand.
      expect(s.steps.filter((x) => x.text.includes("Ziffr Feed Key: Billing")).length, key).toBeLessThanOrEqual(1);
      expect(s.steps.slice(0, -1).some((x) => /add the Feed under/i.test(x.text)), key).toBe(false);
    }
    for (const key of ["n8n/zoho-forecast", "n8n/attio-forecast"]) expect(stepsOf(shippedSteps, key, values)!.steps.map((x) => x.text).join("\n"), key).toContain("`Ziffr Feed Key: Billing`");
  });

  it("gives nothing for a template that has no steps, and fails on a step that is not written", () => {
    expect(stepsOf(shippedSteps, "n8n/does-not-exist", values)).toBeNull();
    expect(() => stepsOf({ ...shippedSteps, templates: { x: { steps: ["@nope"], watch: [] } } }, "x", values)).toThrow(/not in the shared steps/);
  });

  it("makes the check link only from this address and a real Feed id", () => {
    expect(feedCheckPath(FEED_ID)).toBe(`/connectors/coming-in/feeds?check=${FEED_ID}`);
    expect(feedCheckLink("https://ziffr.example.com/", FEED_ID)).toBe(`https://ziffr.example.com/connectors/coming-in/feeds?check=${FEED_ID}`);
    expect(feedCheckPath(FEED_ID.slice(5))).toBe(`/connectors/coming-in/feeds?check=${FEED_ID.slice(5)}`);
    expect(feedCheckLink("https://ziffr.example.com", "x&y")).toBe("https://ziffr.example.com/connectors/coming-in/feeds");
    for (const bad of ["", "x", "../x", `${FEED_ID}&next=https://evil.example`, `${FEED_ID}#x`, "javascript:alert(1)"]) expect(() => feedCheckPath(bad)).toThrow();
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
