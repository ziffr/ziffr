// The way out of First Steps (spec 0067): Home for someone with a Workspace, Sign out only where there is nowhere to go.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Shell } from "./shell";

vi.mock("@/app/auth-actions", () => ({ signOut: vi.fn() }));

const page = (made: boolean, home: boolean) => renderToStaticMarkup(
  <Shell screen="who" answers={{ name: "" } as never} made={made} home={home} onBack={null} onStartOver={() => {}} onSignOut={() => {}} onLater={() => {}}>x</Shell>,
);

describe("the way out of First Steps", () => {
  it("is Sign out while the person has no Workspace", () => {
    expect(page(false, false)).toContain("Sign out");
    expect(page(false, false)).not.toContain("Back to Home");
  });

  it("is Home for someone who starts one more Workspace", () => {
    expect(page(false, true)).toContain("Back to Home");
    expect(page(false, true)).not.toContain("Sign out");
  });

  it("counts no step on a phone, as the set-up after a set counts its own", () => {
    expect(page(false, false)).not.toMatch(/Step \d+ of/);
  });

  it("is Finish later once the Workspace is made", () => {
    expect(page(true, true)).toContain("Finish later");
    expect(page(true, true)).not.toContain("Back to Home");
  });
});
