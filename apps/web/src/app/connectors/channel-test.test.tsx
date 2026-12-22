// @vitest-environment node
// The Channel Test on a channel's row (spec 0129; GLOSSARY: Channel Test): each state shows the words of the approved mock-up,
// a channel that is not set up has a disabled button, and a waiting test is the only one the row asks about again.
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }) }));
vi.mock("sonner", () => ({ toast: { success() {}, error() {} } }));
vi.mock("@/app/connector-actions", () => ({ startChannelTest: async () => ({}), channelTestStatus: async () => [] }));
import type { ChannelTestRow } from "@ziffr/core/channel-test";
import { ChannelTest } from "./channel-test";

const row = (state: ChannelTestRow["state"], over: Partial<ChannelTestRow> = {}): ChannelTestRow =>
  ({ channel: "email", state, address: "ann@example.com", sentAt: new Date().toISOString(), repliedAt: null, ...over }) as ChannelTestRow;
const html = (r: ChannelTestRow | null, connected = true) => renderToStaticMarkup(<ChannelTest channel="email" connected={connected} row={r} />);

describe("ChannelTest", () => {
  it("offers the first test", () => {
    const h = html(null);
    expect(h).toContain("Not tested");
    expect(h).toContain("Send a test message");
    expect(h).toContain('data-state="none"');
  });
  it("waits for the reply and says where it was sent", () => {
    const h = html(row("waiting"));
    expect(h).toContain("Waiting for your reply");
    expect(h).toContain("ann@example.com");
    expect(h).toContain("Send again");
  });
  it("shows the check mark when it works", () => {
    const h = html(row("works", { repliedAt: new Date().toISOString() }));
    expect(h).toContain("Works");
    expect(h).toContain("Test again");
  });
  it("says a reply from another address was not counted", () => {
    const h = html(row("wrong_sender"));
    expect(h).toContain("Reply not counted");
    expect(h).toContain("Reply from ann@example.com");
  });
  it("says a reply that could not be verified was not counted", () => {
    expect(html(row("unverified"))).toContain("Reply not verified");
  });
  it("disables the button for a channel that is not set up", () => {
    const h = html(null, false);
    expect(h).toContain("Not set up");
    expect(h).toContain("Available once the channel is connected.");
    expect(h).toMatch(/<button[^>]*disabled/);
  });
});
