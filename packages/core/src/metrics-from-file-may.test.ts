// Who is offered the Metric File page (GLOSSARY: Metric File; spec 0115): an Owner or Admin as a person, nobody else.
import { describe, expect, it } from "vitest";
import type { Actor } from "./actor";
import { mayUseMetricFile } from "./metrics-from-file-may";

const as = (over: Record<string, unknown>) => ({ personId: "p", workspaceId: 1, role: "owner", ...over }) as unknown as Actor;

describe("mayUseMetricFile", () => {
  it("is yes for an Owner and an Admin", () => {
    expect(mayUseMetricFile(as({ role: "owner" }))).toBe(true);
    expect(mayUseMetricFile(as({ role: "admin" }))).toBe(true);
  });
  it("is no for a Member, a Guest, an Access Key and no person", () => {
    expect(mayUseMetricFile(as({ role: "member" }))).toBe(false);
    expect(mayUseMetricFile(as({ role: "guest" }))).toBe(false);
    expect(mayUseMetricFile(as({ key: true }))).toBe(false);
    expect(mayUseMetricFile(as({ viaKey: true }))).toBe(false);
    expect(mayUseMetricFile(as({ personId: null }))).toBe(false);
  });
});
