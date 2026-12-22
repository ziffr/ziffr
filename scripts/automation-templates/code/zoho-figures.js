// Zoho CRM -> Ziffr (spec 0130): the figures of the jobs of "Pick periods". "Questions" asked what each job needs (one question may serve
// several Metrics) and "Read totals" answered, in the same order. This node makes one plain row { metric, period, value, note? } for each job:
//  - closed: the amounts of deals in a won stage whose closing day is in the period;  pipeline: the amounts open now (a snapshot);
//  - the team's figure adds up every owner; a figure of one salesperson ("closed:owner=<Zoho user id>") takes that owner's group only;
//  - 0 is sent when Zoho showed deals and this figure's own add up to nothing. When Zoho showed no group at all (for the team, or for that
//    owner), nothing is sent: that is more often a missing right or a wrong id than a real nothing, and a wrong 0 would stay.
// Zoho gives each total in the deal's own currency; the Settings may name one, and a deal in another stops the run.
// A run with nothing to do (every period already has a value) ends here quietly; a run that has something to tell fails with the report.
// Only the rows are sent to Ziffr: no deal, name or owner id leaves n8n.
@@PERIODS@@
const picked = $('Pick periods').first().json;
const asked = $('Questions').all().map((i) => i.json);
const answers = $('Read totals').all().map((i) => i.json);
const currency = String($('Settings').first().json.currency ?? '').trim().replace(/^REPLACE-WITH-[\s\S]*/, '').toUpperCase();
const others = new Set();
const groupsOf = (answer, key) => {
  // Zoho answers a query that finds nothing with 204 and no body, which n8n hands over as an empty item.
  if (answer === undefined || (answer.data === undefined && Object.keys(answer).length === 0)) return [];
  if (!Array.isArray(answer.data)) throw new Error('Zoho CRM did not answer with totals (' + key + '). No figure was sent.');
  if (answer.info && answer.info.more_records) throw new Error('Zoho CRM has more groups than one query hands out (' + key + '). No figure was sent.');
  return answer.data.map((r) => {
    const amount = r['SUM(Amount)'] === null || r['SUM(Amount)'] === undefined ? 0 : Number(r['SUM(Amount)']);
    if (!Number.isFinite(amount)) throw new Error('Zoho CRM gave a total that is not a number. No figure was sent.');
    if (currency !== '' && amount !== 0 && String(r.Currency ?? '').toUpperCase() !== currency) others.add(String(r.Currency ?? '').slice(0, 3).toUpperCase() || 'none');
    // An owner is a Zoho user id, a long number; Zoho hands it as { id, name }, only the id is used.
    const owner = r.Owner !== null && typeof r.Owner === 'object' ? r.Owner.id : r.Owner;
    return { owner: String(owner ?? ''), amount };
  });
};
const byKey = new Map();
asked.forEach((q, i) => { if (!q.idle) byKey.set(q.key, groupsOf(answers[i], q.key)); });
if (others.size) throw new Error('Some deals are not in ' + currency + ' (' + [...others].slice(0, 10).join(', ') + '). This template adds up one currency only. No figure was sent.');
const rows = [];
const mine = [];
for (const j of picked.jobs) {
  const groups = byKey.get(j.figure.kind === 'range' ? 'won|' + j.from + '|' + j.to : 'open') ?? [];
  const owner = j.figure.args.owner;
  const own = owner === undefined ? groups : groups.filter((g) => g.owner === owner);
  if (own.length === 0) {
    mine.push({ metric: j.metric, why: owner === undefined ? 'Zoho CRM showed no deal at all for this figure: nothing is sent for the team (not 0). Check that the login may see the deals.' : 'Zoho CRM showed no deal of that owner for this figure: nothing is sent for them (not 0). Check the owner id of its figure.' });
    continue;
  }
  const value = Math.round(own.reduce((t, g) => t + g.amount, 0) * 100) / 100;
  rows.push({ metric: j.metric, period: j.period, value, ...(j.note ? { note: j.note } : {}) });
}
const report = runReport({ jobs: picked.jobs, skipped: [...picked.skipped, ...mine] }, rows.length);
if (rows.length === 0 && mine.length === 0) return [];
return [{ json: { rows, skipped: [...picked.skipped, ...mine], none: report.text } }];
