// The line under a question or task whose email reply came from another address and was not recorded (GLOSSARY: Action,
// Delivery). Shown only to the person asked and the asker; the core decides and words it (reply-notices.ts), so no
// address but the viewer's own can appear.
import type { Actor } from "@ziffr/core/actor";
import { notRecordedLines } from "@ziffr/core/reply-notices";

/** The plain line, or nothing. */
export async function NotRecordedLine({ actor, actionId }: { actor: Actor; actionId: number }) {
  const line = (await notRecordedLines(actor, [actionId]))[actionId];
  return line ? <p className="mt-1 text-xs text-muted-foreground">{line}</p> : null;
}
