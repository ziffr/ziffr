// Places for receiving a fetched file (GLOSSARY: Spreadsheet Source; spec 0147).
import { describe, expect, it } from "vitest";
import { takeUploadPlace, UPLOADS_AT_ONCE } from "./spreadsheet-upload-places";

const owner = (person: string, workspace = person) => ({ personId: person, workspaceId: workspace });

describe("takeUploadPlace", () => {
  it("gives one place per person and Workspace, a few for the process, and each back once released", () => {
    expect(UPLOADS_AT_ONCE).toBe(2);
    const first = takeUploadPlace(owner("a"))!;
    expect([takeUploadPlace(owner("a", "x")), takeUploadPlace(owner("x", "a"))]).toEqual([null, null]);
    const second = takeUploadPlace(owner("b"))!;
    expect(takeUploadPlace(owner("c"))).toBeNull();
    first();
    first();
    const third = takeUploadPlace(owner("c"))!;
    expect(takeUploadPlace(owner("d"))).toBeNull();
    second();
    third();
  });
});
