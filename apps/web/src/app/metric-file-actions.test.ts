// What the server answers a browser that sends a Metric File (spec 0115; GLOSSARY: Metric File): a non-string or an oversize
// text is refused before the core is called, a person who may not is told so in plain words, and only the core's own calls run.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Forbidden } from "@ziffr/core/actor";
import { createMetricsFromMetricFile, previewMetricFile } from "./metric-file-actions";

const calls = vi.hoisted(() => ({ actor: { workspaceId: 1, personId: "p", role: "member" }, preview: vi.fn(), run: vi.fn() }));
vi.mock("@ziffr/core/metrics-from-file-run", () => ({ previewMetricsFromFile: calls.preview, createMetricsFromFile: calls.run }));
vi.mock("@/lib/viewer", () => ({ currentActor: async () => calls.actor }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

beforeEach(() => { vi.resetAllMocks(); });

describe("the Metric File actions", () => {
  it("refuses a file that is too large before the core is called", async () => {
    const big = "a".repeat(256 * 1024 + 1);
    expect(await previewMetricFile(big)).toEqual({ error: "That file is larger than 256 KB. Split it into smaller files." });
    expect(await createMetricsFromMetricFile(big, "k")).toEqual({ error: "That file is larger than 256 KB. Split it into smaller files." });
    expect(calls.preview).not.toHaveBeenCalled();
    expect(calls.run).not.toHaveBeenCalled();
  });

  it("counts bytes, not characters", async () => {
    const wide = "é".repeat(140 * 1024);
    expect(await previewMetricFile(wide)).toHaveProperty("error");
    expect(calls.preview).not.toHaveBeenCalled();
  });

  it("refuses anything that is not text", async () => {
    for (const bad of [null, 5, { text: "x" }, ["a"]]) expect(await previewMetricFile(bad)).toEqual({ error: "Choose a CSV file." });
    expect(calls.preview).not.toHaveBeenCalled();
  });

  it("tells a person who may not (the core refuses) in plain words", async () => {
    calls.preview.mockRejectedValue(new Forbidden());
    calls.run.mockRejectedValue(new Forbidden());
    expect(await previewMetricFile("Name\nA")).toEqual({ error: "You may not do that here." });
    expect(await createMetricsFromMetricFile("Name\nA", "k")).toEqual({ error: "You may not do that here." });
  });

  it("passes the signed-in actor and the text, and only a short string as the preview key", async () => {
    calls.run.mockResolvedValue({ ok: true });
    await createMetricsFromMetricFile("Name\nA", "x".repeat(500));
    expect(calls.run).toHaveBeenCalledWith(calls.actor, "Name\nA", undefined);
    await createMetricsFromMetricFile("Name\nA", "abc");
    expect(calls.run).toHaveBeenLastCalledWith(calls.actor, "Name\nA", "abc");
  });
});
