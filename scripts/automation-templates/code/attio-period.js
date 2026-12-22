// Which quarter, which Fiscal Year, in the time zone of the Settings node (the Attio forecast template). The figures are for the
// quarter that is running now, as they stand now: they are filed under the quarter's first day, the year's under the Fiscal
// Year's first day, and every run sends them again: this Feed is set to State, so a later run replaces the earlier figures and
// an identical one changes nothing. Quarters are counted from the month your Workspace's year starts in, which Ziffr says.
// Closed won and lost are also filed under the first day of each earlier quarter of the Fiscal Year (deals closed inside that quarter).
// Next quarter's figures are filed under the current quarter too, as Metrics of their own: Ziffr takes no period that has not begun.
const DAY = 86400000;
const s = $('Settings').first().json;
const zone = String(s.timeZone ?? '').trim();
let clock;
try {
  if (zone === '') throw new Error('empty');
  clock = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
} catch {
  throw new Error('Settings: timeZone is not a time zone. Write it like Europe/Berlin, America/New_York or UTC.');
}
// The time of day a clock in that zone shows at an instant, written as if it were UTC.
const wall = (at) => {
  const p = Object.fromEntries(clock.formatToParts(new Date(at)).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
};
// The instant a day begins in that zone (asked twice, since the clocks may change in between).
const startOfDay = (day) => {
  const guess = day - (wall(day) - day);
  return day - (wall(guess) - guess);
};
const iso = (day) => new Date(day).toISOString().slice(0, 10);

const nowMs = Date.now();
const today = Math.floor(wall(nowMs) / DAY) * DAY;

// Every page of the Feed's Metrics (the reader pages through them); the Feed's own facts are the same on each page.
const pages = $('What is filled').all().map((i) => i.json);
const overview = pages[0] ?? {};
// Only a State Feed takes the figures as they stand now and replaces the earlier ones; an Events Feed would add every run's figures up.
if (overview.update_mode !== 'state') throw new Error('This Feed is not set to State (Ziffr says ' + String(overview.update_mode ?? 'nothing').slice(0, 20) + '). Open the Feed in Ziffr under Settings, Feeds and set how it updates to State: this template sends the figures as they stand now, again and again. No figure was sent.');
const yearStart = overview.year_start_month;
if (!Number.isInteger(yearStart) || yearStart < 1 || yearStart > 12) throw new Error('Ziffr did not say which month your year starts in; check the Ziffr address and the Feed Key. No figure was sent.');
const now = new Date(today);
const into = (now.getUTCMonth() - (yearStart - 1) + 12) % 12;
const quarterFirst = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (into % 3), 1);
const yearFirst = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - into, 1);
const month = (day, n) => { const d = new Date(day); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1); };
const nextFirst = month(quarterFirst, 3);
const nextEnd = month(quarterFirst, 6);
const period = iso(quarterFirst);
// Every quarter of the Fiscal Year so far, the one running last (at most four): Closed won and Closed lost are filed under each.
const quarters = [];
for (let first = yearFirst; first <= quarterFirst; first = month(first, 3)) quarters.push({ first: iso(first), last: iso(month(first, 3) - DAY), fromMs: startOfDay(first), beforeMs: startOfDay(month(first, 3)) });

// Every Metric named here is quarterly (the year's are yearly), and Ziffr must count the same period as this run does.
const FIGURES = ['closedWon', 'closedLost', 'pipeline', 'commit', 'worst', 'best', 'yearWon', 'yearLost', 'nextPipeline', 'nextCommit', 'nextWorst', 'nextBest'];
const wanted = new Map();
for (const f of FIGURES) {
  wanted.set(String(s[f + 'Metric'] ?? '').trim(), f);
  for (const line of [].concat($('Owners').first().json.owners ?? [])) if (line && line[f] !== undefined) wanted.set(String(line[f]).trim(), f);
}
const listed = pages.flatMap((pg) => (pg && pg.metrics && Array.isArray(pg.metrics.items) ? pg.metrics.items : []));
for (const m of listed.filter((x) => wanted.has(x.slug))) {
  const year = wanted.get(m.slug).startsWith('year');
  if (m.period !== (year ? 'year' : 'quarter')) throw new Error('The Metric ' + m.slug + ' is not ' + (year ? 'yearly' : 'quarterly') + '. ' + (year ? 'The Closed this year figure is yearly: use a yearly Metric' : 'These figures are quarterly: use quarterly Metrics') + '. No figure was sent.');
  const want = year ? iso(yearFirst) : period;
  if (typeof m.current === 'string' && m.current !== want) throw new Error('Ziffr counts the ' + (year ? 'year' : 'quarter') + ' of ' + m.slug + ' as starting ' + m.current + ', this run as starting ' + want + ' (Ziffr counts days in its server\'s time, normally UTC). Run this again in a few hours. No figure was sent.');
}
// The Metrics of the Feed that carry a figure (their figure text in Ziffr is a figure name, or the name narrowed to a salesperson:
// name:owner=<id>). Whoever may edit the Feed's Metrics can set that text, so a wrong one never stops the run for everybody:
// that Metric is left out and the run says why. Only what the Settings and Owners name is a hard stop (above). Names are matched
// exactly, the owner id has to look like an id and is only compared later, never put into a request.
const ALL = [...FIGURES, 'pipelineDeals', 'commitDeals', 'nextPipelineDeals', 'nextCommitDeals', 'closedWonCommit', 'closedWonDeals', 'closedLostDeals', 'yearWonDeals', 'yearLostDeals',
  'closedWonCycleAvg', 'closedWonCycleMedian', 'closedLostCycleAvg', 'closedLostCycleMedian', 'yearWonCycleAvg', 'yearWonCycleMedian', 'yearLostCycleAvg', 'yearLostCycleMedian'];
