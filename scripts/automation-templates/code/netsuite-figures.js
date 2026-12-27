// NetSuite -> Ziffr: the figures of the jobs of "Pick periods". "Questions" asked what each job needs (one question may serve several
// Metrics) and "Read totals" answered, in the same order, each with one line of NetSuite's own count and sum. This node makes one plain
// row { metric, period, value, note? } for each job; it adds, subtracts and divides nothing, it only rounds to two decimals.
//  - 0 is sent when the login sees such records at other times. When it sees none at all, nothing is sent: that is more often a missing
//    permission, a wrong subsidiary id or a wrong accounting book than a real nothing, and a wrong 0 would stay;
//  - a sum over subsidiaries with different base currencies (in the period or ever) is never sent: it would mix them. With "oneWorld: no"
//    a sum is sent only after NetSuite showed there is no more than one subsidiary.
// A run with nothing to do ends here quietly; a run that has something to tell fails with the report.
// Only the rows are sent to Ziffr: no transaction, name or customer leaves NetSuite.
@@PERIODS@@
const picked = $('Pick periods').first().json;
const asked = $('Questions').all().map((i) => i.json);
const answers = $('Read totals').all().map((i) => i.json);
const NUMBER = /^-?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;
const byKey = new Map();
asked.forEach((q, i) => {
  if (q.idle) return;
  const line = answers[i] && Array.isArray(answers[i].items) && answers[i].items[0];
  if (!line || !/^\d+$/.test(String(line.n))) throw new Error('NetSuite did not answer with a count (question ' + (i + 1) + '). No figure was sent: check instanceUrl and the role of the integration.');
  byKey.set(q.key, line);
});
const MONEY = ['revenue', 'expenses', 'receivables-open', 'receivables-overdue', 'payables-open', 'cash-in-bank', 'sales-orders-value'];
// With "oneWorld: no" nothing above looks at currencies, so two questions make sure of it. An answer counts when it is 0 or 1 subsidiary,
// or NetSuite says that it has no such record or field (an account without OneWorld may). A role without the right to see subsidiaries
// gets the same words for the first, which is why the lines of transactions are asked as well.
const noneMissing = (answer) => {
  const status = Number(answer && answer.statusCode);
  const body = (answer && answer.body) || {};
  if (status === 200) return Array.isArray(body.items) && /^[01]$/.test(String(body.items[0] && body.items[0].n));
  const text = JSON.stringify(body);
  return status === 400 && /subsidiary/i.test(text) && /not found|unknown identifier/i.test(text);
};
const oneWorld = String($('Settings').first().json.oneWorld ?? '').trim().toLowerCase();
const oneCompany = oneWorld === 'yes' || ['Count subsidiaries', 'Count line subsidiaries'].every((name) => noneMissing($(name).first().json));
const rows = [];
const mine = [...((asked[0] && asked[0].refused) || [])];
for (const j of (asked[0] && asked[0].jobs) || []) {
  const line = byKey.get(j.ask);
  const all = byKey.get(j.seen);
  if (!line || !all) throw new Error('A question of this run has no answer. No figure was sent.');
  if (Number(all.n) === 0) {
    mine.push({ metric: j.metric, period: j.period, why: 'NetSuite showed no such record at all, whenever it was, so nothing is sent (not 0): either there is none, the role may not see them, or the subsidiary or accounting book is wrong.' });
    continue;
  }
  let value = Number(line.n);
  if (MONEY.includes(j.name)) {
    if (!oneCompany) { mine.push({ metric: j.metric, period: j.period, why: 'the Settings say oneWorld: no, but NetSuite did not show that there is only one subsidiary, so the sum is not sent; set oneWorld to yes' }); continue; }
    if (oneWorld === 'yes' && !j.subsidiary && (Number(all.currencies) !== 1 || (Number(line.n) > 0 && Number(line.currencies) !== 1))) { mine.push({ metric: j.metric, period: j.period, why: 'its subsidiaries keep their books in different currencies; name one with ":subsidiary=<id>"' }); continue; }
    if (!NUMBER.test(String(line.total))) throw new Error('NetSuite did not give a sum as a number. No figure was sent.');
    value = Math.round(Number(line.total) * 100) / 100;
  }
  rows.push({ metric: j.metric, period: j.period, value, ...(j.note ? { note: j.note } : {}) });
}
const report = runReport({ jobs: picked.jobs, skipped: [...picked.skipped, ...mine] }, rows.length);
if (rows.length === 0 && mine.length === 0) { console.log('Nothing new to file since last run.'); return []; }
return [{ json: { rows, skipped: [...picked.skipped, ...mine], none: report.text } }];
