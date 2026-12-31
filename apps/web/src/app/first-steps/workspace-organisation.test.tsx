// @vitest-environment node
// First Steps, "Your Workspace": the Organisation question with no, one or two choices (GLOSSARY: Organisation, Workspace).
// The core decides which Organisations are possible; the form shows names only and asks only where there is a real choice.
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/action-error", () => ({ isActionError: () => false, UNEXPECTED: "x" }));
vi.mock("next/navigation", () => ({ unstable_rethrow() {} }));
vi.mock("./actions", () => ({ makeWorkspace: async () => ({ saved: true }), saveAbout: async () => ({ saved: true }), saveAnswers: async () => ({}) }));
vi.mock("@/app/welcome/ask", () => ({ AskToJoin: () => null }));
vi.mock("@/components/phone-menu", () => ({ PhoneAwareLink: () => null }));
import { NO_ANSWERS } from "@ziffr/core/first-steps-screens";
import type { NewWorkspacePlacement } from "@ziffr/core/new-workspace-placement";
import { WorkspaceScreen } from "./screens/workspace";
import type { FirstStepsContext } from "./screens/types";

const html = (placement: NewWorkspacePlacement) => {
  const context: FirstStepsContext = { personId: "p", personName: "Anna Berg", workspace: null, clean: null, joinable: [], offer: null, placement, hasWorkspace: false, importOffered: false, unsaved: false };
  return renderToStaticMarkup(<WorkspaceScreen context={context} answers={NO_ANSWERS} update={() => {}} about={{ name: "Anna Berg", company: "", area: "", industry: "" }} updateAbout={() => {}} go={() => {}} leave={() => {}} />);
};

describe("the Organisation question on Your Workspace", () => {
  it("asks nothing when no choice is left: one Organisation is named and used", () => {
    const h = html({ kind: "one", organisation: { id: "o1", name: "Acme" } });
    expect(h).not.toContain("Which Organisation?");
    expect(h.replaceAll("<!-- -->", "")).toContain("In Acme.");
  });
  it("asks nothing for a new Organisation", () => {
    expect(html({ kind: "new", name: "Anna's Organisation" })).not.toContain("Which Organisation?");
  });
  it("asks with two choices, by name only and without counts", () => {
    const h = html({ kind: "pick", preselected: "o1", organisations: [{ id: "o1", name: "Acme" }, { id: "o2", name: "Beta" }] });
    expect(h).toContain("Which Organisation?");
    expect(h).toContain(">Acme</option>");
    expect(h).toContain(">Beta</option>");
    expect(h).not.toMatch(/\d+ Workspaces?\)/);
  });
});