const SLUGRE = /^[a-z0-9][a-z0-9-]{0,99}$/;
const OWNERRE = /^[A-Za-z0-9-]{1,40}$/;
const given = (v) => v !== undefined && v !== null && String(v).trim() !== '' && !String(v).trim().startsWith('REPLACE-WITH-');
const feed = [];
const feedSkipped = [];
const skipFeed = (slug, why) => feedSkipped.push('The Metric ' + String(slug).slice(0, 60) + ' is left out: ' + why);
const taken = new Map();
for (const m of listed) {
  if (typeof m?.figure !== 'string' || m.figure === '') continue;
  const slug = typeof m.slug === 'string' ? m.slug : '';
  const [name, ...narrow] = m.figure.split(':');
  if (!SLUGRE.test(slug)) continue;
  if (wanted.has(slug)) continue; // named in Settings or Owners: checked above
  if (!ALL.includes(name)) { skipFeed(slug, 'its figure “' + m.figure.slice(0, 40) + '” is not one this template reads.'); continue; }
  let owner = '';
  if (narrow.length) {
    const mt = narrow.length === 1 ? /^owner=(.+)$/.exec(narrow[0]) : null;
    if (!mt || !OWNERRE.test(mt[1])) { skipFeed(slug, 'its figure “' + m.figure.slice(0, 40) + '” is not ' + name + ' or ' + name + ':owner=<id>.'); continue; }
    owner = mt[1];
  }
  const year = name.startsWith('year');
  if (m.period !== (year ? 'year' : 'quarter')) { skipFeed(slug, name + ' is a ' + (year ? 'yearly' : 'quarterly') + ' figure and the Metric is not.'); continue; }
  const want = year ? iso(yearFirst) : period;
  if (typeof m.current === 'string' && m.current !== want) { skipFeed(slug, 'Ziffr counts its ' + (year ? 'year' : 'quarter') + ' as starting ' + m.current + ', this run as starting ' + want + '; the next run is fine.'); continue; }
  const needs = name.includes('ommit') ? ['commitAttribute', 'commit flag'] : /^(worst|nextWorst)$/.test(name) ? ['worstAttribute', 'worst-case value'] : /^(best|nextBest)$/.test(name) ? ['bestAttribute', 'best-case value'] : null;
  if (needs && !given(s[needs[0]])) { skipFeed(slug, name + ' needs Settings: ' + needs[0] + ' (the ' + needs[1] + ' of your deals), which is not set.'); continue; }
  // The Settings or a line of Owners already fills this figure with another Metric: they win.
  const lines = [].concat($('Owners').first().json.owners ?? []);
  const filled = owner ? lines.some((l) => l && String(l.owner ?? '').trim() === owner && given(l[name])) : given(s[name + 'Metric']);
  if (filled) { skipFeed(slug, name + ' is already filled by the Settings or Owners with another Metric.'); continue; }
  const key = owner + '|' + name;
  if (taken.has(key)) { taken.get(key).clash = true; skipFeed(slug, 'another Metric of the Feed has the same figure ' + m.figure.slice(0, 40) + '.'); continue; }
  const row = { slug, figure: name, owner, clash: false };
  taken.set(key, row);
  feed.push(row);
}
// A figure two Metrics claim is given to neither.
for (const row of feed.filter((r) => r.clash)) skipFeed(row.slug, 'another Metric of the Feed has the same figure.');
const feedOk = feed.filter((r) => !r.clash).map(({ slug, figure, owner }) => ({ slug, figure, owner }));
@@CHECK@@
return [{ json: {
  feed: feedOk,
  feedSkipped,
  period,
  quarterFirst: period,
  quarterLast: iso(nextFirst - DAY),
  nextFirst: iso(nextFirst),
  nextLast: iso(nextEnd - DAY),
  yearFirst: iso(yearFirst),
  quarters,
  today: iso(today),
  // The same bounds as instants, for deals that keep dates with a time of day.
  nowMs,
  fromMs: startOfDay(quarterFirst),
  beforeMs: startOfDay(nextFirst),
  nextBeforeMs: startOfDay(nextEnd),
  yearFromMs: startOfDay(yearFirst),
} }];
