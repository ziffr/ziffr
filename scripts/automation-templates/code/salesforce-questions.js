// Salesforce (spec 0130): the SOQL questions, one for each different thing the jobs of "Pick periods" need, written from days the period
// helper worked out. The figure text of a Metric is data and never gets here: a job carries only a figure name of the template's table
// and, for a salesperson, an id the table checked as letters and digits. The id is not put into a question at all: every question groups
// by OwnerId and the node "Figures" picks the owner's line, so nothing but fixed words and checked days is written.
// Several Metrics that need the same answer share one question. When there is no job, one cheap question keeps the flow going to "Figures".
const s = $('Settings').first().json;
const picked = $('Pick periods').first().json;
@@CHECK@@
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const sums = 'SUM(Amount) amountSum, COUNT(Id) dealCount, COUNT(Amount) pricedCount FROM Opportunity';
// A date in SOQL is written as it is, without quotes; only a day that looks like one is ever written in.
const between = (from, to) => {
  if (!DAY.test(String(from)) || !DAY.test(String(to))) throw new Error('A period of Pick periods is not written as days. No question was asked.');
  return ' AND CloseDate >= ' + from + ' AND CloseDate <= ' + to;
};
const won = (from, to) => 'SELECT OwnerId, ' + sums + ' WHERE IsWon = true' + between(from, to) + ' GROUP BY OwnerId';
// Open opportunities as they stand now: the forecast category is asked too, for commit and best case. A quarter-to-date figure takes only
// those that close by its quarter's end (`until`); the plain figures take them whatever their close date.
const open = (until) => {
  if (until !== undefined && !DAY.test(String(until))) throw new Error('A period of Pick periods is not written as days. No question was asked.');
  return 'SELECT OwnerId, ForecastCategory, ' + sums + ' WHERE IsClosed = false' + (until ? ' AND CloseDate <= ' + until : '') + ' GROUP BY OwnerId, ForecastCategory';
};
const asked = new Map();
for (const j of picked.jobs) {
  // closed is the period's own days; the others also look at what is open now (a snapshot, filed late with a Value Note).
  if (j.figure.name === 'closed' || j.figure.name === 'commit' || j.figure.name === 'bestcase') asked.set('won|' + j.from + '|' + j.to, won(j.from, j.to));
  if (j.figure.kind === 'snapshot') asked.set(j.until ? 'open|' + j.until : 'open', open(j.until));
}
// Who has opportunities at all (for a true 0) is judged by every open one, whenever it closes.
if ([...asked.keys()].some((k) => k.startsWith('open|'))) asked.set('open', open());
if (asked.size === 0) return [{ json: { idle: true, key: 'idle', query: won(picked.today, picked.today) } }];
return [...asked].map(([key, query]) => ({ json: { key, query } }));
