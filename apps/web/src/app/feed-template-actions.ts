"use server";
// Getting an n8n template or Zapier copy blocks for a Feed (spec 0043, ticket 5; GLOSSARY: Automation Template, Feed): a thin call into the
// core (@ziffr/core/feed-template-download), which checks who may and that everything named is this Workspace's. The
// address in the file is this Installation's own (ZIFFR_SITE_URL), never one from the browser.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { SITE_URL } from "@/lib/sign-in";
import { AUTOMATION_URL, AUTOMATION_WEBHOOK_URL, N8N_REACHES_ZIFFR } from "@/lib/automation";
import { mailTemplateSteps } from "@ziffr/core/template-steps-mail";
import { automationTemplateFor, zapierBlocksFor, type TemplateTool } from "@ziffr/core/feed-template-download";

type Choice = { metrics: number[]; feedId: string | null; newFeedName: string; makeKey: boolean };

/** Shapes what the browser sent for the core, after making sure this Installation knows its own address. */
function choice(input: Choice) {
  // Without ZIFFR_SITE_URL the address would be this computer's: a file for another machine would send its key there.
  if (!process.env.ZIFFR_SITE_URL && process.env.NODE_ENV === "production") throw new Error("Set ZIFFR_SITE_URL (this Ziffr's public address) first.");
  return {
    metrics: Array.isArray(input?.metrics) ? input.metrics.map(Number) : [],
    feed: input?.feedId ? { id: String(input.feedId) } : { name: String(input?.newFeedName ?? "") },
    makeKey: input?.makeKey === true,
  };
}

/** The pages that show a Feed's Submitters and keys. */
function revalidate() {
  revalidatePath("/metrics/[slug]", "page");
  revalidatePath("/connectors/coming-in/feeds");
}

/** Makes the template's file (n8n or Make; any other tool is refused by the core) for these Metrics and Feed; a new Feed key is returned this once. */
export async function downloadFeedTemplate(input: Choice & { template: string; tool?: string; figures?: Record<string, string>; sheet?: { id?: string; tab?: string; table?: string; cells?: Record<number, { cell?: string; dates?: string; values?: string }> } }) {
  return attempt(async () => {
    const chosen = choice(input);
    const tool = (input?.tool === undefined ? "n8n" : String(input.tool)) as TemplateTool;
    const r = await automationTemplateFor(await currentActor(), SITE_URL, { template: String(input?.template ?? ""), tool, ...chosen, figures: input?.figures, sheet: input?.sheet }, N8N_REACHES_ZIFFR, AUTOMATION_WEBHOOK_URL);
    revalidate();
    // Only an Owner or Admin gets this far (the core checked), and the address is the Installation's own setting.
    return { ...r, automationUrl: tool === "n8n" ? AUTOMATION_URL : null };
  });
}

/** Makes the Zapier copy blocks for these Metrics and Feed; a new Feed key is in them this once. */
export async function makeZapierBlocks(input: Choice) {
  return attempt(async () => {
    const chosen = choice(input);
    const r = await zapierBlocksFor(await currentActor(), SITE_URL, chosen);
    revalidate();
    return r;
  });
}

/** Emails the steps of a template to the signed-in person's own address (never one from the browser); no key is in it. The core limits it to a few an hour. */
export async function emailTemplateSteps(input: { tool: string; template: string; metrics: number[]; feedId: string; keyInFile?: boolean }) {
  return attempt(async () => {
    const tool = String(input?.tool);
    await mailTemplateSteps(await currentActor(), SITE_URL, {
      tool: tool as "n8n" | "make" | "zapier",
      template: String(input?.template ?? ""),
      metrics: Array.isArray(input?.metrics) ? input.metrics.map(Number) : [],
      feedId: String(input?.feedId ?? ""),
      keyInFile: input?.keyInFile === true,
    });
    return { sent: true as const };
  });
}
