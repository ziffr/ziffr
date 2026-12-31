// The Webhooks card (GLOSSARY: Webhook) writes its limits in the Workspace's Number Style, never the machine's locale,
// so the server's HTML and the browser's agree.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Webhooks } from "./webhooks";

vi.mock("@/app/webhook-actions", () => ({}));

describe("Webhooks card", () => {
  it("groups the daily limit by the Number Style", () => {
    const html = renderToStaticMarkup(<Webhooks webhooks={[]} logs={{}} limits={{ most: 5, days: 30, perDay: 10000, sentToday: 0, trial: false, numberStyle: "1.234,5" }} />);
    expect(html).toContain("10.000");
  });
});
