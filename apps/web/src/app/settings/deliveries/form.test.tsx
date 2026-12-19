// Your channels (GLOSSARY: Delivery Preference): the choice applies in all Workspaces, a Workspace may differ, and a way
// not connected in this Workspace is said so under the setting.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/app/connector-actions", () => ({ setPreference: vi.fn() }));

import { SendChoices } from "./form";
import { notConnectedHere } from "./channels";

const all = (connector: string) => ["question", "task", "reminder", "update"].map((kind) => ({ kind, connector }));
const base = { viewer: "me", team: [], usable: ["email" as const], workspaceName: "Attio" };

describe("Send everything to", () => {
  it("says the choice applies in all Workspaces, and shows the Workspace only in the section that differs", () => {
    const html = renderToStaticMarkup(<SendChoices {...base} account={all("email")} mine={[]} />);
    expect(html).toContain("Send everything to");
    expect(html).toContain("Different in Attio");
    expect(html).toContain("Leave it as it is to use your usual choice in Attio.");
    expect(html).not.toContain("Use my usual choice here");
  });
  it("offers to go back to the usual choice where an override exists, opened", () => {
    const html = renderToStaticMarkup(<SendChoices {...base} account={all("email")} mine={[{ kind: "task", connector: "email" }]} />);
    expect(html).toContain("Use my usual choice here");
    expect(html).toContain("My usual choice (Email)");
  });
  it("has no Workspace section in the demo", () => {
    expect(renderToStaticMarkup(<SendChoices {...base} account={all("email")} mine={[]} differs={false} />)).not.toContain("Different in");
  });
  it("says where messages go when a way is not connected in this Workspace", () => {
    const html = renderToStaticMarkup(<SendChoices {...base} account={all("slack")} mine={[]} />);
    expect(html).toContain("In Attio Slack is not connected yet, so messages go by email there.");
    expect(html).toContain("Slack (not connected here)");
  });
});

describe("notConnectedHere", () => {
  it("is empty when every chosen way works here, names the team default where there is one", () => {
    expect(notConnectedHere(all("email"), ["email"], "Attio", false)).toBeNull();
    expect(notConnectedHere([...all("slack"), ...all("telegram")], ["email"], "Attio", true)).toBe("In Attio Slack and Telegram are not connected yet, so messages go by the team’s choice or email there.");
  });
});
