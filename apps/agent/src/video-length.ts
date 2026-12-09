// Film lengths for the Sales Agent's video steps (spec 0099): read from the public YouTube watch page, so a re-cut film shows its new
// length without anyone typing it. Run by `pnpm videos:refresh` and as a soft step of the digest build. A failed fetch or parse keeps
// the previous value; only when parsing fails for every film is the page format assumed changed.
import { readFileSync, writeFileSync } from "node:fs";

/** The seconds in a watch page's `"lengthSeconds":"N"`, or null when it is not there or not a sane length (1 to 7200). */
export function parseLengthSeconds(html: string): number | null {
  const m = /"lengthSeconds":"(\d{1,6})"/.exec(html);
  const n = m ? Number(m[1]) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 7200 ? n : null;
}

/** What a refresh did, for the printout and the exit code. */
export interface RefreshReport { updated: string[]; kept: string[]; failed: string[]; allFailed: boolean }

/** The part of fetch the refresh uses (tests pass a stub: no real network in tests). */
export type PageFetch = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ ok: boolean; text(): Promise<string> }>;

/** Looks up every entry sequentially (300 ms apart, 10 s each) and returns the entries with `durationSeconds` set where it could be read. */
export async function refreshDurations(
  entries: Array<Record<string, unknown>>, fetchPage: PageFetch = fetch as unknown as PageFetch, pauseMs = 300, warn: (m: string) => void = console.warn,
): Promise<{ entries: Array<Record<string, unknown>>; report: RefreshReport }> {
  const report: RefreshReport = { updated: [], kept: [], failed: [], allFailed: false };
  const out: Array<Record<string, unknown>> = [];
  for (const [i, e] of entries.entries()) {
    if (i > 0 && pauseMs > 0) await new Promise((r) => setTimeout(r, pauseMs));
    const id = String(e.id);
    let secs: number | null = null;
    try {
      const res = await fetchPage(`https://www.youtube.com/watch?v=${String(e.youtubeId)}`, { headers: { "accept-language": "en" }, signal: AbortSignal.timeout(10_000) });
      if (res.ok) secs = parseLengthSeconds(await res.text());
    } catch { secs = null; }
    if (secs === null) {
      report.failed.push(id);
      warn(`WARNING: could not read the length of "${id}"${typeof e.durationSeconds === "number" ? `; keeping ${e.durationSeconds} s` : "; it has no length"}`);
      out.push(e);
      continue;
    }
    (e.durationSeconds === secs ? report.kept : report.updated).push(id);
    out.push({ ...e, durationSeconds: secs });
  }
  report.allFailed = entries.length > 0 && report.failed.length === entries.length;
  if (report.allFailed) warn("WARNING: the length could not be read for ANY film: the YouTube page format has probably changed. Nothing was updated.");
  return { entries: out, report };
}

/** Refreshes a videos.json file in place (a plain JSON array). Throws when the file is not an array. */
export async function refreshVideosFile(path: string, fetchPage?: PageFetch): Promise<RefreshReport> {
  const raw: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(raw)) throw new Error(`${path} is not a list`);
  const { entries, report } = await refreshDurations(raw as Array<Record<string, unknown>>, fetchPage);
  if (!report.allFailed) writeFileSync(path, `${JSON.stringify(entries, null, 2)}\n`);
  return report;
}
