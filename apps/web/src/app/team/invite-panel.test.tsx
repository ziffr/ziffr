// @vitest-environment happy-dom
// The Invite panel explains the chosen role in one sentence that follows the dropdown, and the link button follows it too.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WORKSPACE_ROLE_ORDER, WORKSPACE_ROLE_WORDS } from "@ziffr/core/role-words";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("./team-store", () => ({ useTeamData: () => ({ canEdit: true, isOwner: true, trial: false, contacts: [], joinDomain: null, myDomain: null, mailOn: false }) }));
vi.mock("@/app/team-actions", () => ({ changeRole: vi.fn(), createInviteLink: vi.fn(), deleteGroup: vi.fn(), inviteMember: vi.fn(), removeMemberWithHandover: vi.fn(), renameGroup: vi.fn(), setDomainJoining: vi.fn(), setMember: vi.fn(), transferOwnership: vi.fn() }));
vi.mock("@/app/act/action-link-actions", () => ({ allowLinksAgainFor: vi.fn() }));
vi.mock("@/components/invite-lock", () => ({ InviteLock: () => null, useInviteGate: () => ({ closed: false, look: vi.fn() }) }));
vi.mock("@/components/help-panel", () => ({ HelpTopicLink: ({ children }: { children: React.ReactNode }) => <button type="button">{children}</button> }));
vi.mock("@/components/slide-over-host", () => ({ useSlideOver: () => ({ open: vi.fn(), close: vi.fn() }) }));
vi.mock("@/components/confirm-dialog", () => ({ useConfirm: () => vi.fn() }));
vi.mock("./screen", () => ({ AwayDates: () => null }));
import { InvitePanel } from "./team-panels";

afterEach(() => { document.body.innerHTML = ""; });

describe("InvitePanel role sentence", () => {
  it("shows each role's sentence when it is chosen, with the help link and a matching link button", async () => {
    const host = document.createElement("div"); document.body.append(host);
    await act(async () => { createRoot(host).render(<InvitePanel />); });
    const select = host.querySelector("select")!;
    const line = () => host.querySelector("[data-testid=role-line]")!.textContent!;
    expect(line()).toContain("What can each role do?");
    for (const role of WORKSPACE_ROLE_ORDER) {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, role);
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
      expect(line()).toContain(WORKSPACE_ROLE_WORDS[role].line);
    }
    // The last role tried is Guest, which has its own link; Admin has none (a link makes only Members and Guests).
    expect(host.textContent).toContain("Link for Guests");
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, "admin"); select.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(host.textContent).not.toContain("Link for");
  });
});
