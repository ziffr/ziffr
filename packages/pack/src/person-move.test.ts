import { describe, expect, it } from "vitest";
import { checkPersonMove, PERSON_MOVE_LIMITS, writePersonMove, type PersonMoveBody } from "./person-move.js";

const body: PersonMoveBody = {
  kind: "person",
  workspaces: [{ name: "Acme", role: "member", deliveryPreferences: [{ kind: "reminder", ways: ["email"] }], alerts: [{ metric: "Revenue", kind: "below", level: "100", delivery: "usual", includeUnapproved: false }], personalWebhooks: ["My webhook"], starterKitDrafts: [{ name: "Draft", version: "1.0.0" }] }],
  leftOut: [{ what: "Sign-in methods", count: 0 }],
};
const header = { ziffr: "0.26.0", exportedAt: "2026-12-12T10:00:00.000Z" };
const file = () => writePersonMove(body, header);
const problem = (r: ReturnType<typeof checkPersonMove>) => (r.ok ? "" : r.problems.map((p) => p.message).join("|"));
/** A file whose digest is right for an edited second line, so the schema (not the digest) is what refuses it. */
const resealed = (edit: (b: Record<string, unknown>) => void) => {
  const b = structuredClone(body) as unknown as Record<string, unknown>;
  edit(b);
  return writePersonMove(b as unknown as PersonMoveBody, header);
};

describe("Person Move file", () => {
  it("round-trips and keeps the digest", () => {
    const r = checkPersonMove(file());
    expect(r.ok && r.body).toEqual(body);
    expect(checkPersonMove(new TextEncoder().encode(file())).ok).toBe(true);
  });
  it("refuses a changed second line, a cut-off file and a missing digest", () => {
    expect(problem(checkPersonMove(file().replace("Revenue", "Profit")))).toContain("digest");
    expect(problem(checkPersonMove(file().slice(0, -30)))).not.toBe("");
    const [h, b] = file().split("\n");
    expect(problem(checkPersonMove(`${JSON.stringify({ ...JSON.parse(h), digest: undefined })}\n${b}\n`))).toContain("no digest");
  });
  it("refuses an unknown protection, another format and a file that is too big", () => {
    const [h, b] = file().split("\n");
    expect(problem(checkPersonMove(`${JSON.stringify({ ...JSON.parse(h), protection: "passphrase-1" })}\n${b}\n`))).toContain("does not know");
    expect(problem(checkPersonMove(`${JSON.stringify({ ...JSON.parse(h), format: "ziffr.workspace-export/4" })}\n${b}\n`))).toContain("not a ziffr.person-move/1");
    expect(problem(checkPersonMove("x".repeat(PERSON_MOVE_LIMITS.fileBytes + 1)))).toContain("larger");
    expect(problem(checkPersonMove(new Uint8Array([0xff, 0xfe, 0x0a])))).toContain("UTF-8");
  });
  it("refuses a field the format does not name, whatever it is called", () => {
    for (const key of ["token", "secret", "email", "phone", "url", "key"]) {
      expect(problem(checkPersonMove(resealed((b) => { (b.workspaces as Record<string, unknown>[])[0]![key] = "x"; })))).not.toBe("");
    }
    expect(problem(checkPersonMove(resealed((b) => { (b.workspaces as { personalWebhooks: unknown[] }[])[0]!.personalWebhooks = [{ name: "x", url: "https://evil.example/hook" }]; })))).not.toBe("");
  });
  it("refuses wrong shapes, control characters, addresses in a level and duplicate Workspaces", () => {
    expect(problem(checkPersonMove(resealed((b) => { (b.workspaces as { alerts: { level: string }[] }[])[0]!.alerts[0]!.level = "1; drop table"; })))).not.toBe("");
    expect(problem(checkPersonMove(resealed((b) => { (b.workspaces as { name: string }[])[0]!.name = "A‮b"; })))).not.toBe("");
    expect(problem(checkPersonMove(resealed((b) => { b.workspaces = [...(b.workspaces as unknown[]), ...(b.workspaces as unknown[])]; })))).toContain("same name");
    expect(problem(checkPersonMove(resealed((b) => { b.workspaces = "x"; })))).not.toBe("");
    expect(problem(checkPersonMove(`${file()}{"kind":"person"}\n`))).toContain("exactly two lines");
  });
  it("refuses a file too deep or with too many Workspaces", () => {
    const many = Array.from({ length: PERSON_MOVE_LIMITS.workspaces + 1 }, (_, i) => ({ ...body.workspaces[0]!, name: `W${i}` }));
    expect(problem(checkPersonMove(writePersonMove({ ...body, workspaces: many }, header)))).not.toBe("");
    const [h] = file().split("\n");
    expect(problem(checkPersonMove(`${h}\n${"[".repeat(50)}${"]".repeat(50)}\n`))).not.toBe("");
  });
});
