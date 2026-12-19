// Ask Ziffr with a Workspace's own Model Key (GLOSSARY: Ask Ziffr, Model Key; spec 0119, Phase 2): the code step 5 of the chat router
// calls for an open question, once the plan includes `ask_with_own_key` (checked by the open core before this runs). It runs the model
// loop (`loop.ts`) with the real key store, counts, provider and reads. The settings screen and the full usage page are later tickets.
import { registerAskOwnKey, type AskOwnKeyHook } from "@ziffr/core/ask-ziffr-hook";
import { askQualityInEffect, readVisibleDialog, rememberTurn, ASK_DIALOG_APPS, type AskDialogApp } from "@ziffr/core/ask-dialog";
import { countQuestion, recordAsk } from "@ziffr/core/ask-usage";
import { formatValue } from "@ziffr/core/format";
import { modelChat } from "@ziffr/core/model-provider";
import { noteModelKeyOutcome, openModelKeyForLoop } from "@ziffr/core/model-key";
import { periodLabel } from "@ziffr/core/periods";
import { workspaceToday } from "@ziffr/core/workspace-clock";
import { yearStartOf } from "@ziffr/core/fiscal-year";
import { numberStyleOf } from "@ziffr/core/workspace-settings";
import { runAsk, type LoopDeps } from "./loop";
import { realProposeEnv } from "./propose-real";
import { periodOf, previousOf, toolsAs, visibleNames } from "./reads";

/** The real dependencies of the loop. */
export const realDeps: LoopDeps = {
  openKey: openModelKeyForLoop,
  claim: (actor, opened) => countQuestion(actor, opened, opened.provider),
  record: (actor, r) => recordAsk(actor, r),
  chat: (provider, key, request) => modelChat(provider, key, request),
  tools: toolsAs,
  names: visibleNames,
  propose: realProposeEnv,
  async writer(actor) {
    const [style, yearStart] = await Promise.all([numberStyleOf(actor.workspaceId), yearStartOf(actor.workspaceId)]);
    return {
      value: (f, v) => formatValue({ decimals: f.decimals, unit: f.unit, unit_position: f.unit_position } as never, v, style),
      period: (f, start) => periodLabel(start, f.period as never, yearStart),
      resolve: (f, day) => periodOf(actor, f, day),
      previous: previousOf,
      // A bare date of a period marker: a first of a month reads as that month, any other day as the day.
      dateLabel: (d) => periodLabel(d, d.endsWith("-01") ? "month" : "day", yearStart),
    };
  },
  today: (actor) => workspaceToday(actor.workspaceId),
  now: () => Date.now(),
  // Memory (spec 0128): the asker's own turns in this app, read again for visibility now; nothing when the app is not one with a Memory.
  history: async (actor, app) => ((ASK_DIALOG_APPS as readonly string[]).includes(app) ? readVisibleDialog(actor, app as AskDialogApp) : []),
  remember: async (actor, app, turn) => { await rememberTurn(actor, app, turn); },
  quality: askQualityInEffect,
  noteKey: noteModelKeyOutcome,
};

/** The hook this package gives the open core: runs the model loop for one question; no key, a switch off or a plan without the feature gives step 5's fixed reply. */
export const askOwnKey: AskOwnKeyHook = async ({ actor, question, app, source }) => runAsk(realDeps, actor, question, app, source);

/** Registers the hook with the open core; called once when the server starts. */
export function registerAskZiffr(): void {
  registerAskOwnKey(askOwnKey);
}
