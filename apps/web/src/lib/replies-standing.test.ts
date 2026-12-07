// The one status of Replies by email (#2186; GLOSSARY: Installation Settings, Mailbox).
import { describe, expect, it } from "vitest";
import { inboundEnabled } from "@ziffr/core/mail";
import type { SectionView } from "@ziffr/core/installation-settings";
import { repliesStanding } from "./replies-standing";

const section = (id: "replies" | "mailbox", working: boolean, sources: string[] = []) =>
  ({ id, working, settings: sources.map((source) => ({ source })) }) as unknown as SectionView;

describe("repliesStanding", () => {
  it("is off with nothing set, and starts at the mailbox", () => {
    expect(repliesStanding(section("replies", false, ["none"]), section("mailbox", false, ["none"]))).toEqual({ word: "Off", working: false, way: "mailbox" });
  });
  it("names forwarding where only it is set up", () => {
    expect(repliesStanding(section("replies", true, ["page"]), section("mailbox", false))).toEqual({ word: "Working by forwarding", working: true, way: "forward" });
  });
  it("names the mailbox where both are set up, as the mailbox gets the replies", () => {
    expect(repliesStanding(section("replies", true, ["page"]), section("mailbox", true, ["page"]))).toEqual({ word: "Working by mailbox", working: true, way: "mailbox" });
  });
  it("does not call a mailbox alone working", () => {
    expect(repliesStanding(section("replies", false), section("mailbox", true, ["page"]))).toEqual({ word: "Not working", working: false, way: "mailbox" });
  });
  it("shows the half-filled forwarding first", () => {
    expect(repliesStanding(section("replies", false, ["page"]), section("mailbox", false)).way).toBe("forward");
  });
  // The screen's note about a mailbox alone rests on this. When it fails, remove MAILBOX_ALONE_GAP.
  it("rests on the core: a mailbox alone gets no reply address", () => {
    expect(inboundEnabled({ ZIFFR_SMTP_URL: "smtp://mail.example.com:25", ZIFFR_MAIL_FROM: "ziffr@example.com", ZIFFR_SITE_URL: "https://z.example.com", ZIFFR_MAILBOX_ADDRESS: "z@example.com", ZIFFR_MAILBOX_HOST: "imap.example.com", ZIFFR_MAILBOX_USER: "z", ZIFFR_MAILBOX_PASSWORD: "p" })).toBe(false);
  });
});
