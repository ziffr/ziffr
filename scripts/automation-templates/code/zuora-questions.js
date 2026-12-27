// Zuora (Data Query, read-only SQL): the questions for the jobs of "Pick periods", a few to a query job. Zuora does the counting and
// adding up (COUNT and SUM), so no subscription, invoice, payment, name or customer is ever read.
// A Metric's figure text is data and never gets into a query: a job carries only a figure name of this template's own table and, for one
// currency, three letters that table checked (checked again here). Everything else in a query is fixed words and days the period helper
// worked out (checked as YYYY-MM-DD).
// Zuora's subscription, invoice and payment dates are calendar days, so the time zone of the Settings only says which day is today.
const s = $('Settings').first().json;
const picked = $('Pick periods').first().json;
@@CHECK@@
const from = String(s.currencyFrom ?? '').trim().toLowerCase() || 'account';
if (from !== 'account' && from !== 'subscription') throw new Error('Settings: currencyFrom is account, or subscription (only with Zuora\'s Multiple Currencies per account).');
const memos = String(s.creditMemos ?? '').trim().toLowerCase() || 'yes';
if (memos !== 'yes' && memos !== 'no') throw new Error('Settings: creditMemos is yes, or no (only without Zuora\'s Invoice Settlement).');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const date = (day) => {
  if (!DAY.test(String(day))) throw new Error('A period of Pick periods is not written as days. No question was asked.');
  return "DATE '" + day + "'";
};
const between = (field, j) => [field + ' >= ' + date(j.from), field + ' <= ' + date(j.to)];
// A subscription counts once, as its latest version; drafts and ones still waiting are not counted.
const SUBS = ' FROM subscription s INNER JOIN account a ON s.accountid = a.id';
const SUB_CURRENCY = from === 'subscription' ? 's.currency' : 'a.currency';
const CHARGES = ' FROM rateplancharge c INNER JOIN rateplan p ON c.rateplanid = p.id INNER JOIN subscription s ON p.subscriptionid = s.id INNER JOIN account a ON s.accountid = a.id';
const latest = (states) => ['s.islatestversion = TRUE', 's.status IN (' + states.map((x) => "'" + x + "'").join(', ') + ')'];
const runningOn = (day) => ['s.subscriptionstartdate <= ' + date(day), '(s.subscriptionenddate IS NULL OR s.subscriptionenddate > ' + date(day) + ')'];
// Zuora's own net MRR (after discounts) is in Charge Metrics, a row for each stretch of time of a charge, found by subscription and charge
// number: the row is tied to one of the charge's versions, not always the latest. Every charge is checked against it (see "unmatched").
const metricsOn = (day) => ' LEFT JOIN (SELECT subscriptionname, chargenumber, COUNT(*) AS cnt, SUM(mrrgrossamount) AS gross, SUM(mrrnetamount) AS net FROM chargemetrics WHERE startdate <= ' + date(day) + ' AND (enddate IS NULL OR enddate > ' + date(day) + ') GROUP BY subscriptionname, chargenumber) m ON m.subscriptionname = s.name AND m.chargenumber = c.chargenumber';
// A charge that has a price but no row, a row that says another price before discounts, or more than one row: the net figure would be wrong.
const UNMATCHED = 'SUM(CASE WHEN m.cnt > 1 OR (COALESCE(c.mrr, 0) <> 0 AND (m.cnt IS NULL OR ABS(COALESCE(m.gross, 0) - c.mrr) > 0.01)) THEN 1 ELSE 0 END)';
// Posted invoices, and (with Invoice Settlement) posted credit memos taken off, both with tax.
const BILLED = " FROM (SELECT i.amount AS amount, i.currency AS cur, i.invoicedate AS day FROM invoice i WHERE i.status = 'Posted'"
  + (memos === 'yes' ? " UNION ALL SELECT -cm.totalamount AS amount, cm.currency AS cur, cm.memodate AS day FROM creditmemo cm WHERE cm.status = 'Posted'" : '') + ') x';
