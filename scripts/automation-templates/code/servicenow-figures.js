// ServiceNow -> Ziffr: the figures of the jobs of "Pick periods". "Questions" asked what each job needs (one question may serve several
// Metrics) and "Read totals" answered, in the same order, each with a count and for the resolution time ServiceNow's own average. This
// node makes one plain row { metric, period, value, note? } for each job; it adds, subtracts and divides nothing but seconds into hours.
//  - 0 is sent when the login sees such records at other times. When it sees none at all (of that table, or of that assignment group),
//    nothing is sent: that is more often a missing role or a wrong sys_id than a real nothing, and a wrong 0 would stay;
//  - nothing is sent for a figure whose control questions come out wrong: ServiceNow then did not apply a condition it was given;
//  - the average resolution time is not sent for a period in which no incident was resolved.
// A run with nothing to do ends here quietly; a run that has something to tell fails with the report.
// Only the rows are sent to Ziffr: no record, name or sys_id leaves n8n.
@@PERIODS@@
const picked = $('Pick periods').first().json;
const asked = $('Questions').all().map((i) => i.json);
const answers = $('Read totals').all().map((i) => i.json);
const byKey = new Map();
asked.forEach((q, i) => {
  if (q.idle) return;
  const stats = answers[i] && answers[i].result && answers[i].result.stats;
  if (!stats || !/^\d+$/.test(String(stats.count))) throw new Error('ServiceNow did not answer with a count (question ' + (i + 1) + '). No figure was sent: check instanceUrl and the roles of the ServiceNow user.');
  byKey.set(q.key, stats);
});
const rows = [];
const mine = [];
for (const j of (asked[0] && asked[0].jobs) || []) {
  const stats = byKey.get(j.ask);
  const all = byKey.get(j.seen);
  if (!stats || !all) throw new Error('A question of this run has no answer. No figure was sent.');
  if (Number(all.count) === 0) {
    mine.push({ metric: j.metric, period: j.period, why: 'ServiceNow showed no such record at all, whenever it was, so nothing is sent (not 0): either there is none, the ServiceNow user may not see them, or the assignment group id is wrong.' });
    continue;
  }
  const wrong = (j.checks || []).find((c) => !byKey.has(c.key) || (c.want === 'none') !== (Number(byKey.get(c.key).count) === 0));
  if (wrong) {
    mine.push({ metric: j.metric, period: j.period, why: wrong.want === 'none'
      ? 'ServiceNow did not apply the condition on "' + wrong.field + '" (it matched records that cannot exist), so the count would be too high and nothing is sent.'
      : 'ServiceNow matched no record with a "' + wrong.field + '" from 1971 on, so either none is filled or the date condition does not work, and nothing is sent.' });
    continue;
  }
  let value = Number(stats.count);
  if (j.name === 'resolve-hours') {
    if (value === 0) { mine.push({ metric: j.metric, period: j.period, why: 'no incident was resolved in the period, so there is no average to send' }); continue; }
    const seconds = stats.avg && stats.avg.calendar_stc;
    if (!/^\d+(\.\d+)?$/.test(String(seconds))) throw new Error('ServiceNow did not give the average resolution time (calendar_stc) as a number. No figure was sent.');
    value = Math.round((Number(seconds) / 3600) * 100) / 100;
  }
  rows.push({ metric: j.metric, period: j.period, value, ...(j.note ? { note: j.note } : {}) });
}
const report = runReport({ jobs: picked.jobs, skipped: [...picked.skipped, ...mine] }, rows.length);
if (rows.length === 0 && mine.length === 0) { console.log('Nothing new to file since last run.'); return []; }
return [{ json: { rows, skipped: [...picked.skipped, ...mine], none: report.text } }];
