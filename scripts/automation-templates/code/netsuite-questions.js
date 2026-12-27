// NetSuite (SuiteQL over REST): one question for each different sum or count the jobs of "Pick periods" need. NetSuite does the adding
// up (SUM and COUNT in SuiteQL), so no transaction, name or customer is ever read.
// A Metric's figure text is data and never gets into a query: a job carries only a figure name of this template's own table and, for one
// subsidiary, an internal id that table checked as digits (it is checked again here). Everything else in a query is fixed words, the
// accounting book of the Settings (checked as digits) and days the period helper worked out (checked as YYYY-MM-DD).
// Transaction dates in NetSuite are calendar days, so the time zone of the Settings only says which day is today.
const s = $('Settings').first().json;
const picked = $('Pick periods').first().json;
const oneWorld = String(s.oneWorld ?? '').trim().toLowerCase();
if (oneWorld !== 'yes' && oneWorld !== 'no') throw new Error('Settings: oneWorld is yes (your account has subsidiaries) or no.');
const book = String(s.accountingBook ?? '').trim() || '1';
if (!/^[1-9][0-9]{0,9}$/.test(book)) throw new Error('Settings: accountingBook is the internal id of your primary accounting book, usually 1.');
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const date = (day) => {
  if (!DAY.test(String(day))) throw new Error('A period of Pick periods is not written as days. No question was asked.');
  return "TO_DATE('" + day + "', 'YYYY-MM-DD')";
};
const nextDay = (day) => new Date(Date.parse(day + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
const during = (field, j) => [field + ' >= ' + date(j.from), field + ' < ' + date(nextDay(j.to))];
const upTo = (field, j) => [field + ' < ' + date(nextDay(j.to))];
const CURRENCIES = ', COUNT(DISTINCT s.currency) AS currencies';
// The general ledger: posting lines of the accounting book only, on accounts of the named types. "debit" figures are debits minus
// credits, "credit" figures the other way round, so that income, costs, money in the bank and amounts owed all read as positive numbers.
const ledger = (types, sign, when) => (j, sub) => {
  const amount = sign === 'credit' ? 'NVL(tal.credit, 0) - NVL(tal.debit, 0)' : 'NVL(tal.debit, 0) - NVL(tal.credit, 0)';
  const from = ' FROM TransactionAccountingLine tal INNER JOIN Transaction t ON t.id = tal.transaction INNER JOIN Account a ON a.id = tal.account'
    + (oneWorld === 'yes' ? ' INNER JOIN TransactionLine tl ON tl.transaction = tal.transaction AND tl.id = tal.transactionline INNER JOIN Subsidiary s ON s.id = tl.subsidiary' : '');
  const scope = ["tal.posting = 'T'", 'tal.accountingbook = ' + book, 'a.accttype IN (' + types.map((x) => "'" + x + "'").join(', ') + ')', ...(sub ? ['tl.subsidiary = ' + sub] : [])];
  const currencies = oneWorld === 'yes' ? CURRENCIES : '';
  return { currencies, select: 'SELECT COUNT(*) AS n, NVL(SUM(' + amount + '), 0) AS total' + currencies, from, scope, when: when('t.trandate', j) };
};
// Transactions themselves (sales orders are not posted to the ledger; what is still unpaid stands on the invoice). The header's
// subsidiary is the one of its main line. Amounts in another currency are brought to the subsidiary's own with the transaction's rate.
const header = (filter, amount, when) => (j, sub) => {
  const from = ' FROM Transaction t' + (oneWorld === 'yes' ? " INNER JOIN TransactionLine tl ON tl.transaction = t.id AND tl.mainline = 'T' INNER JOIN Subsidiary s ON s.id = tl.subsidiary" : '');
  const scope = [...filter, ...(sub ? ['tl.subsidiary = ' + sub] : [])];
  const currencies = amount && oneWorld === 'yes' ? CURRENCIES : '';
  const select = 'SELECT COUNT(*) AS n' + (amount ? ', NVL(SUM(' + amount + '), 0) AS total' + currencies : '');
  return { currencies, select, from, scope, when: when(j) };
};
// NetSuite gives a status with or without its type in front, so both ways of writing "cancelled" are left out.
const ORDERS = ["t.type = 'SalesOrd'", "t.status NOT IN ('C', 'SalesOrd:C')"];
const ASKS = {
  revenue: ledger(['Income'], 'credit', during),
  expenses: ledger(['COGS', 'Expense', 'OthExpense'], 'debit', during),
  'receivables-open': ledger(['AcctRec'], 'debit', upTo),
  'payables-open': ledger(['AcctPay'], 'credit', upTo),
  'cash-in-bank': ledger(['Bank'], 'debit', upTo),
  'sales-orders': header(ORDERS, '', (j) => during('t.trandate', j)),
  'sales-orders-value': header(ORDERS, 'NVL(t.foreigntotal, 0) * NVL(t.exchangerate, 1)', (j) => during('t.trandate', j)),
  // Due before the period's last day ended and still not paid when the flow runs.
  'receivables-overdue': header(["t.type = 'CustInvc'", "t.posting = 'T'"], 'NVL(t.foreignamountunpaid, 0) * NVL(t.exchangerate, 1)', (j) => [...upTo('t.trandate', j), 't.duedate < ' + date(j.to), 'NVL(t.foreignamountunpaid, 0) > 0']),
  // A customer is new in the period of its first sale.
  'new-customers': (j, sub) => ({
    select: 'SELECT COUNT(*) AS n',
    from: ' FROM Customer c' + (sub ? " INNER JOIN CustomerSubsidiaryRelationship r ON r.entity = c.id AND r.isprimarysub = 'T'" : ''),
    scope: ['c.firstsaledate IS NOT NULL', ...(sub ? ['r.subsidiary = ' + sub] : [])],
    when: during('c.firstsaledate', j),
  }),
};
const where = (conditions) => ' WHERE ' + conditions.join(' AND ');
const asked = new Map();
const jobs = [];
const refused = [];
for (const j of picked.jobs) {
  if (!Object.prototype.hasOwnProperty.call(ASKS, j.figure.name)) throw new Error('A figure of Pick periods is not one this template asks for. No question was asked.');
  const sub = j.figure.args.subsidiary;
  if (sub !== undefined && !/^[1-9][0-9]{0,9}$/.test(sub)) throw new Error('A subsidiary is not an internal id of digits. No question was asked.');
  if (sub !== undefined && oneWorld === 'no') { refused.push({ metric: j.metric, period: j.period, why: 'its figure names a subsidiary, but the Settings say the account has none (oneWorld: no)' }); continue; }
  const spec = ASKS[j.figure.name](j, sub);
  const q = spec.select + spec.from + where([...spec.scope, ...spec.when]);
  // "Seen": does this login see any such record at all, whenever it was? It tells a true 0 from a missing right or a wrong id.
  // For money, the currencies of all of them too: a period with one currency says nothing about the ones without bookings in it.
  const seen = 'SELECT COUNT(*) AS n' + (spec.currencies || '') + spec.from + where(spec.scope);
  asked.set(q, { key: q, q });
  asked.set(seen, { key: seen, q: seen });
  jobs.push({ metric: j.metric, period: j.period, name: j.figure.name, subsidiary: sub || '', note: j.note || '', ask: q, seen });
}
if (asked.size === 0) return [{ json: { idle: true, key: 'idle', q: 'SELECT COUNT(*) AS n FROM Account WHERE id = -1', jobs, refused } }];
return [...asked.values()].map((q, i) => ({ json: i === 0 ? { ...q, jobs, refused } : q }));
