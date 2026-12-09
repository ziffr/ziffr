import { describe, expect, it } from "vitest";
import { formatDuration, loadVideos, resolveCta, SHORT_VIDEO_MAX_SECONDS } from "../src/ctas.ts";
import { ctaRules } from "../src/agent.ts";
import { parseLengthSeconds, refreshDurations, type PageFetch } from "../src/video-length.ts";

const page = (secs: string): string => `<html><script>var ytInitialPlayerResponse = {"videoDetails":{"videoId":"x","lengthSeconds":"${secs}","title":"t"}};</script></html>`;
const ok = (html: string): ReturnType<PageFetch> => Promise.resolve({ ok: true, text: async () => html });

describe("film length words", () => {
  it("formats seconds, minutes with seconds, and whole minutes from two", () => {
    expect([19, 20, 45, 56, 59].map(formatDuration)).toEqual(["19 sec", "20 sec", "45 sec", "56 sec", "59 sec"]);
    expect([60, 70, 119].map(formatDuration)).toEqual(["1 min", "1 min 10 sec", "1 min 59 sec"]);
    expect([120, 150, 190].map(formatDuration)).toEqual(["2 min", "3 min", "3 min"]);
  });
  it("the label carries the length; the data, not the model, decides it", () => {
    const v = [{ id: "a", title: "Reply", topic: "t", youtubeId: "AAAAAAAAAAA", durationSeconds: 20 }, { id: "b", title: "No length", topic: "t", youtubeId: "BBBBBBBBBBB" }];
    expect(resolveCta({ kind: "video", video_id: "a" }, ["video"], undefined, v)).toMatchObject({ label: "Watch: Reply (20 sec)", length: "20 sec" });
    expect(resolveCta({ kind: "video", video_id: "b" }, ["video"], undefined, v)).toEqual(expect.objectContaining({ label: "Watch: No length" }));
  });
  it("the prompt line is made from the data: real lengths, 'not short' beyond 90 seconds, no length for the model to state", () => {
    const rules = ctaRules([{ id: "a", title: "A", topic: "t", youtubeId: "AAAAAAAAAAA", durationSeconds: SHORT_VIDEO_MAX_SECONDS }, { id: "b", title: "B", topic: "t", youtubeId: "BBBBBBBBBBB", durationSeconds: 150 }]);
    expect(rules).toContain("a: A (t) [90 s]");
    expect(rules).toContain("b: B (t) [150 s, not short]");
    expect(rules).toContain("never state a length");
  });
  it("loadVideos keeps a sane durationSeconds and drops entries with a bad one", async () => {
    const { writeFileSync, mkdtempSync } = await import("node:fs");
    const { join } = await import("node:path"); const { tmpdir } = await import("node:os");
    const f = join(mkdtempSync(join(tmpdir(), "v-")), "videos.json");
    writeFileSync(f, JSON.stringify([{ id: "a", title: "A", topic: "t", youtubeId: "AAAAAAAAAAA", durationSeconds: 27 }, { id: "b", title: "B", topic: "t", youtubeId: "BBBBBBBBBBB", durationSeconds: -3 }]));
    expect(loadVideos(f).map((v) => [v.id, v.durationSeconds])).toEqual([["a", 27]]);
  });
});

describe("reading the length from a watch page", () => {
  it("parses lengthSeconds and refuses anything else", () => {
    expect(parseLengthSeconds(page("45"))).toBe(45);
    expect(parseLengthSeconds("<html>no player here</html>")).toBeNull();
    expect(parseLengthSeconds(page("0"))).toBeNull();
    expect(parseLengthSeconds(page("999999"))).toBeNull();
  });
  const entries = () => [{ id: "a", youtubeId: "AAAAAAAAAAA", durationSeconds: 20 }, { id: "b", youtubeId: "BBBBBBBBBBB", durationSeconds: 30 }, { id: "c", youtubeId: "CCCCCCCCCCC" }];
  it("updates what it can read, keeps the previous value for a failed film and warns loudly", async () => {
    const warns: string[] = [];
    const fetchPage: PageFetch = (url) => (url.endsWith("AAAAAAAAAAA") ? ok(page("21")) : url.endsWith("BBBBBBBBBBB") ? Promise.reject(new Error("net")) : ok("<html>changed</html>"));
    const { entries: out, report } = await refreshDurations(entries(), fetchPage, 0, (m) => warns.push(m));
    expect(out.map((e) => e.durationSeconds)).toEqual([21, 30, undefined]);
    expect(report).toMatchObject({ updated: ["a"], failed: ["b", "c"], allFailed: false });
    expect(warns.filter((w) => w.startsWith("WARNING")).length).toBe(2);
    expect(warns[0]).toContain("keeping 30 s");
  });
  it("says allFailed when no film can be parsed", async () => {
    const warns: string[] = [];
    const { report } = await refreshDurations(entries(), () => ok("<html>new format</html>"), 0, (m) => warns.push(m));
    expect(report.allFailed).toBe(true);
    expect(warns.join(" ")).toContain("ANY film");
  });
});
