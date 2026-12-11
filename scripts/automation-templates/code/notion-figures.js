// @@LABEL@@ -> Ziffr (spec 0043), the part that is about the source: the pages (rows) of one Notion database become plain rows
// { row, metric, value, period }. By default the database has the properties metric (the Metric's slug), value (a number
// property) and, optionally, period (a date property holding the period's first day). A database that already exists keeps its
// own property names: the Settings node can name the properties (Metric field, Value field, Period field), map the words in the
// Metric field to Metric slugs (Metric map, a JSON object) and snap each date to the first day of its week, month, quarter or
// year (Period unit). All of these are optional; left empty, the database is read as before. Property names are read without
// regard to capitals or spaces around them. The Metric field may be a title, text or select property; value must be a number
// property (or a formula that gives a number); anything else is left empty, so the row is refused with its number named. Only
// the day of a date is used (its first ten characters); the time and the end of a range are dropped. Only the first 500 pages
// are read, as many as Ziffr takes in one batch. No other property is copied out of a page. The checks, and what is sent, are
// in the node after this one.
const MAX_ROWS = 500;
const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const UNITS = ['day', 'week', 'month', 'quarter', 'year'];
// The Settings node may be missing in a test run of this node alone; every setting then keeps its default.
let s = {};
try { s = $('Settings').first().json || {}; } catch (e) { s = {}; }
const setting = (name) => String(s[name] === undefined || s[name] === null ? '' : s[name]).trim();
const fieldName = (name, fallback) => {
  const v = setting(name);
  if (v === '') return fallback;
  if (v.length > 100) throw new Error('Settings: ' + name + ' is too long (at most 100 characters). Use the name of one Notion property, or leave it empty for ' + fallback + '.');
  return v.toLowerCase();
};
const metricField = fieldName('Metric field', 'metric');
const valueField = fieldName('Value field', 'value');
const periodField = fieldName('Period field', 'period');
const unit = setting('Period unit').toLowerCase();
if (unit !== '' && !UNITS.includes(unit)) throw new Error('Settings: Period unit "' + setting('Period unit').slice(0, 30) + '" is not one of ' + UNITS.join(', ') + '. Leave it empty to use each date as it is.');
let mapped = null;
const mapText = setting('Metric map');
if (mapText !== '') {
  let parsed;
  try { parsed = JSON.parse(mapText); } catch (e) { throw new Error('Settings: Metric map is not valid JSON. It looks like {"Lead":"leads","Won":"deals-won"}: each word in the Metric field, then the Metric\'s slug. Leave it empty to use the words as slugs.'); }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('Settings: Metric map must be one JSON object such as {"Lead":"leads","Won":"deals-won"}.');
  mapped = new Map();
  Object.entries(parsed).slice(0, 1000).forEach(([word, slug]) => {
    if (typeof slug !== 'string' || !SLUG.test(slug)) throw new Error('Settings: Metric map gives "' + String(word).slice(0, 40) + '" something that is not a Metric slug (lower case letters, digits and hyphens).');
    mapped.set(String(word).trim(), slug);
  });
}
const propsOf = (json) => (json && typeof json.properties === 'object' && json.properties !== null ? json.properties : {});
const text = (p) => {
  if (!p) return undefined;
  if (p.type === 'title' || p.type === 'rich_text') return (p[p.type] || []).map((t) => t.plain_text || '').join('');
  if (p.type === 'select') return p.select ? p.select.name : undefined;
  return undefined;
};
const num = (p) => {
  if (!p) return undefined;
  if (p.type === 'number') return typeof p.number === 'number' && Number.isFinite(p.number) ? p.number : undefined;
  if (p.type === 'formula' && p.formula && p.formula.type === 'number') return typeof p.formula.number === 'number' && Number.isFinite(p.formula.number) ? p.formula.number : undefined;
  return undefined;
};
const day = (p) => (p && p.type === 'date' && p.date && p.date.start ? String(p.date.start).slice(0, 10) : undefined);
// The first day of the week (Monday), month, quarter or year that holds the day; a day that is not a real date is left as it is.
const snap = (d) => {
  const m = unit === '' || unit === 'day' || d === undefined ? null : DAY.exec(d);
  if (!m) return d;
  const t = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (t.toISOString().slice(0, 10) !== d) return d;
  const y = t.getUTCFullYear();
  const mo = t.getUTCMonth();
  const first = unit === 'week' ? new Date(t.getTime() - ((t.getUTCDay() + 6) % 7) * 86400000)
    : unit === 'month' ? new Date(Date.UTC(y, mo, 1))
    : unit === 'quarter' ? new Date(Date.UTC(y, mo - (mo % 3), 1))
    : new Date(Date.UTC(y, 0, 1));
  return first.toISOString().slice(0, 10);
};
const skipped = [];
const rows = [];
$input.all().slice(0, MAX_ROWS).forEach((item, n) => {
  const f = Object.fromEntries(Object.entries(propsOf(item.json)).map(([k, v]) => [String(k).trim().toLowerCase(), v]));
  let metric = text(f[metricField]);
  if (mapped !== null && metric !== undefined && metric.trim() !== '') {
    const word = metric.trim();
    if (mapped.has(word)) metric = mapped.get(word);
    else if (!SLUG.test(word)) { skipped.push({ row: n + 1, why: 'the Metric "' + word.slice(0, 40) + '" has no entry in Metric map and is not a Metric slug' }); return; }
    else metric = word;
  }
  rows.push({ row: n + 1, metric, value: num(f[valueField]), period: snap(day(f[periodField])) });
});
const none = 'No page holds a Metric slug and a number: the database has the properties ' + metricField + ' (text), ' + valueField + ' (number) and, if you like, ' + periodField + ' (date).';
const why = skipped.slice(0, 5).map((k) => 'Row ' + k.row + ': ' + k.why + '.').join(' ');
return [{ json: { rows, skipped, none: why === '' ? none : none + ' ' + why } }];
