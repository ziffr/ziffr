// The Scheduled Export list and run history (GLOSSARY: Scheduled Export, Export Run; spec 0132): the never-fetched warning
// renders, and files past their time are not said to be kept.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./gate", () => ({ exportsGate: async () => ({ refused: null, actor: {}, rules: { push: true, why: null } }) }));
vi.mock("@ziffr/core/scheduled-exports", () => ({
  SCHEDULED_EXPORTS_PER_WORKSPACE: 10,
  listScheduledExports: async () => [{ id: "e1", name: "Warehouse", format: "csv", timeZone: "UTC", schedule: { every: "day", time: "06:00" } }],
}));
vi.mock("@ziffr/core/export-runs", () => ({
  listExportRuns: async () => [],
  listUnfetchedExports: async () => [{ exportId: "e1", number: 3, expiredAt: "2026-10-01T06:00:00Z" }],
}));
vi.mock("@ziffr/core/feed-schedule-rules", () => ({ scheduleSentence: () => "Every day" }));
vi.mock("../../rows", () => ({
  count: (n: number, word: string) => `${n} ${word}`,
  HowTo: () => null,
  Row: () => null,
  Rows: () => null,
  SubPage: ({ children }: { children: React.ReactNode }) => children,
}));

describe("Scheduled Export pages", () => {
  it("warns when nobody fetches", async () => {
    const Page = (await import("./page")).default;
    expect(renderToStaticMarkup(await Page())).toContain("Warehouse: Run 3 was not fetched in full");
  });

  it("does not say files past their time are kept", async () => {
    const { Runs } = await import("./runs");
    const run = { id: "r", number: 1, status: "ready", createdAt: "2026-01-01T00:00:00Z", expiresAt: "2026-01-02T00:00:00Z", filesDeletedAt: null, filesDeletedReason: null, fetchedAt: null, push: null, reason: null, size: 1, rows: 1, metrics: 1, leftOut: 0, trigger: "now" };
    const html = renderToStaticMarkup(<Runs runs={[run] as never} timeZone="UTC" />);
    expect(html).toContain("Files deleted: their time was up.");
    expect(html).not.toContain("Files kept until");
  });
});
