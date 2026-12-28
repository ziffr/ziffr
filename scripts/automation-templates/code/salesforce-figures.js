// Salesforce -> Ziffr (spec 0130): the figures of the jobs of "Pick periods". "Questions" asked what each job needs (one question may serve
// several Metrics) and "Read totals" answered, in the same order. This node makes one plain row { metric, period, value, note? } for each job:
//  - closed: the amounts of opportunities won whose close date is in the period;  pipeline: the amounts open now (a snapshot), without
//    the forecast category Omitted (an owner with only omitted ones still counts as seen: a true 0);
//  - commit: closed plus the open amounts in the forecast category Commit;  bestcase: closed plus the open amounts in Commit, Best case and
//    Most likely (the open part is a snapshot of now, filed late with a Value Note);
//  - a quarter-to-date figure ("pipeline-qtd", "commit-qtd", "bestcase-qtd") takes only the open ones that close by the quarter's end;
//  - the team's figure adds up every owner; a figure of one salesperson ("closed:owner=<Salesforce user id>") takes that owner's group only;
//  - 0 is sent when Salesforce showed opportunities and this figure's own add up to nothing. When Salesforce showed no group at all (for the
//    team, or for that owner), nothing is sent: that is more often a missing right or a wrong id than a real nothing, and a wrong 0 would stay.
// In an org with several currencies Salesforce gives these totals in the org's default currency.
// A user id is written with 18 characters, in lower case in the figure text (every figure text is). Salesforce's 15-character form is case sensitive and
// is never matched by its start: the checksum of the 18-character form tells upper from lower case, so two ids that differ only in case stay two.
// A run with nothing to do (every period already has a value) ends here quietly; a run that has something to tell fails with the report.
// Only the rows are sent to Ziffr: no opportunity, name or owner id leaves n8n.
@@PERIODS@@
const picked = $('Pick periods').first().json;
const asked = $('Questions').all().map((i) => i.json);
const answers = $('Read totals').all().map((i) => i.json);
const KNOWN = ['Omitted', 'Pipeline', 'BestCase', 'MostLikely', 'Forecast', 'Closed'];
const groupsOf = (answer, key) => {
  if (answer === undefined || !Array.isArray(answer.records)) throw new Error('Salesforce did not answer with totals (' + key + '). No figure was sent.');
  // A grouped query hands out at most 2,000 rows and no further page.
  if (answer.done !== true || answer.records.length >= 2000) throw new Error('Salesforce has more groups than one query hands out (' + key + '). No figure was sent.');
  return answer.records.map((r) => {
    const amount = r.amountSum === null || r.amountSum === undefined ? 0 : Number(r.amountSum);
    if (!Number.isFinite(amount)) throw new Error('Salesforce gave a total that is not a number. No figure was sent.');
    const c = r.ForecastCategory;
    if (key.startsWith('open') && c !== null && c !== undefined && !KNOWN.includes(c)) throw new Error('Salesforce named a forecast category this template does not know: ' + String(c).slice(0, 40) + '. No figure was sent.');
    const unpriced = Math.max(0, Number(r.dealCount || 0) - Number(r.pricedCount || 0));
    return { raw: String(r.OwnerId ?? ''), owner: String(r.OwnerId ?? '').toLowerCase(), category: key.startsWith('open') ? (c === 'Omitted' ? 'omitted' : c === 'Forecast' ? 'commit' : c === 'BestCase' || c === 'MostLikely' ? 'upside' : '') : '', amount, unpriced };
  });
};
const byKey = new Map();
asked.forEach((q, i) => { if (!q.idle) byKey.set(q.key, groupsOf(answers[i], q.key)); });
const CATEGORIES = { commit: ['commit'], bestcase: ['commit', 'upside'] };
// A figure with nothing in it is a true 0 when the login sees opportunities elsewhere in this run (any, or one of that owner).
const seen = [...byKey.values()].flat();
const rows = [];
const mine = [];
for (const j of picked.jobs) {
  const name = j.figure.name;
  const won = name === 'pipeline' ? [] : byKey.get('won|' + j.from + '|' + j.to) ?? [];
  const open = (byKey.get(j.until ? 'open|' + j.until : 'open') ?? []).filter((g) => (name === 'pipeline' ? g.category !== 'omitted' : (CATEGORIES[name] ?? []).includes(g.category)));
  const owner = j.figure.args.owner;
  const same = (g) => g.owner === owner;
  const groups = [...won, ...open];
  const own = owner === undefined ? groups : groups.filter(same);
  // One id must name one owner: if the answers hold two different ids that read alike, nothing is sent rather than the wrong total.
  if (owner !== undefined && new Set(own.map((g) => g.raw)).size > 1) {
    mine.push({ metric: j.metric, period: j.period, why: 'The owner id in this figure fits more than one owner in the answers: nothing is sent. Use the 18-character id.' });
    continue;
  }
  if (own.length === 0 && (owner === undefined ? seen.length === 0 : !seen.some(same))) {
    mine.push({ metric: j.metric, period: j.period, why: owner === undefined ? 'Salesforce showed no opportunity at all in this run, so nothing is sent for the team (not 0): either there is none, or the login may not see the opportunities.' : 'Salesforce showed no opportunity of that owner in this run, so nothing is sent for them (not 0). Check the owner id of its figure.' });
    continue;
  }
  const value = Math.round(own.reduce((t, g) => t + g.amount, 0) * 100) / 100;
  const unpriced = own.reduce((t, g) => t + g.unpriced, 0);
  const note = [j.note, unpriced ? unpriced + ' opportunity(ies) have no amount and count as 0' : ''].filter(Boolean).join('. ');
  rows.push({ metric: j.metric, period: j.period, value, ...(note ? { note } : {}) });
}
const report = runReport({ jobs: picked.jobs, skipped: [...picked.skipped, ...mine] }, rows.length);
if (rows.length === 0 && mine.length === 0) { console.log('Nothing new to file since last run.'); return []; }
return [{ json: { rows, skipped: [...picked.skipped, ...mine], none: report.text } }];
