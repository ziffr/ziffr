// The words of a Channel Test (spec 0129): plain, per channel, in English and German, and the row for each state.
import { describe, expect, it } from "vitest";
import { CHANNEL_TEST_CHANNELS, channelRowWords, channelTestText, isChannelTestChannel } from "./channel-test-words";

describe("channel test words", () => {
  it("knows only the five channels", () => {
    expect(CHANNEL_TEST_CHANNELS).toEqual(["email", "slack", "telegram", "teams", "whatsapp"]);
    expect(isChannelTestChannel("sms")).toBe(false);
    expect(isChannelTestChannel(undefined)).toBe(false);
  });

  it.each(CHANNEL_TEST_CHANNELS)("asks for a reply on %s in both languages, with no web address", (channel) => {
    for (const language of ["en", "de"] as const) {
      const text = channelTestText(channel, { firstName: "Ann", workspaceName: "Acme", language });
      expect(text).toContain("Ann");
      expect(text).not.toMatch(/https?:/);
    }
  });

  it("tells Slack people to reply in the thread", () => {
    expect(channelTestText("slack", { firstName: "Ann", workspaceName: "Acme", language: "en" })).toContain("Please reply in the thread of this message");
    expect(channelRowWords("waiting", { channel: "slack", address: null, when: "09:41" }).line).toContain("Reply in the thread");
  });

  it("names the address in the row of an email that was answered from another one", () => {
    expect(channelRowWords("wrong_sender", { channel: "email", address: "ann@example.test", when: "" }).line).toContain("Reply from ann@example.test.");
    expect(channelRowWords("works", { channel: "email", address: null, when: "today, 09:43" })).toMatchObject({ pill: "Works", button: "Test again" });
    expect(channelRowWords("none", { channel: "teams", address: null, when: "" }).button).toBe("Send a test message");
  });
});
