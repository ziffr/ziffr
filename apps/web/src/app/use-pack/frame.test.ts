// What the guided Pack set-up must keep inside the app frame (specs 0068 and 0093; GLOSSARY: Pack, Practice Workspace,
// Trial Workspace): no frame of its own, so the trial-ended screen, banners and Practice bar are the app's, and an
// ended trial never reaches the questions.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const sources = readdirSync(HERE, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !f.includes(".test."));

describe("Use this pack in the app frame", () => {
  it("adds no main landmark inside the app's", () => {
    expect(sources.length).toBeGreaterThan(5);
    expect(sources.filter((f) => /<main\b/.test(readFileSync(`${HERE}${f}`, "utf8")))).toEqual([]);
  });

  it.each([["[ref]/page.tsx", "startScreen(actor, ref)"], ["[ref]/[task]/page.tsx", "READ[way]("]])("sends an ended trial Home from %s before anything of the Pack is read", (file, read) => {
    const page = readFileSync(`${HERE}${file}`, "utf8");
    const ended = page.indexOf('if (await trialEnded(actor.workspaceId)) redirect("/");');
    expect(ended).toBeGreaterThan(0);
    expect(ended).toBeLessThan(page.indexOf(read));
  });
});
