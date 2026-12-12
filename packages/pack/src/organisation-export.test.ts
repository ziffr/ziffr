// The manifest of an Organisation Export: a good one passes, and hostile ones are refused with words (strict fields, sizes, digests, file names).
import { describe, expect, it } from "vitest";
import { checkOrganisationExportManifest, ORGANISATION_EXPORT_FORMAT } from "./organisation-export.js";

const workspace = (over: Record<string, unknown> = {}) => ({ label: "w1", name: "Sales", file: "01-sales.jsonl.gz", size: 1234, digest: `sha256:${"a".repeat(64)}`, partial: false, counts: { group: 1, theme: 0, person: 2, metric: 3, dashboard: 1, deck: 0, workflow: 0, share: 4 }, leftOut: [], ...over });
const good = (over: Record<string, unknown> = {}) => ({ format: ORGANISATION_EXPORT_FORMAT, exportedAt: "2026-12-12T10:00:00.000Z", organisation: { name: "Acme" }, partial: false, workspaces: [workspace()], ...over });
const problems = (v: unknown) => { const r = checkOrganisationExportManifest(v); return r.ok ? [] : r.problems; };

describe("checkOrganisationExportManifest", () => {
  it("accepts a good manifest, also a partial one that says so", () => {
    expect(checkOrganisationExportManifest(good()).ok).toBe(true);
    const partial = good({ partial: true, workspaces: [workspace({ partial: true, leftOut: [{ what: "Metric", why: "Not shared with you.", count: 2 }] })] });
    expect(checkOrganisationExportManifest(partial).ok).toBe(true);
  });
  it("refuses what is not an object, another format and missing Workspaces", () => {
    expect(problems(null)).toHaveLength(1);
    expect(problems([])).toHaveLength(1);
    expect(problems(good({ format: "ziffr.organisation-export/2" }))[0]).toContain("format");
    expect(problems(good({ workspaces: [] }))[0]).toContain("workspaces");
    expect(problems(good({ workspaces: Array.from({ length: 201 }, (_, i) => workspace({ label: `w${i}`, file: `${String(i).padStart(3, "0")}.jsonl.gz` })) }))[0]).toContain("at most");
  });
  it("refuses a field it does not know, at any level, so a key or a person cannot ride along", () => {
    expect(problems(good({ secret: "x" }))[0]).toContain("secret");
    expect(problems(good({ organisation: { name: "Acme", admins: ["a@b.c"] } }))[0]).toContain("admins");
    expect(problems(good({ workspaces: [workspace({ workspace_key: "k" })] }))[0]).toContain("workspace_key");
    expect(problems(good({ workspaces: [workspace({ counts: { group: 0, theme: 0, person: 0, metric: 0, dashboard: 0, deck: 0, workflow: 0, share: 0, values: 5 } })] }))[0]).toContain("values");
  });
  it("refuses a path or odd file name, a bad digest, a wrong size and doubled labels or files", () => {
    for (const file of ["../x.jsonl.gz", "workspaces/01.jsonl.gz", "01-a.JSONL.gz", "01.jsonl", "/etc/passwd", "01 sales.jsonl.gz"]) expect(problems(good({ workspaces: [workspace({ file })] })).join()).toContain("file");
    expect(problems(good({ workspaces: [workspace({ digest: "sha256:zz" })] })).join()).toContain("digest");
    expect(problems(good({ workspaces: [workspace({ digest: `md5:${"a".repeat(64)}` })] })).join()).toContain("digest");
    for (const size of [0, -1, 1.5, "9", 201 * 1024 * 1024, Number.NaN]) expect(problems(good({ workspaces: [workspace({ size })] })).join()).toContain("size");
    expect(problems(good({ workspaces: [workspace(), workspace({ file: "02.jsonl.gz" })] })).join()).toContain("label");
    expect(problems(good({ workspaces: [workspace(), workspace({ label: "w2" })] })).join()).toContain("file");
  });
  it("refuses control characters and markup in names, long names and bad counts", () => {
    expect(problems(good({ organisation: { name: "Ac\nme" } })).join()).toContain("name");
    expect(problems(good({ workspaces: [workspace({ name: "<script>" })] })).join()).toContain("name");
    expect(problems(good({ organisation: { name: "x".repeat(81) } })).join()).toContain("name");
    expect(problems(good({ workspaces: [workspace({ counts: { group: -1, theme: 0, person: 0, metric: 0, dashboard: 0, deck: 0, workflow: 0, share: 0 } })] })).join()).toContain("counts.group");
    expect(problems(good({ workspaces: [workspace({ leftOut: Array.from({ length: 51 }, () => ({ what: "a", why: "b", count: 1 })) })] })).join()).toContain("leftOut");
  });
  it("refuses a manifest whose partial flags do not agree with what is left out", () => {
    expect(problems(good({ workspaces: [workspace({ leftOut: [{ what: "Metric", why: "x", count: 1 }] })] })).join()).toContain("partial");
    expect(problems(good({ partial: true })).join()).toContain("partial");
    expect(problems(good({ workspaces: [workspace({ partial: true })] })).join()).toContain("partial");
  });
  it("never throws on odd input", () => {
    for (const v of [undefined, 1, "x", { workspaces: "x" }, { workspaces: [null] }, { workspaces: [{ counts: 1, leftOut: 1 }] }]) expect(() => checkOrganisationExportManifest(v)).not.toThrow();
  });
});

describe("the manifest an export writes", () => {
  it("accepts a file name of one number alone and of four short words, and a left-out kind with a fixed reason", () => {
    expect(checkOrganisationExportManifest(good({ workspaces: [workspace({ file: "01.jsonl.gz" }), workspace({ label: "w2", file: "02-a-b-c-d.jsonl.gz", partial: true, leftOut: [{ what: "Tag", why: "Left out of this file; the Workspace Export page of that Workspace says which and why.", count: 3 }] })], partial: true })).ok).toBe(true);
  });
});
