// What the server answers a browser that asks to download a deck (spec 0069; GLOSSARY: Deck, Audit Log): only the
// drawing of what `readDeck` answered this person, and the download noted. The core's own checks have database tests.
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Forbidden } from "@ziffr/core/actor";

import { readDeckForFile } from "./deck-file-actions";

const calls = vi.hoisted(() => ({
  on: true,
  actor: { workspaceId: 1, personId: "p" },
  read: vi.fn(),
  draw: vi.fn(),
  record: vi.fn(),
}));
vi.mock("@ziffr/core/made-decks-on", () => ({
  get MADE_DECKS_ON() {
    return calls.on;
  },
}));
vi.mock("@ziffr/core/deck-read", () => ({ readDeck: calls.read }));
vi.mock("@ziffr/core/audit-log", () => ({ recordDeckExport: calls.record }));
vi.mock("@/decks/slides/made-drawing", () => ({ drawMadeDeckFile: calls.draw }));
vi.mock("@/lib/data", () => ({ getToday: async () => "2026-11-30" }));
vi.mock("@/lib/viewer", () => ({ currentActor: async () => calls.actor }));
vi.mock("@/lib/sign-in", () => ({ SITE_URL: "https://ziffr.example.com" }));

const read = { deck: { name: "Review" } };

beforeEach(() => {
  vi.resetAllMocks();
  calls.on = true;
  calls.read.mockResolvedValue(read);
  calls.draw.mockReturnValue({ slides: [] });
});

describe("the download of a made deck", () => {
  it.each([
    ["powerpoint", "office"],
    ["google", "google"],
    ["plain", "office"],
  ] as const)("draws the %s file from this person's answer and notes it in the Audit Log", async (kind, fonts) => {
    expect(await readDeckForFile(7, kind)).toEqual({ name: "Review", drawing: { slides: [] }, address: "https://ziffr.example.com" });
    expect(calls.read).toHaveBeenCalledWith(calls.actor, 7, { forFile: true });
    expect(calls.draw).toHaveBeenCalledWith(read, "2026-11-30", { fonts, address: "https://ziffr.example.com", plain: kind === "plain" });
    expect(calls.record).toHaveBeenCalledExactlyOnceWith(calls.actor, 7, "pptx");
  });

  it("answers nothing and notes nothing for a deck this person may not open", async () => {
    calls.read.mockRejectedValue(new Forbidden());
    expect(await readDeckForFile(7, "powerpoint")).toHaveProperty("error");
    expect(calls.record).not.toHaveBeenCalled();
  });

  it("sends no drawing when the download cannot be noted", async () => {
    calls.record.mockRejectedValue(new Forbidden());
    expect(await readDeckForFile(7, "powerpoint")).toEqual({ error: expect.any(String) });
  });

  it("refuses another kind, an id that is no number, and everyone while made decks are off", async () => {
    expect(await readDeckForFile(7, "pdf" as never)).toHaveProperty("error");
    expect(await readDeckForFile("7" as never, "powerpoint")).toHaveProperty("error");
    expect(await readDeckForFile(1.5, "google")).toHaveProperty("error");
    calls.on = false;
    expect(await readDeckForFile(7, "powerpoint")).toHaveProperty("error");
    expect(calls.read).not.toHaveBeenCalled();
    expect(calls.record).not.toHaveBeenCalled();
  });
});
