// Zendesk -> Ziffr: the figures of the jobs of "Pick periods". "Questions" asked what each job needs (one question may serve several
// Metrics) and "Read totals" answered, in the same order, each with Zendesk's own count. This node makes one plain row
// { metric, period, value, note? } for each job; it adds, subtracts and divides nothing.
//  - 0 is sent when the login sees such tickets at other times. When it sees none at all (of that group, or for a satisfaction figure
//    none with a rating), nothing is sent: that is more often a wrong group id, a missing right or ratings switched off than a real
//    nothing, and a wrong 0 would stay;
//  - nothing is sent for a figure whose control questions come out wrong: Zendesk then did not take a date as it was written.
// A run with nothing to do ends here quietly; a run that has something to tell fails with the report.
// Only the rows are sent to Ziffr: no ticket, name or group id leaves n8n.
@@PERIODS@@
const picked = $('Pick periods').first().json;
const asked = $('Questions').all().map((i) => i.json);
const answers = $('Read totals').all().map((i) => i.json);
const byKey = new Map();
asked.forEach((q, i) => {
  if (q.idle) return;
  const count = answers[i] ? answers[i].count : undefined;
  if (!/^\d+$/.test(String(count))) throw new Error('Zendesk did not answer with a count (question ' + (i + 1) + '). No figure was sent: check instanceUrl and the Zendesk OAuth client.');
  byKey.set(q.key, Number(count));
});
const rows = [];
const mine = [];
for (const j of (asked[0] && asked[0].jobs) || []) {
  const value = byKey.get(j.ask);
  const all = byKey.get(j.seen);
  if (value === undefined || all === undefined) throw new Error('A question of this run has no answer. No figure was sent.');
  if (all === 0) {
    mine.push({ metric: j.metric, period: j.period, why: 'Zendesk showed no such ticket at all, whenever it was, so nothing is sent (not 0): either there is none (for satisfaction: no rated ticket), the user behind the OAuth client may not see them, or the group id is wrong.' });
    continue;
  }
  const wrong = (j.checks || []).find((c) => !byKey.has(c.key) || (c.want === 'none') !== (byKey.get(c.key) === 0));
  if (wrong) {
    mine.push({ metric: j.metric, period: j.period, why: wrong.want === 'none'
      ? 'Zendesk did not apply the condition on "' + wrong.field + '" (it matched tickets that cannot exist), so the count would be wrong and nothing is sent.'
      : 'Zendesk matched no ticket with a "' + wrong.field + '" date from 1971 on, so either there is none or the date condition does not work, and nothing is sent.' });
    continue;
  }
  rows.push({ metric: j.metric, period: j.period, value, ...(j.note ? { note: j.note } : {}) });
}
const report = runReport({ jobs: picked.jobs, skipped: [...picked.skipped, ...mine] }, rows.length);
if (rows.length === 0 && mine.length === 0) { console.log('Nothing new to file since last run.'); return []; }
return [{ json: { rows, skipped: [...picked.skipped, ...mine], none: report.text } }];
