// @@LABEL@@ -> Ziffr (spec 0043), the part that is about the source: the pages (rows) of one Notion database become plain rows
// { row, metric, value, period }. The database has the properties metric (the Metric's slug), value (a number property) and,
// optionally, period (a date property holding the period's first day). Property names are read without regard to capitals or
// spaces around them. metric may be a title, text or select property; value must be a number property (or a formula that gives
// a number); anything else is left empty, so the row is refused with its number named. Only the day of a date is used (its
// first ten characters); the time and the end of a range are dropped. No other property is copied out of a page. The checks,
// and what is sent, are in the node after this one.
const text = (p) => {
  if (!p) return undefined;
  if (p.type === 'title' || p.type === 'rich_text') return (p[p.type] || []).map((t) => t.plain_text || '').join('');
  if (p.type === 'select') return p.select ? p.select.name : undefined;
  return undefined;
};
const num = (p) => {
  if (!p) return undefined;
  if (p.type === 'number') return p.number === null ? undefined : p.number;
  if (p.type === 'formula' && p.formula && p.formula.type === 'number') return p.formula.number === null ? undefined : p.formula.number;
  return undefined;
};
const day = (p) => (p && p.type === 'date' && p.date && p.date.start ? String(p.date.start).slice(0, 10) : undefined);
const rows = $input.all().map((item, n) => {
  const props = Object.fromEntries(Object.entries(item.json.properties || {}).map(([k, v]) => [String(k).trim().toLowerCase(), v]));
  return { row: n + 1, metric: text(props.metric), value: num(props.value), period: day(props.period) };
});
return [{ json: { rows, none: 'No page holds a Metric slug and a number: the database has the properties metric (text), value (number) and, if you like, period (date).' } }];
