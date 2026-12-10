// @@LABEL@@ -> Ziffr (spec 0043), the part that is about the source: the records (rows) of one Airtable table become plain rows
// { row, metric, value, period }. The table has the fields metric (the Metric's slug), value (a number field) and,
// optionally, period (a date field holding the period's first day). Field names are read without regard to capitals or
// spaces around them. metric may be a single line text, long text or single select field (all arrive as text); value must
// be a number (a number, currency, percent or rating field, or a formula that gives a number); anything else, such as text
// or a lookup, is left empty, so the row is refused with its number named. Only the day of a date is used (its first ten
// characters). Only the first 500 records are read, as many as Ziffr takes in one batch. No other field is copied out of a
// record. The checks, and what is sent, are in the node after this one.
const MAX_ROWS = 500;
const fieldsOf = (json) => (json && typeof json.fields === 'object' && json.fields !== null ? json.fields : json || {});
const text = (v) => (typeof v === 'string' ? v : undefined);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const day = (v) => (typeof v === 'string' && v !== '' ? v.slice(0, 10) : undefined);
const rows = $input.all().slice(0, MAX_ROWS).map((item, n) => {
  const f = Object.fromEntries(Object.entries(fieldsOf(item.json)).map(([k, v]) => [String(k).trim().toLowerCase(), v]));
  return { row: n + 1, metric: text(f.metric), value: num(f.value), period: day(f.period) };
});
return [{ json: { rows, none: 'No record holds a Metric slug and a number: the table has the fields metric (text), value (number) and, if you like, period (date).' } }];
