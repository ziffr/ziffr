// Shape values (spec 0043): the one node every Feed template shares. The source node before it hands over plain rows
// { metric, value, period?, row? } and nothing else; this node is what makes them safe to send, whatever the source is:
//  - each row is checked as Ziffr would check it (a Metric slug, a plain number, a period written as a day), a row that fails is
//    skipped and said so, and at most 500 are sent;
//  - the same Metric and period twice: a State Feed takes all those rows as one set, and the Metric's own rule makes the figure of them
//    (added up under "Sum"). Nothing is added up here. A set goes whole or not at all: when one of its rows cannot be read, none of
//    them is sent, or the figure would be too low. A Feed that keeps every value (Events) takes the first such row and skips the others,
//    since it would count them one by one again in every run;
//  - Ziffr is asked which periods already hold a value (the node "What is filled", GET /api/v1/feed, as @ziffr/feed-kit does) and a
//    past period that has one is not sent again, so a rerun, a manual run or a later run never overwrites, adds to or doubles what
//    is there, whatever the Metric's Submission Rule; the current period is always sent, since its value may still change;
//  - the key is made from the figures, so a retried call records nothing twice. For a State Feed it also holds the run: an identical
//    set writes nothing there anyway, and figures that go back to an earlier set within 24 hours (100, 120, 100) must be taken, not
//    answered from Ziffr's memory of the key. A Feed that keeps every value (Events) is keyed by the figures alone, so a second run
//    of the same figures is not recorded again.
// Only { metric, period, value, note } leaves: no other field of a row is read.
@@REFUSAL@@
const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const NUMBER = /^-?\d+(\.\d+)?$/;
const MAX_ITEMS = 500;
const given = $input.first().json;
const rows = Array.isArray(given.rows) ? given.rows : [];
const skipped = Array.isArray(given.skipped) ? [...given.skipped] : [];
const overview = $('What is filled').first().json;
checkFeedAnswer([overview]);
const listed = overview && overview.metrics && Array.isArray(overview.metrics.items) ? overview.metrics.items : [];
if (overview && overview.metrics && overview.metrics.next) throw new Error('This Feed submits to more than 100 Metrics; this template reads that many at most (use a second Feed for the rest). No figure was sent.');
const metricOf = new Map(listed.map((m) => [m.slug, m]));
const items = [];
const groups = new Map();
// Rows that spoil a State Feed's set: by Metric and period, or by Metric when the period cannot be read.
const broken = new Set();
const state = overview && overview.update_mode === 'state';
rows.forEach((r, n) => {
  const row = r.row ?? n + 1;
  const metric = String(r.metric ?? '').trim();
  const raw = typeof r.value === 'number' ? String(r.value) : String(r.value ?? '').trim();
  const period = String(r.period ?? '').trim();
  if (metric === '' && raw === '' && period === '') return;
  if (!SLUG.test(metric)) { skipped.push({ row, why: 'the metric is not a Metric slug' }); return; }
  // A row without a period is for the Metric's current period, so it counts as that period.
  const known = metricOf.get(metric);
  const day = period !== '' ? period : (known && known.current) || '';
  const at = metric + '/' + day;
  if (!NUMBER.test(raw)) { broken.add(period !== '' && !DAY.test(period) ? metric : at); skipped.push({ row, metric, why: 'the value is not a plain number' }); return; }
  if (period !== '' && !DAY.test(period)) { broken.add(metric); skipped.push({ row, metric, why: 'the period is not a day written YYYY-MM-DD' }); return; }
  if (known && period !== '' && period > known.current) { skipped.push({ row, metric, why: 'the period is in the future, which Ziffr does not take' }); return; }
  const group = groups.get(at) || [];
  if (group.length && !state) { skipped.push({ row, metric, why: 'the same Metric and period appear twice' }); return; }
  // A Value Note (such as a late snapshot's "Approximate: filed 4 days late ...") goes with the value, at most 1,000 characters.
  const note = @@NOTES@@ && typeof r.note === 'string' ? r.note.trim().slice(0, 1000) : '';
  // For a State Feed the current period is written out, so that rows with and without it make one set, not two that replace each other.
  const sent = state ? day : period;
  group.push({ row, metric, item: { metric, ...(sent === '' ? {} : { period: sent }), value: Number(raw), ...(note !== '' ? { note } : {}) } });
  groups.set(at, group);
});
for (const [at, group] of groups) {
  const why = state && (broken.has(at) || broken.has(group[0].metric)) ? 'another row for the same Metric and period could not be read, so none of them was sent'
    : items.length + group.length > MAX_ITEMS ? 'more than ' + MAX_ITEMS + ' rows' : '';
  if (why) group.forEach((g) => skipped.push({ row: g.row, metric: g.metric, why }));
  else items.push(...group.map((g) => g.item));
}
if (items.length === 0) throw new Error(String(given.none || 'No figure to send: nothing holds a Metric slug and a number.'));

const send = items.filter((i) => {
  const m = metricOf.get(i.metric);
  return !(m && i.period && i.period !== m.current && Array.isArray(m.filled) && m.filled.includes(i.period));
});
const settled = items.length - send.length;
if (send.length === 0) return [];

let h = 5381;
const body = JSON.stringify(send);
for (let i = 0; i < body.length; i++) h = ((h * 33) ^ body.charCodeAt(i)) >>> 0;
const run = overview && overview.update_mode === 'state' ? '-' + $execution.id : '';
const key = '@@SYSTEM@@-' + h.toString(36) + '-' + send.length + run;
return [{ json: { items: send, skipped, settled, key } }];
