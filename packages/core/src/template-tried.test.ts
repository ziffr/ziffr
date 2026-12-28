// First-run honesty (spec 0130 decision 6): the sentence about trials against a real account is made from the index and the
// hash of the shipped file, every template page carries it between marker lines and nowhere else, and a changed template
// stops claiming an earlier trial.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import index from "../../../docs/automations/feed-templates.json";
import { triedBlock, triedProblem, triedState, triedText, type Tried, type TriedEntry } from "./template-tried";
import { nextStepsFor, triedEntryFor } from "./template-steps-data";
// @ts-expect-error the script is plain JavaScript
import { hashOf, shippedHash, targets, triedProblems, withTried } from "../../../scripts/automation-templates/steps-docs.mjs";

const root = join(__dirname, "../../..");
const trial: Tried = { on: "2026-12-22", against: "Zoho CRM, EU data centre, API v7", templateHash: "abcdef012345", result: "worked", note: "" };

describe("the sentence about trials", () => {
  it("says honestly that nothing was tried when there is no trial", () => {
    expect(triedText({ hash: "abcdef012345", tried: null })).toBe("Not yet tried against a real account. It is tested against recorded answers only.");
  });

  it("names the trial when it was of this very version", () => {
    const e: TriedEntry = { hash: "abcdef012345", tried: trial };
    expect(triedState(e)).toBe("current");
    expect(triedText(e)).toBe("Tried on 2026-12-22 against Zoho CRM, EU data centre, API v7: worked.");
  });

  it("stops claiming the trial when the template changed (the hash differs), or when the version was not recorded", () => {
    for (const e of [{ hash: "111111111111", tried: trial }, { hash: "abcdef012345", tried: { ...trial, templateHash: null } }]) {
      expect(triedState(e)).toBe("earlier");
      expect(triedText(e)).toBe("An earlier version was tried on 2026-12-22 against Zoho CRM, EU data centre, API v7. This version has not been.");
      expect(triedText(e)).not.toMatch(/Tried on/);
    }
    expect(triedBlock({ hash: "111111111111", tried: { ...trial, note: "It ran." } })).toContain("This version has not been. It ran.");
  });

  it("refuses a claim of a shape it does not know", () => {
    expect(triedProblem({ hash: "abcdef012345", tried: trial })).toBeNull();
    expect(triedProblem({ hash: null, tried: trial })).toMatch(/no file/);
    expect(triedProblem({ hash: "a", tried: { ...trial, on: "yesterday" } })).toMatch(/not a day/);
    expect(triedProblem({ hash: "a", tried: { ...trial, templateHash: "xyz" } })).toMatch(/hex/);
    expect(triedProblem({ hash: "a", tried: { ...trial, result: "perfect" as never } })).toMatch(/result/);
  });
});

describe("a changed template", () => {
  it("has a different hash, so a trial of the old file no longer counts", () => {
    const file = readFileSync(join(root, "docs/automations/zoho-forecast-feed.json"), "utf8");
    expect(hashOf(file)).toMatch(/^[0-9a-f]{12}$/);
    expect(hashOf(file)).not.toBe(hashOf(`${file} `));
    expect(hashOf(file)).toBe(shippedHash("n8n/zoho-forecast"));
  });
});

describe("what the repository says about trials", () => {
  it("keeps every hash in the index equal to the shipped file's, and no claim in a shape that is not known", () => {
    expect(triedProblems()).toEqual([]);
  });

  it("tells the truth about the five CRM templates, Make and Zapier", () => {
    for (const key of ["n8n/pipedrive-forecast", "make/send-values", "zapier/custom-request"]) {
      expect(triedEntryFor(key).tried, key).toBeNull();
    }
    // Run for real on 2026-12-28; the versions were not recorded, so the current files must not claim the runs.
    for (const key of ["n8n/salesforce-forecast", "n8n/hubspot-forecast", "n8n/attio-forecast", "n8n/zoho-forecast"]) {
      expect(triedEntryFor(key).tried?.on, key).toBe("2026-12-28");
      expect(triedState(triedEntryFor(key)), key).toBe("earlier");
    }
  });

  it("puts the sentence on the screen and in the email steps of every template", () => {
    const v = { address: "https://z.example", feed: "F", slugs: ["a"], file: "x.json", credential: "c", checkLink: "https://z.example/x" };
    expect(nextStepsFor("n8n", "zoho-forecast", v)?.tried).toMatch(/^An earlier version was tried on 2026-12-28/);
    expect(nextStepsFor("n8n", "pipedrive-forecast", v)?.tried).toMatch(/^Not yet tried/);
    expect(nextStepsFor("make", "send-values", v)?.tried).toMatch(/^Not yet tried/);
    expect(nextStepsFor("zapier", "custom-request", v)?.tried).toMatch(/^Not yet tried/);
  });

  it.each(targets() as { file: string; key: string }[])("$file has the generated sentence between its marker lines and claims no trial elsewhere", ({ file, key }) => {
    const text = readFileSync(join(root, file), "utf8");
    expect(withTried(text, key)).toBe(text);
    const outside = text.replace(/<!-- tried:start[\s\S]*?<!-- tried:end -->/g, "");
    expect(outside).not.toMatch(/^\*\*(Not t|T)ried against(?![^\n]*\b(not yet|not tried)\b)/im);
    expect(outside).not.toMatch(/\bwas tried (on|against)\b/i);
  });

  it("lists a trial for each Feed template only through the index", () => {
    expect(index.templates.every((t) => "tried" in t && "hash" in t)).toBe(true);
  });
});
