// The one status of Replies by email (#2186; GLOSSARY: Installation Settings, Mailbox).
import { describe, expect, it } from "vitest";
import type { SectionView } from "@ziffr/core/installation-settings";
import { repliesStanding } from "./replies-standing";

const section = (id: "replies" | "mailbox", working: boolean, sources: string[] = []) =>
  ({ id, working, settings: sources.map((source) => ({ source })) }) as unknown as SectionView;

describe("repliesStanding", () => {
  it("is off with nothing set, and starts at the mailbox", () => {
    expect(repliesStanding(section("replies", false, ["none"]), section("mailbox", false, ["none"]), true)).toEqual({ word: "Off", working: false, way: "mailbox" });
  });
  it("names forwarding where only it is set up", () => {
    expect(repliesStanding(section("replies", true, ["page"]), section("mailbox", false), true)).toEqual({ word: "Working by forwarding", working: true, way: "forward" });
  });
  it("names the mailbox where both are set up, as the mailbox gets the replies", () => {
    expect(repliesStanding(section("replies", true, ["page"]), section("mailbox", true, ["page"]), true)).toEqual({ word: "Working by mailbox", working: true, way: "mailbox" });
  });
  it("calls a mailbox alone working once mail works", () => {
    expect(repliesStanding(section("replies", false), section("mailbox", true, ["page"]), true)).toEqual({ word: "Working by mailbox", working: true, way: "mailbox" });
  });
  it("does not call a mailbox working without mail", () => {
    expect(repliesStanding(section("replies", false), section("mailbox", true, ["page"]), false)).toEqual({ word: "Not working", working: false, way: "mailbox" });
  });
  it("shows the half-filled forwarding first", () => {
    expect(repliesStanding(section("replies", false, ["page"]), section("mailbox", false), true).way).toBe("forward");
  });
});
