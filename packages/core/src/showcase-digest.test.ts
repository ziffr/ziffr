// The Showcase Runner's digest (GLOSSARY: Showcase, Showcase File): what makes a later `apply` rebuild a Workspace. Pure:
// the same file on a later day of the same periods has the same digest, though moments still in the future are held at that
// day in what is built; a change in the file's history changes it.
import { describe, expect, it } from "vitest";
import { checkShowcase } from "@ziffr/showcase";
import { compileWorkspace } from "./showcase-compile";
import { digestOf } from "./showcase-runner";

const fileWith = (askedDaysAfterEnd: number) => {
  const person = (id: string, role: string) => ({ id, name: id.toUpperCase(), email: `${id}@digest.invalid`, role });
  const checked = checkShowcase({
    format: "ziffr.showcase/1",
    organisation: { name: "Digest Test" },
    workspaces: [{
      slug: "digest", name: "Digest", timeZone: "UTC", people: [person("ana", "admin"), person("bo", "member")],
      metrics: [{ id: "sales", name: "Sales", aggregation: "sum", values: [1, 2, 3], submittedBy: "bo", owner: "ana" }],
      history: { prompts: [{ metric: "sales", person: "bo", periodsAgo: 0, askedDaysAfterEnd, answeredAfterDays: 1 }] },
    }],
  });
  if (!checked.ok) throw new Error(JSON.stringify(checked.mistakes));
  return checked.expanded!;
};
const built = (day: string, asked = 1) => {
  const file = fileWith(asked);
  return compileWorkspace(file, file.workspaces[0]!, { now: new Date(`${day}T05:00:00Z`), readFile: () => undefined });
};

describe("digestOf", () => {
  it("is the same on a later day, though the held moments are not", () => {
    const [first, later] = [built("2026-12-09"), built("2026-12-20")];
    expect(first.history.prompts[0]!.askedAt).toBe("2026-12-09T00:00:00.000Z");
    expect(later.history.prompts[0]!.askedAt).toBe("2026-12-20T00:00:00.000Z");
    expect(digestOf(later, false, [])).toBe(digestOf(first, false, []));
  });

  it("changes when the file's history changes, held or not", () => {
    expect(digestOf(built("2026-12-09", 2), false, [])).not.toBe(digestOf(built("2026-12-09", 1), false, []));
  });
});
