// The Delete account menu item's reason (issue 2946 part 1): enabled with no Workspace, off with the one line otherwise.
import { describe, expect, it } from "vitest";
import { deleteAccountReason } from "./delete-account-reason";

const none = { owner: 0, admin: 0, member: 0, guest: 0 };

describe("deleteAccountReason", () => {
  it("offers the item when the person is in no Workspace", () => {
    expect(deleteAccountReason(none)).toBeNull();
    expect(deleteAccountReason(undefined)).toBeNull();
  });
  it("turns it off with the one-line reason for any Role", () => {
    for (const role of ["owner", "admin", "member", "guest"] as const) {
      expect(deleteAccountReason({ ...none, [role]: 1 })).toBe(
        'This person is in a Workspace. Remove them from it first or use "Delete account and its Workspaces" (coming).',
      );
    }
  });
});
