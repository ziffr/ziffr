// The shown code of a Feed Proposal (GLOSSARY: Feed Proposal) warns that it is not for the assistant.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FeedCodeShown } from "./feed-proposal-buttons";

vi.mock("@/app/feed-proposal-actions", () => ({}));

describe("FeedCodeShown", () => {
  it("warns beside the code", () => {
    const html = renderToStaticMarkup(<FeedCodeShown code={{ code: "AAAAA-BBBBB", redirect: null, minutes: 10 }} />);
    expect(html).toContain("AAAAA-BBBBB");
    expect(html).toContain("Never give this code to your assistant or paste it into a chat.");
  });
});
