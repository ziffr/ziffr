// Zendesk -> Ziffr: the figures of the jobs of "Pick periods". "Questions" asked what each job needs (one question may serve several
// Metrics) and "Read totals" answered, in the same order, each with Zendesk's own count. This node makes one plain row
// { metric, period, value, note? } for each job; it adds and averages nothing.
//  - "first-reply-hours": one row for each ticket of the period that has a first reply, with that ticket's calendar hours. Ziffr averages
//    the rows of a period (a State Feed's set, the Metric's value made by Average), so nothing is sent for another kind of Feed or Metric,
//    which would keep one ticket's hours as the figure. Nothing is sent either when the tickets read are not the ones counted, or Zendesk
//    gave no reply times for one of them;
//  - 0 is sent when the login sees such tickets at other times. When it sees none at all (of that group, or for a satisfaction figure
//    none with a rating), nothing is sent: that is more often a wrong group id, a missing right or ratings switched off than a real
//    nothing, and a wrong 0 would stay;
//  - nothing is sent for a figure whose control questions come out wrong: Zendesk then did not take a date as it was written.
// A run with nothing to do ends here quietly; a run that has something to tell fails with the report.
// Only the rows are sent to Ziffr: no ticket, ticket id, name or group id leaves n8n.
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
const overview = $('What is filled').all().map((i) => i.json);
const metricOf = new Map(overview.flatMap((p) => (p.metrics && p.metrics.items) || []).map((m) => [m.slug, m]));
// The most rows one delivery of this flow holds ("Shape values"); a set goes whole or not at all.
const MAX_ROWS = 500;
const pages = $('Reply pages').all().map((i) => i.json);
const read = $('Read first replies').all().map((i) => i.json);
/** One ticket's hours for each replied ticket of the question, or why they cannot be trusted. */
const replies = (key, count) => {
  const ids = new Set();
  const minutes = new Map();
  pages.forEach((p, i) => {
    if (p.idle || p.key !== key) return;
    const answer = read[i];
    if (!answer || !Array.isArray(answer.results)) throw new Error('Zendesk did not answer with tickets. No figure was sent: check instanceUrl and the Zendesk OAuth client.');
    for (const t of answer.results) ids.add(t.id);
    for (const m of Array.isArray(answer.metric_sets) ? answer.metric_sets : []) minutes.set(m.ticket_id, m.reply_time_in_minutes ? m.reply_time_in_minutes.calendar : null);
  });
  if (ids.size !== count) return { why: 'Zendesk counted ' + count + ' tickets but handed over ' + ids.size + ', so the average would be of the wrong tickets and nothing is sent. The next run tries again.' };
  const hours = [];
  for (const id of ids) {
    if (!minutes.has(id)) return { why: 'Zendesk gave no reply times with a ticket, so nothing is sent.' };
    const m = minutes.get(id);
    if (typeof m === 'number' && m >= 0) hours.push(Math.round((m / 60) * 10000) / 10000);
  }
  return { hours };
};
const rows = [];
const hourRows = [];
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
  if (!j.hours) { rows.push({ metric: j.metric, period: j.period, value, ...(j.note ? { note: j.note } : {}) }); continue; }
  const skip = (why) => mine.push({ metric: j.metric, period: j.period, why });
  const feed = overview[0] || {};
  const metric = metricOf.get(j.metric);
  if (feed.update_mode !== 'state') { skip('The hours to the first reply need a Feed that updates as state: a Feed that keeps every value would take one ticket only. Make such a Feed in Ziffr and use its key.'); continue; }
  if (!metric || metric.submission_rule !== 'average') { skip('Set the Metric to make a period\'s value as the average of all values; otherwise one ticket\'s hours would become the figure.'); continue; }
  if (value > 1000) { skip('More than 1,000 tickets were opened, and Zendesk\'s search hands over 1,000 at most. Use a shorter period or one group.'); continue; }
  const got = replies(j.ask, value);
  if (got.why) { skip(got.why); continue; }
  if (got.hours.length === 0) { skip('No ticket opened in this period has a first reply, so there is no average to file.'); continue; }
  hourRows.push({ j, set: got.hours.map((h) => ({ metric: j.metric, period: j.period, value: h })), skip });
}
// The counts go first, so that a large set of hours never pushes one of them out.
for (const { set, skip } of hourRows) {
  if (rows.length + set.length > MAX_ROWS) skip('This run would hold more than ' + MAX_ROWS + ' rows. Use a shorter period (a week or a day) or one group.');
  else rows.push(...set);
}
const report = runReport({ jobs: picked.jobs, skipped: [...picked.skipped, ...mine] }, rows.length);
if (rows.length === 0 && mine.length === 0) { console.log('Nothing new to file since last run.'); return []; }
return [{ json: { rows, skipped: [...picked.skipped, ...mine], none: report.text } }];
