"use server";
// Getting an n8n template or Zapier copy blocks for a Feed (spec 0043, ticket 5; GLOSSARY: Automation Template, Feed): a thin call into the
// core (@ziffr/core/feed-template-download), which checks who may and that everything named is this Workspace's. The
// address in the file is this Installation's own (ZIFFR_SITE_URL), never one from the browser.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { SITE_URL } from "@/lib/sign-in";
import { mailTemplateSteps } from "@ziffr/core/template-steps-mail";
import { automationTemplateFor, zapierBlocksFor, type TemplateTool } from "@ziffr/core/feed-template-download";

type Choice = { metrics: number[]; feedId: string | null; newFeedName: string; makeKey: boolean; where?: Record<string, string> | null };

/** Shapes what the browser sent for the core, after making sure this Installation knows its own address. */
function choice(input: Choice) {
  // Without ZIFFR_SITE_URL the address would be this computer's: a file for another machine would send its key there.
  if (!process.env.ZIFFR_SITE_URL && process.env.NODE_ENV === "production") throw new Error("Set ZIFFR_SITE_URL (this Ziffr's public address) first.");
  return {
    metrics: Array.isArray(input?.metrics) ? input.metrics.map(Number) : [],
    feed: input?.feedId ? { id: String(input.feedId) } : { name: String(input?.newFeedName ?? "") },
    makeKey: input?.makeKey === true,
    // Text from the browser: the core takes only the fields the template asks for and cuts each to its shape.
    where: input?.where && typeof input.where === "object" ? input.where : null,
  };
}

/** The pages that show a Feed's Submitters and keys. */
function revalidate() {
  revalidatePath("/metrics/[slug]", "page");
  revalidatePath("/connectors/coming-in/feeds");
}

/** Makes the template's file (n8n or Make; any other tool is refused by the core) for these Metrics and Feed; a new Feed key is returned this once. */
export async function downloadFeedTemplate(input: Choice & { template: string; tool?: string }) {
  return attempt(async () => {
    const chosen = choice(input);
    const r = await automationTemplateFor(await currentActor(), SITE_URL, { template: String(input?.template ?? ""), tool: (input?.tool === undefined ? "n8n" : String(input.tool)) as TemplateTool, ...chosen });
    revalidate();
    return r;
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
export async function emailTemplateSteps(input: { tool: string; template: string; metrics: number[]; feedId: string }) {
  return attempt(async () => {
    const tool = String(input?.tool);
    await mailTemplateSteps(await currentActor(), SITE_URL, {
      tool: tool as "n8n" | "make" | "zapier",
      template: String(input?.template ?? ""),
      metrics: Array.isArray(input?.metrics) ? input.metrics.map(Number) : [],
      feedId: String(input?.feedId ?? ""),
    });
    return { sent: true as const };
  });
}
