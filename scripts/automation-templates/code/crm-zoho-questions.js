// Zoho CRM (spec 0130): the COQL questions, one for each different thing the jobs of "Pick periods" need, written from days the period
// helper worked out and the stage names of the Settings. The figure text of a Metric is data and never gets here: a job carries only a
// figure name of the template's table and, for a salesperson, an id the table checked as digits. The id is not put into a question at
// all: every question groups by Owner and the node "Figures" picks the owner's line, so nothing but checked words and days is written.
// Several Metrics that need the same answer share one question. When there is no job, one cheap question keeps the flow going to "Figures".
const s = $('Settings').first().json;
const picked = $('Pick periods').first().json;
@@CHECK@@
const WORD = /^[\p{L}\p{N} _&.\/()-]{1,60}$/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const stages = (value, where, fallback) => {
  const v = String(value ?? '').trim();
  const list = (v === '' || v.startsWith('REPLACE-WITH-') ? fallback : v).split(',').map((x) => x.trim()).filter(Boolean);
  for (const x of list) if (!WORD.test(x)) throw new Error('Settings: ' + where + ' is a list of stage names separated by commas (letters, digits and spaces).');
  return list;
};
const won = stages(s.wonStages, 'wonStages', 'Closed Won');
const lost = stages(s.lostStages, 'lostStages', 'Closed Lost,Closed Lost to Competition');
const quoted = (list) => list.map((x) => "'" + x + "'").join(', ');
const currency = String(s.currency ?? '').trim().replace(/^REPLACE-WITH-[\s\S]*/, '');
if (currency !== '' && !/^[A-Za-z]{3}$/.test(currency)) throw new Error('Settings: currency is the three letters of the currency your deals are in, such as EUR, or empty when your Zoho has one currency.');
const group = currency === '' ? 'Owner' : 'Owner, Currency';
const sums = 'select ' + group + ', SUM(Amount), COUNT(Amount) from Deals where ';
// Zoho's COQL takes a range only as "between 'from' and 'to'"; two comparisons joined by and are a syntax error there.
const between = (from, to) => {
  if (!DAY.test(String(from)) || !DAY.test(String(to))) throw new Error('A period of Pick periods is not written as days. No question was asked.');
  return "(Closing_Date between '" + from + "' and '" + to + "')";
};
const asked = new Map();
// The open deals as they stand now; with `until` only those that close by that day (a quarter-to-date figure).
const open = (until) => sums + (until ? '(Stage not in (' + quoted([...won, ...lost]) + ')) and ' + between('1900-01-01', until) : 'Stage not in (' + quoted([...won, ...lost]) + ')') + ' group by ' + group;
for (const j of picked.jobs) {
  if (j.figure.kind === 'range') asked.set('won|' + j.from + '|' + j.to, sums + '(Stage in (' + quoted(won) + ')) and ' + between(j.from, j.to) + ' group by ' + group);
  // Open pipeline is what is open now: a snapshot, filed late with a Value Note.
  else asked.set(j.until ? 'open|' + j.until : 'open', open(j.until));
}
// A quarter or month without a won deal is a true 0 only when the login sees deals at all, so the open deals are always read alongside (one cheap question).
if (asked.size > 0 && !asked.has('open')) asked.set('open', open());
if (asked.size === 0) return [{ json: { idle: true, key: 'idle', query: sums + between(picked.today, picked.today) + ' group by ' + group } }];
return [...asked].map(([key, query]) => ({ json: { key, query } }));
