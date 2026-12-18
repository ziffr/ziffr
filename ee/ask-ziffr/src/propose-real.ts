// The real dependencies of the `propose_` tools (GLOSSARY: Chat Proposal; spec 0123, ticket 7): the Metrics the asker may write (the
// ones they send values to, as Quick add reads them), the Workspace's number style and day, Ziffr's own period code, and the core's
// functions that make the proposal as the asker. The switch is the core's `chatProposalRefusal`; until the Workspace setting exists
// that answers "off", so no proposal is made. Visibility: only Metrics the asker sends values to are offered; nothing is read of values.
import type { Actor } from "@ziffr/core/actor";
import { candidatesOf } from "@ziffr/core/capture";
import { chatProposalRefusal, createChatProposal } from "@ziffr/core/chat-proposals";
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
  async writable(actor) {
    const { mine } = await candidatesOf(actor);
    return mine.map(({ metric, otherNames }) => ({
      slug: metric.slug,
      name: metric.name,
      otherNames,
      percent: (metric.unit ?? "").trim() === "%",
      unit: { unit: metric.unit, unit_position: metric.unit_position, decimals: metric.decimals },
    }));
  },
  async context(actor) {
    const [style, today, yearStart] = await Promise.all([numberStyleOf(actor.workspaceId), workspaceToday(actor.workspaceId), yearStartOf(actor.workspaceId)]);
    return { style, today, yearStart };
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
  // The id of the recording an undo takes back is looked up by the executor at confirmation (it is not a value the person may be shown here).
  recordingId: async () => null,
  create: (actor: Actor, input) => createChatProposal(actor, input),
};
