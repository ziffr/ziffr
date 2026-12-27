// The real dependencies of the `propose_` tools (GLOSSARY: Chat Proposal; spec 0123, ticket 7): the Metrics the asker may write (the
// ones they send values to, as Quick add reads them), the Workspace's number style and day, Ziffr's own period code, and the core's
// functions that make the proposal as the asker. The switch `chat_writes` is read by the core's `chatProposalRefusal`; where it is off no
// proposal is made. Visibility: only Metrics the asker sends values to are offered; what stands there is read as the asker (chat-proposal-state.ts).
import type { Actor } from "@ziffr/core/actor";
import { changeMetricsWithKey } from "@ziffr/core/api-metric-changes";
import { candidatesOf } from "@ziffr/core/capture";
import { chatChangeTargets } from "@ziffr/core/chat-change-targets";
import { chatPeriodsNamed, chatRecordState, chatUndoTarget, workspaceNameWhenSeveral } from "@ziffr/core/chat-proposal-state";
import { chatProposalRefusal, createChatProposal, defaultQuickAddOn } from "@ziffr/core/chat-proposals";
import { yearStartOf } from "@ziffr/core/fiscal-year";
import { isPeriodWord } from "@ziffr/core/period-words";
import { periodLabel, periodStart } from "@ziffr/core/periods";
import { workspaceToday } from "@ziffr/core/workspace-clock";
import { numberStyleOf } from "@ziffr/core/workspace-settings";
import { wordedPeriod } from "@ziffr/core/worded-period";
import type { ProposeEnv } from "./propose";

/** The real environment of the `propose_` tools. */
export const realProposeEnv: ProposeEnv = {
  chatWrites: (actor) => chatProposalRefusal(actor),
  recording: (actor) => defaultQuickAddOn(actor),
  async writable(actor, app, opts) {
    const { mine } = await candidatesOf(actor);
    // Only Metrics that take values from this chat app (their Sources), as Quick add reads them: one that turned the app off is not offered
    // for a new value. An undo takes back what was recorded earlier, so it reads every Metric the person writes (the executor allows it too).
    return mine.filter(({ metric }) => opts?.anySource || metric.sources.includes(app)).map(({ metric, otherNames }) => ({
      slug: metric.slug,
      name: metric.name,
      otherNames,
      percent: (metric.unit ?? "").trim() === "%",
      unit: { unit: metric.unit, unit_position: metric.unit_position, decimals: metric.decimals },
    }));
  },
  async context(actor) {
    const [style, today, yearStart, workspaceName] = await Promise.all([numberStyleOf(actor.workspaceId), workspaceToday(actor.workspaceId), yearStartOf(actor.workspaceId), workspaceNameWhenSeveral(actor)]);
    return { style, today, yearStart, workspaceName };
  },
  async period(actor, metric, period) {
    const { mine } = await candidatesOf(actor);
    const m = mine.find((c) => c.metric.slug === metric.slug)?.metric;
    if (!m) return { ok: false, words: "I could not find that Metric." };
    const yearStart = await yearStartOf(actor.workspaceId);
    let start: string;
    if (isPeriodWord(period)) {
      const worded = await wordedPeriod(actor.workspaceId, m, period, true);
      if (!worded.ok) return { ok: false, words: worded.detail };
      start = worded.period;
    } else {
      try { start = periodStart(period, m.period, yearStart); } catch { return { ok: false, words: "I could not read that period." }; }
    }
    return { ok: true, start, label: periodLabel(start, m.period, yearStart) };
  },
  periodsNamed: (actor, metric, message) => chatPeriodsNamed(actor, metric.slug, message),
  recordState: (actor, metric, start) => chatRecordState(actor, metric.slug, start),
  undoTarget: (actor, metric, start) => chatUndoTarget(actor, metric.slug, start),
  targets: (actor) => chatChangeTargets(actor),
  plan: (actor, input) => changeMetricsWithKey(actor, { ...input, dry_run: true }, undefined, { noPeopleSteps: true }),
  create: (actor: Actor, input) => createChatProposal(actor, input),
};
