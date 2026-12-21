import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PracticeChatNotice } from "./practice-chat-notice";

describe("PracticeChatNotice", () => {
  it("says where messages come from, how a typed number is placed and what Slack refuses", () => {
    const html = renderToStaticMarkup(<PracticeChatNotice />);
    expect(html).toContain("come from the practice data");
    expect(html).toContain("send /workspace and choose one");
    expect(html).toContain("unless only one of them has Quick add switched on");
    expect(html).toContain("cannot be connected here too");
  });
});
