// HubSpot (spec 0130): the two deal searches, written from the days the period helper worked out for the jobs of "Pick periods". The figure text
// of a Metric is data and never gets here: a job carries only a figure name of the template's table and, for a salesperson, an id the table
// checked as digits. The id is not put into a search at all: the searches read every owner and the node "Figures" picks the owner's deals, so
// nothing but days (as milliseconds) and fixed words is written. One read of won deals covers every period the jobs need, and Figures sorts
// the deals into the periods by their closing day. When no job needs a read, that read asks for one day only and its answer is not used.
const s = $('Settings').first().json;
const picked = $('Pick periods').first().json;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86400000;
// The figures that need the won deals of the period and the open deals as they stand (see "Figures").
const READS = { closed: { won: true }, pipeline: { open: true }, commit: { won: true, open: true }, 'best-case': { won: true, open: true } };
const zone = String(s.timeZone || 'UTC').trim() || 'UTC';
let clock;
try {
  clock = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
} catch {
  throw new Error('Settings: timeZone is not a time zone. Write it like Europe/Berlin, America/New_York or UTC.');
}
// The time of day a clock in that zone shows at an instant, written as if it were UTC.
const wall = (at) => {
  const p = Object.fromEntries(clock.formatToParts(new Date(at)).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
};
// The instant a calendar day begins in that zone (asked twice, since the clocks may change in between).
const startOfDay = (ms) => {
  const guess = ms - (wall(ms) - ms);
  return ms - (wall(guess) - guess);
};
const dayMs = (day) => {
  if (!DAY.test(String(day))) throw new Error('A period of Pick periods is not written as days. No search was made.');
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const windows = {};
let from = Infinity;
let before = -Infinity;
let needWon = false;
let needOpen = false;
// A quarter-to-date figure takes only the open deals that close by its quarter's end: the instant the day after it begins.
const limits = {};
for (const j of picked.jobs) {
  // Fail closed: a figure this table does not know would read nothing and file a wrong number.
  const need = READS[j.figure.name];
  if (!need) throw new Error('The figure ' + String(j.figure.name).slice(0, 40) + ' is not one this template reads. No search was made.');
  if (need.open) needOpen = true;
  if (need.open && j.until) limits[j.until] = startOfDay(dayMs(j.until) + DAY_MS);
  if (!need.won) continue;
  needWon = true;
  const w = [startOfDay(dayMs(j.from)), startOfDay(dayMs(j.to) + DAY_MS)];
  windows[j.from + '|' + j.to] = w;
  from = Math.min(from, w[0]);
  before = Math.max(before, w[1]);
}
const is = (propertyName, value) => ({ propertyName, operator: 'EQ', value });
const closing = (a, b) => [{ propertyName: 'closedate', operator: 'GTE', value: String(a) }, { propertyName: 'closedate', operator: 'LT', value: String(b) }];
const search = (filters) => ({ filterGroups: [{ filters }], properties: ['amount', 'amount_in_home_currency', 'deal_currency_code', 'hubspot_owner_id', 'hs_manual_forecast_category', 'closedate'], limit: 200 });
const todayMs = startOfDay(dayMs(picked.today));
const idle = closing(todayMs, todayMs + DAY_MS);
return [{ json: {
  windows,
  limits,
  needWon,
  needOpen,
  won: search([is('hs_is_closed_won', 'true'), ...(needWon ? closing(from, before) : idle)]),
  // Open pipeline is what is open now, whatever its closing day: a snapshot, filed late with a Value Note.
  open: search([is('hs_is_closed', 'false'), ...(needOpen ? [] : idle)]),
} }];
