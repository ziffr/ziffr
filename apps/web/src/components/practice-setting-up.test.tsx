// The Practice Workspace that is still being made: its words in the profile section, First Steps and the Workspace list.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/app/showcase/actions", () => ({ switchShowcaseViewer: async () => {} }));
vi.mock("@/app/connector-actions", () => ({ sendPracticeSample: async () => {}, showPracticeMe: async () => {}, showPracticeMeInOwn: async () => {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/app/auth-actions", () => ({ switchWorkspace: async () => {}, signOut: async () => {} }));
vi.mock("@/app/installation-actions", () => ({ deletePracticeWorkspace: async () => {}, makePracticeWorkspace: async () => {}, startOverPracticeWorkspace: async () => {} }));

import { PracticeLine } from "@/app/first-steps/practice-line";
import { PracticeWorkspaceSection } from "@/app/installation/practice-workspace";
import { PracticeMakingRow } from "@/components/nav-parts";

const state = (ready: boolean, stale = false) => ({ refused: null, demoEndsOn: null, workspace: { id: "p1", madeAt: "2026-12-21T10:00:00Z", ready, stale } });

describe("the profile section while the Practice Workspace is being made", () => {
  it("says so with a spinner and offers neither Open it, Start over nor Delete", () => {
    const html = renderToStaticMarkup(<PracticeWorkspaceSection state={state(false)} app={null} />);
    expect(html).toContain("Your Practice Workspace is being set up. This takes a few moments; you can wait here.");
    expect(html).toContain("animate-spin");
    expect(html).not.toContain("Open it");
    expect(html).not.toContain("Start over");
    expect(html).not.toContain(">Delete<");
  });

  it("offers Start over and Delete once it has taken too long", () => {
    const html = renderToStaticMarkup(<PracticeWorkspaceSection state={state(false, true)} app={null} />);
    expect(html).toContain("you can start it over");
    expect(html).toContain("Start over");
    expect(html).not.toContain("Open it");
  });

  it("shows Open it, Start over and Delete when ready", () => {
    const html = renderToStaticMarkup(<PracticeWorkspaceSection state={state(true)} app={null} />);
    expect(html).toContain("Open it");
    expect(html).toContain("Start over");
    expect(html).not.toContain("being set up");
  });
});

describe("the Workspace list entry", () => {
  it("names the Practice Workspace, says it is being set up and cannot be chosen", () => {
    const html = renderToStaticMarkup(<PracticeMakingRow />);
    expect(html).toContain("Practice Workspace");
    expect(html).toContain("Being set up, a few moments");
    expect(html).toContain("animate-spin");
    expect(html).toContain("disabled");
  });
});

describe("the line in First Steps", () => {
  it("opens a ready Practice Workspace", () => {
    expect(renderToStaticMarkup(<PracticeLine practice={{ id: "p1", ready: true }} />)).toContain("Try Ziffr first in your Practice Workspace");
  });
  it("says it is being set up while it is not ready", () => {
    const html = renderToStaticMarkup(<PracticeLine practice={{ id: "p1", ready: false }} />);
    expect(html).toContain("being set up");
    expect(html).not.toContain("Try Ziffr first");
  });
});
