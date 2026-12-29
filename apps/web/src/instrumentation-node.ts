// The Node half of the start hook (spec 0025, ticket #196; GLOSSARY: Installation Admin): prints the setup code, and
// says what is wrong with settings only whoever reads the server's log can fix.
import { marketplaceStartLine } from "@ziffr/core/marketplace-connection";
import { after } from "next/server";
import { registerChatLater } from "@ziffr/core/ask-chat";
import { prepareSetupCode } from "@ziffr/core/installation-admins";
import { marketplaceKeyProblem } from "@ziffr/core/marketplace";
import { sweepSpools } from "@ziffr/core/workspace-export-file";
import { syncTrialLimits } from "@ziffr/core/trial-limits-in-effect";

/** Gives the open core the run code of the paid Analyses (spec 0116); without `ee/analyses` the paid questions answer the plan sentence. */
export async function registerPaidAnalysesAtStart(): Promise<void> {
  const { registerPaidAnalyses } = await import("@ziffr/ee-analyses");
  registerPaidAnalyses();
}

/** Gives the open core the code that answers open questions with a Workspace's own Model Key (spec 0119); without `ee/ask-ziffr` step 5 gives its fixed reply. */
export async function registerAskZiffrAtStart(): Promise<void> {
  const { registerAskZiffr } = await import("@ziffr/ee-ask-ziffr");
  registerAskZiffr();
  // A question may take half a minute: the chat apps' webhooks are answered first and the model works after (`after()`).
  registerChatLater((work) => after(work));
}

/** Gives the open core what Hierarchies add (spec 0131): a lead's question, where-used, and Hierarchies in a Starter Kit; without `ee/hierarchies` none of them. */
export async function registerHierarchyLeadAtStart(): Promise<void> {
  const { registerHierarchyLeadQuestion, registerHierarchyWhereUsed, registerStarterKitHierarchies } = await import("@ziffr/ee-hierarchies");
  registerHierarchyLeadQuestion();
  registerHierarchyWhereUsed();
  registerStarterKitHierarchies();
}

/** Gives the import the check of the Unlock Code a moved Workspace carries (spec 0006); without `ee/kit-unlock` it arrives locked. */
export async function registerKitUnlockAtStart(): Promise<void> {
  const { registerKitUnlockImport } = await import("@ziffr/ee-kit-unlock");
  registerKitUnlockImport();
}

/** Prints a new setup code while the Installation has no Installation Admin; never stops the server from starting. Not in a
 * process that only draws pages (docker/compose.yml, `pages`): its code would replace the one in the log people are sent to. */
export async function announceSetupCode(): Promise<void> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.ZIFFR_PAGES_ONLY) return;
  try {
    await prepareSetupCode({ fresh: true });
  } catch {
    // The database may not be up yet (or not migrated): the claim page makes a code when it is opened.
    console.error("Ziffr: no setup code could be made at start; opening /installation makes one.");
  }
}

/** Warns in the server's log when a Marketplace Key is set in both parts (spec 0059); public keys only, never a stop. */
export function warnOfMarketplaceKeys(): void {
  const problem = marketplaceKeyProblem(process.env);
  if (problem) console.warn(`Ziffr: ${problem}`);
}

/** Brings the numbers the database checks for Trial Limits in line with the environment at start, so a changed
 * environment counts at once after a deploy, not within the hour. Writes only what the environment and the saved settings
 * give (never a setting); never stops the server from starting. */
export async function refreshTrialLimits(): Promise<void> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    await syncTrialLimits();
  } catch {
    // Not migrated yet, or the database is not up: the hourly trial job does it.
  }
}

/** Removes what an export left in the temporary folder when the server stopped in the middle of one (it keeps nothing
 * else there); fire-and-forget, never stops the server from starting. */
export function sweepExportLeftovers(): void {
  void sweepSpools().catch(() => {});
}

/** Says at start that the Marketplace connection is on and how to turn it off (spec 0070); fire-and-forget. */
export function announceMarketplaceConnection(): void {
  void marketplaceStartLine().then((line) => line && console.info(line)).catch(() => {});
}
