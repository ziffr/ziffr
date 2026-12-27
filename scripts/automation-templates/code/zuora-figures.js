// Zuora -> Ziffr: the figures of the jobs of "Pick periods". "Read totals" answered with one line of Zuora's own count and sum for
// each question (JSON Lines), found again by its key. This node makes one plain row { metric, period, value, note? } for each job;
// it adds, subtracts and divides nothing, it only rounds to two decimals.
//  - 0 is sent when there are such records at other times. When there are none at all, nothing is sent: that is more often a missing
//    permission or a wrong currency than a real nothing, and a wrong 0 would stay;
//  - a sum over more than one currency is never sent (in the period, or at all when no currency is named): it would mix them; nor one
//    with a record that has no currency;
//  - MRR is sent only when every recurring charge agrees with Zuora's Charge Metrics, so it is never a figure before discounts.
// A run with nothing to do ends here quietly; a run that has something to tell fails with the report.
// Only the rows are sent to Ziffr: no record, name or customer leaves Zuora.
@@PERIODS@@
const picked = $('Pick periods').first().json;
const jobs = $('Questions').first().json.jobs || [];
const byKey = new Map();
for (const item of $('Read totals').all()) {
  for (const text of String(item.json.data ?? '').split('\n')) {
    if (!text.trim()) continue;
    let line;
    try { line = JSON.parse(text); } catch { throw new Error('Zuora\'s answer file is not JSON Lines. No figure was sent.'); }
    const low = Object.fromEntries(Object.entries(line).map(([k, v]) => [k.toLowerCase(), v]));
    byKey.set(String(low.k), low);
  }
}
const NUMBER = /^-?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;
const MONEY = ['mrr', 'amount-invoiced', 'payments-collected', 'receivables-overdue'];
const rows = [];
const mine = [];
for (const j of jobs) {
  const line = byKey.get(j.ask);
  const all = byKey.get(j.seen);
  if (!line || !all || !/^\d+$/.test(String(line.n)) || !/^\d+$/.test(String(all.n))) throw new Error('A question of this run has no count as an answer. No figure was sent.');
  if (Number(all.n) === 0) {
    mine.push({ metric: j.metric, period: j.period, why: 'Zuora showed no such record at all, whenever it was, so nothing is sent (not 0): either there is none, the user may not see them, or the currency is wrong.' });
    continue;
  }
  let value = Number(line.n);
  if (MONEY.includes(j.name)) {
    const skip = (why) => mine.push({ metric: j.metric, period: j.period, why });
    if (Number(line.blank) !== 0 || Number(all.blank) !== 0) { skip('some of these records have no currency in Zuora, so the sum is not sent; check the records, or currencyFrom in Settings.'); continue; }
    if ((!j.currency && Number(all.currencies) !== 1) || (Number(line.n) > 0 && Number(line.currencies) !== 1)) { skip('it would mix currencies; name one with ":currency=<code>", such as ":currency=eur"'); continue; }
    if (j.name === 'mrr' && Number(line.unmatched) !== 0) { skip('Zuora\'s Charge Metrics do not match the recurring charges (missing, double or another price), so the MRR after discounts is not known and nothing is sent.'); continue; }
    if (!NUMBER.test(String(line.total))) throw new Error('Zuora did not give a sum as a number. No figure was sent.');
    value = Math.round(Number(line.total) * 100) / 100;
  }
  rows.push({ metric: j.metric, period: j.period, value, ...(j.note ? { note: j.note } : {}) });
}
const report = runReport({ jobs: picked.jobs, skipped: [...picked.skipped, ...mine] }, rows.length);
if (rows.length === 0 && mine.length === 0) { console.log('Nothing new to file since last run.'); return []; }
return [{ json: { rows, skipped: [...picked.skipped, ...mine], none: report.text } }];
