// Where the Where used tab may be drawn (docker/README.md, "Many people at the same time"): its pace is kept in the memory
// of `app`, so a process that only draws pages never asks for it, whatever address brought the request there.
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import type { Actor } from "@ziffr/core/actor";

const { metricFlow } = vi.hoisted(() => ({ metricFlow: vi.fn(() => new Promise(() => {})) }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: () => ({ get: () => undefined }) }));
vi.mock("@ziffr/core/metric-flow", () => ({ metricFlow, mayAskStructure: vi.fn() }));
vi.mock("@/lib/data", () => ({ getNumberStyle: vi.fn() }));
vi.mock("./where-used-chart", () => ({ LeftOut: () => null, WhereUsedChart: () => null }));
vi.mock("./where-used-structure", () => ({ WhereUsedStructure: () => null }));

import { WhereUsedTab } from "./where-used-tab";

const actor: Actor = { personId: "p", workspaceId: "w", role: "owner" };
const draw = (open: string) => renderToStaticMarkup(<WhereUsedTab open={open} actor={actor} metricId={1} slug="revenue" />);

afterEach(() => { vi.unstubAllEnvs(); metricFlow.mockClear(); });

test("a process that only draws pages does not ask for it, and says what to do", () => {
  vi.stubEnv("ZIFFR_PAGES_ONLY", "1");
  expect(draw("where-used")).toContain("Reload the page");
  expect(metricFlow).not.toHaveBeenCalled();
  expect(draw("history")).toBe("");
});

test("the app does", () => {
  vi.stubEnv("ZIFFR_PAGES_ONLY", "");
  expect(draw("where-used")).not.toContain("Reload the page");
});
