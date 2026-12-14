"use server";
// Create Metrics from a file (spec 0115; GLOSSARY: Metric File): the preview and the run as thin calls into the core, which
// reads the text again and decides every row for the signed-in Owner or Admin. The browser sends only the file's text; it is
// held in memory for this request, never stored, logged or put in an address. The size is checked here before the core is called.
import { revalidatePath } from "next/cache";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";
import { METRIC_FILE_LIMITS } from "@ziffr/core/metrics-from-file";
import { createMetricsFromFile, previewMetricsFromFile } from "@ziffr/core/metrics-from-file-run";

/** The text of a file as the browser sent it: a string within the size limit, or the words that say why not. */
function fileText(text: unknown): { text: string } | { error: string } {
  if (typeof text !== "string") return { error: "Choose a CSV file." };
  if (text.length > METRIC_FILE_LIMITS.bytes || Buffer.byteLength(text, "utf8") > METRIC_FILE_LIMITS.bytes) return { error: "That file is larger than 256 KB. Split it into smaller files." };
  return { text };
}

/** What each row of the file would do, without making anything. */
export async function previewMetricFile(text: unknown) {
  const t = fileText(text);
  if ("error" in t) return t;
  return attempt(async () => previewMetricsFromFile(await currentActor(), t.text));
}

/** Makes the Metrics of the file; `previewKey` only checks that it is the file that was looked at. */
export async function createMetricsFromMetricFile(text: unknown, previewKey: unknown) {
  const t = fileText(text);
  if ("error" in t) return t;
  const key = typeof previewKey === "string" && previewKey.length <= 200 ? previewKey : undefined;
  return attempt(async () => {
    const r = await createMetricsFromFile(await currentActor(), t.text, key);
    revalidatePath("/metrics");
    return r;
  });
}
