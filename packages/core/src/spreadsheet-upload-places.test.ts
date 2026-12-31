// Places for receiving a fetched file (GLOSSARY: Spreadsheet Source; spec 0147).
import { describe, expect, it, vi } from "vitest";
import { HELD_MILLISECONDS_AN_HOUR, takeUploadPlace, UPLOADS_AT_ONCE } from "./spreadsheet-upload-places";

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

  it("turns a person away who has held places for long this hour, and not the others", () => {
    vi.useFakeTimers();
    const slow = takeUploadPlace(owner("slow"))!;
    vi.advanceTimersByTime(HELD_MILLISECONDS_AN_HOUR);
    slow();
    expect(takeUploadPlace(owner("slow"))).toBeNull();
    takeUploadPlace(owner("other"))!();
    vi.advanceTimersByTime(60 * 60_000);
    takeUploadPlace(owner("slow"))!();
    vi.useRealTimers();
  });
});