const ASKS = {
  // What recurring charges bring each month on the period's last day, after discounts. Discount charges are part of the others' net figure.
  mrr: (j) => ({ from: CHARGES, join: metricsOn(j.to), check: UNMATCHED, amount: 'm.net', currency: SUB_CURRENCY, scope: [...latest(['Active', 'Cancelled']), "c.chargetype = 'Recurring'", "c.chargemodel NOT LIKE 'Discount%'"], when: ['c.effectivestartdate <= ' + date(j.to), '(c.effectiveenddate IS NULL OR c.effectiveenddate > ' + date(j.to) + ')', ...runningOn(j.to)] }),
  'active-subscriptions': (j) => ({ from: SUBS, currency: SUB_CURRENCY, scope: latest(['Active', 'Cancelled']), when: runningOn(j.to) }),
  'new-subscriptions': (j) => ({ from: SUBS, currency: SUB_CURRENCY, scope: latest(['Active', 'Cancelled', 'Suspended', 'Expired']), when: between('s.subscriptionstartdate', j) }),
  'cancelled-subscriptions': (j) => ({ from: SUBS, currency: SUB_CURRENCY, scope: latest(['Cancelled']), when: between('s.cancelleddate', j) }),
  'amount-invoiced': (j) => ({ from: BILLED, amount: 'x.amount', currency: 'x.cur', scope: [], when: between('x.day', j) }),
  'payments-collected': (j) => ({ from: ' FROM payment y', amount: 'y.amount', currency: 'y.currency', scope: ["y.status = 'Processed'"], when: between('y.effectivedate', j) }),
  // Due before the period's last day and still not paid when the flow runs.
  'receivables-overdue': (j) => ({ from: ' FROM invoice i', amount: 'i.balance', currency: 'i.currency', scope: ["i.status = 'Posted'"], when: ['i.balance > 0', 'i.duedate < ' + date(j.to), 'i.invoicedate <= ' + date(j.to)] }),
};
const asked = new Map();
const jobs = [];
const part = (sql) => {
  if (!asked.has(sql)) asked.set(sql, 'q' + (asked.size + 1));
  return asked.get(sql);
};
for (const j of picked.jobs) {
  if (!Object.prototype.hasOwnProperty.call(ASKS, j.figure.name)) throw new Error('A figure of Pick periods is not one this template asks for. No question was asked.');
  const code = j.figure.args.currency;
  if (code !== undefined && !/^[a-z]{3}$/.test(code)) throw new Error('A currency is not three letters. No question was asked.');
  const spec = ASKS[j.figure.name](j);
  // For a sum, a record without a currency is kept in the question, so that it is counted and refused, not quietly left out.
  const one = code === undefined ? '' : spec.currency + " = '" + code.toUpperCase() + "'";
  const only = !one ? [] : [spec.amount ? '(' + one + ' OR ' + spec.currency + ' IS NULL)' : one];
  const money = spec.amount
    ? 'COALESCE(SUM(' + spec.amount + '), 0) AS total, COUNT(DISTINCT ' + spec.currency + ') AS currencies, COALESCE(SUM(CASE WHEN ' + spec.currency + ' IS NULL THEN 1 ELSE 0 END), 0) AS blank'
    : '0 AS total, 0 AS currencies, 0 AS blank';
  const select = (check) => 'COUNT(*) AS n, ' + money + ', ' + (check ? 'COALESCE(' + check + ', 0)' : '0') + ' AS unmatched';
  const where = (list) => (list.length ? ' WHERE ' + list.join(' AND ') : '');
  const scope = [...spec.scope, ...only];
  // "Seen": is there any such record at all, whenever it was? It tells a true 0 from a missing right or a wrong currency.
  const seen = part(select() + spec.from + where(scope));
  const ask = part(select(spec.check) + spec.from + (spec.join || '') + where([...scope, ...spec.when]));
  jobs.push({ metric: j.metric, period: j.period, name: j.figure.name, currency: code || '', note: j.note || '', ask, seen });
}
// Zuora runs few query jobs at a time, so the questions go into at most five of them.
const parts = [...asked].map(([sql, key]) => "SELECT '" + key + "' AS k, " + sql);
if (parts.length === 0) parts.push("SELECT 'idle' AS k, COUNT(*) AS n, 0 AS total, 0 AS currencies, 0 AS blank, 0 AS unmatched FROM account WHERE id = 'none'");
const size = Math.max(20, Math.ceil(parts.length / 5));
const out = [];
for (let i = 0; i < parts.length; i += size) out.push({ json: { q: parts.slice(i, i + size).join(' UNION ALL '), ...(i === 0 ? { jobs } : {}) } });
return out;
