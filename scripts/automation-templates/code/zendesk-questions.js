// Zendesk (search count): one question for each different count the jobs of "Pick periods" need; "Read totals" asks each as
// GET /api/v2/search/count, so for counts Zendesk does the counting and no ticket is read.
// The hours to the first reply need the tickets themselves: "Reply pages" and "Read first replies" do that, after the count.
// A Metric's figure text is data and never gets into a search query: a job carries only a figure name of this template's own table and,
// for one group, an id that table checked as digits (it is checked again here, since a space starts another search condition).
// Everything else in a query is fixed words and instants worked out from the days of the period helper.
// The instants are written in UTC (ISO 8601), so the time zone of the Zendesk user does not move a period.
const s = $('Settings').first().json;
const picked = $('Pick periods').first().json;
@@CHECK@@
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const tz = String(s.timeZone || 'UTC').trim() || 'UTC';
// The instant a calendar day begins in the Settings' time zone, written as 2026-10-31T23:00:00Z.
const startOfDay = (day) => {
  if (!DAY.test(String(day))) throw new Error('A period of Pick periods is not written as days. No question was asked.');
  const clock = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const offset = (at) => {
    const p = Object.fromEntries(clock.formatToParts(new Date(at)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - at;
  };
  const [y, m, d] = day.split('-').map(Number);
  const wall = Date.UTC(y, m - 1, d);
  return new Date(wall - offset(wall - offset(wall))).toISOString().slice(0, 19) + 'Z';
};
const nextDay = (day) => new Date(Date.parse(day + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
const during = (field, j) => [field + '>=' + startOfDay(j.from), field + '<' + startOfDay(nextDay(j.to))];
// The same keyword twice means "either" in Zendesk search.
const OPEN = ['status<solved'];
const RATED = ['satisfaction:good', 'satisfaction:goodwithcomment', 'satisfaction:bad', 'satisfaction:badwithcomment'];
// Per figure: what the period adds, and ("any") what a ticket must have for the figure to mean something at all.
const rating = (which) => ({ any: RATED, when: (j) => [...during('solved', j), 'satisfaction:' + which, 'satisfaction:' + which + 'withcomment'] });
const ASKS = {
  'tickets-opened': { when: (j) => during('created', j) },
  'tickets-solved': { when: (j) => during('solved', j) },
  'tickets-open': { when: () => OPEN },
  'tickets-open-high': { when: () => [...OPEN, 'priority:high', 'priority:urgent'] },
  'satisfaction-good': rating('good'),
  'satisfaction-bad': rating('bad'),
  // "hours": the tickets counted are then read, and each one's hours to the first reply is a row of its own.
  'first-reply-hours': { hours: true, when: (j) => during('created', j) },
};
const asked = new Map();
const ask = (words) => {
  const query = ['type:ticket', ...words].join(' ');
  asked.set(query, { key: query, query });
  return query;
};
// A date written in a way Zendesk does not take can match nothing, or be left out and match everything. So each date field of a figure
// is first asked something with only one right answer: nothing is from before 1971, and something is from 1971 on.
const EARLY = '1971-01-01';
const DATE_FIELD = /^([a-z_]+)>=/;
const jobs = [];
for (const j of picked.jobs) {
  const spec = Object.prototype.hasOwnProperty.call(ASKS, j.figure.name) ? ASKS[j.figure.name] : null;
  if (!spec) throw new Error('A figure of Pick periods is not one this template asks for. No question was asked.');
  const group = j.figure.args.group;
  if (group !== undefined && !/^[0-9]{1,18}$/.test(group)) throw new Error('A group is not an id of digits. No question was asked.');
  const scope = group === undefined ? [] : ['group:' + group];
  // "Seen": does this login see any such ticket at all, whenever it was? It tells a true 0 from a missing right or a wrong group id.
  const when = spec.when(j);
  const any = [...scope, ...(spec.any || [])];
  const checks = [];
  for (const field of new Set(when.map((c) => (DATE_FIELD.exec(c) || [])[1]).filter(Boolean))) {
    checks.push({ want: 'none', field, key: ask([...any, field + '<' + startOfDay(EARLY)]) });
    checks.push({ want: 'some', field, key: ask([...any, field + '>=' + startOfDay(EARLY)]) });
  }
  jobs.push({ metric: j.metric, period: j.period, name: j.figure.name, note: j.note || '', ask: ask([...scope, ...when]), seen: ask(any), checks, ...(spec.hours ? { hours: true } : {}) });
}
if (asked.size === 0) return [{ json: { idle: true, key: 'idle', query: 'type:ticket created<2000-01-01', jobs } }];
return [...asked.values()].map((q, i) => ({ json: i === 0 ? { ...q, jobs } : q }));
