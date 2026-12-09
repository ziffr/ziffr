// Reads each film's real length from YouTube and writes durationSeconds into content/videos.json. Exits non-zero only when it could
// read none (the page format changed). Run: `pnpm --filter @ziffr/agent videos:refresh`.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { refreshVideosFile } from "../src/video-length.ts";

const report = await refreshVideosFile(join(dirname(fileURLToPath(import.meta.url)), "../content/videos.json"));
console.log(`lengths: ${report.updated.length} changed, ${report.kept.length} unchanged, ${report.failed.length} failed (kept as they were)`);
process.exit(report.allFailed ? 1 : 0);
