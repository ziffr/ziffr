// The code of the "Figures" box in the workflow of "Connect your Excel workbook" and "Connect your Google Sheet"
// (spec 0145; GLOSSARY: Automation Template, Metric). It runs in the person's n8n, not here: it reads the tab "Ziffr"
// and turns it into the rows the "Shape values" box checks and sends.
// Security: it sends only numbers of the Feed (matched by name against what Ziffr lists for the key); any other name is
// reported in the run and nothing is made for it. No other cell leaves the person's n8n.

/** The plain JavaScript of the box. Two layouts: columns Name, Period, Value; or Name down and periods across. */
export const TAB_READER_CODE = String.raw`// Reads the tab "Ziffr": columns Name, Period, Value, or names down and months across.
const given = $input.first().json;
const known = (($('What is filled').first().json.metrics || {}).items) || [];
const key = (s) => String(s).normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
const byName = new Map();
for (const m of known) byName.set(key(m.name), byName.has(key(m.name)) ? null : m);
const blank = { v: '', date: false, percent: false };
let top = 0;
let grid = [];
if (Array.isArray(given.sheets)) {
  const data = (given.sheets[0] && given.sheets[0].data && given.sheets[0].data[0]) || {};
  top = data.startRow || 0;
  grid = (data.rowData || []).map((r) => (r.values || []).map((c) => {
    const e = c.effectiveValue || {};
    const type = ((c.effectiveFormat || {}).numberFormat || {}).type || '';
    const v = e.numberValue !== undefined ? e.numberValue : e.stringValue !== undefined ? e.stringValue : e.errorValue ? '#error' : '';
    return { v, date: type === 'DATE' || type === 'DATE_TIME', percent: type === 'PERCENT' };
  }));
} else {
  top = given.rowIndex || 0;
  grid = (given.values || []).map((r, i) => r.map((v, j) => {
    const format = String(((given.numberFormat || [])[i] || [])[j] || '').replace(/\[[^\]]*\]|"[^"]*"/g, '');
    return { v, date: typeof v === 'number' && /[dmy]/i.test(format) && !/[0#]/.test(format), percent: format.includes('%') };
  }));
}
const MONTHS = { jan: 1, feb: 2, mar: 3, 'mär': 3, apr: 4, may: 5, mai: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, okt: 10, nov: 11, dec: 12, dez: 12 };
const day = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).toISOString().slice(0, 10);
const year = (y) => (y.length === 2 ? 2000 + Number(y) : Number(y));
// The day a period cell stands for, '' for an empty cell, null when it is no period.
const readDay = (cell) => {
  if (typeof cell.v === 'number') {
    if (cell.date && cell.v > 60 && cell.v < 2958466) return new Date(Date.UTC(1899, 11, 30) + Math.floor(cell.v) * 86400000).toISOString().slice(0, 10);
    return cell.v >= 1990 && cell.v <= 2100 && Number.isInteger(cell.v) ? day(cell.v, 1, 1) : null;
  }
  const s = String(cell.v).trim().toLowerCase();
  let x;
  if (s === '') return '';
  if ((x = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/))) return day(Number(x[1]), Number(x[2]), Number(x[3] || 1));
  if ((x = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/))) return day(Number(x[3]), Number(x[2]), Number(x[1]));
  if ((x = s.match(/^(\d{1,2})[./](\d{4})$/))) return day(Number(x[2]), Number(x[1]), 1);
  if ((x = s.match(/^(\p{L}{3,})\.?[ -]'?(\d{4}|\d{2})$/u)) && MONTHS[x[1].slice(0, 3)]) return day(year(x[2]), MONTHS[x[1].slice(0, 3)], 1);
  if ((x = s.match(/^q([1-4])[ /-]?(\d{4})$/))) return day(Number(x[2]), Number(x[1]) * 3 - 2, 1);
  if ((x = s.match(/^(\d{4})$/))) return day(Number(x[1]), 1, 1);
  return null;
};
// The first day of the Metric's period that holds that day.
const startOf = (iso, period) => {
  const d = new Date(iso + 'T00:00:00Z');
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  if (period === 'week') return day(y, m, d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  if (period === 'month') return day(y, m, 1);
  if (period === 'quarter') return day(y, m - ((m - 1) % 3), 1);
  if (period === 'year') return day(y, 1, 1);
  return iso;
};
const readValue = (cell) => {
  if (typeof cell.v === 'number') return cell.percent ? Math.round(cell.v * 1e12) / 1e10 : cell.v;
  let s = String(cell.v).replace(/[\s\u00a0'€$£%]|CHF|EUR|USD|GBP/g, '');
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
  else if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
  return s;
};
const at = (r, i) => r[i] || blank;
const word = (c) => key(c.v);
const rows = [];
const skipped = [];
const unknown = new Set();
const twice = new Set();
const add = (row, nameCell, periodCell, valueCell) => {
  const name = String(nameCell.v).trim();
  if (name === '' || valueCell.v === '') return;
  const m = byName.get(key(name));
  if (!m) {
    (m === null ? twice : unknown).add(name);
    skipped.push({ row, metric: name.slice(0, 80), why: m === null ? 'two numbers in Ziffr have this name' : 'Ziffr does not know this name among the numbers of this file' });
    return;
  }
  const d = periodCell ? readDay(periodCell) : '';
  if (d === null) { skipped.push({ row, metric: m.slug, why: 'the period is not one Ziffr can read' }); return; }
  rows.push({ row, metric: m.slug, value: readValue(valueCell), period: d === '' ? '' : startOf(d, m.period) });
};
let layout = null;
for (let h = 0; h < Math.min(grid.length, 10) && !layout; h++) {
  const head = grid[h];
  const n = head.findIndex((c) => word(c) === 'name');
  const v = head.findIndex((c) => word(c) === 'value');
  const p = head.findIndex((c) => word(c) === 'period');
  if (n >= 0 && v >= 0) layout = () => grid.slice(h + 1).forEach((r, i) => add(top + h + i + 2, at(r, n), p >= 0 ? at(r, p) : null, at(r, v)));
  else {
    const first = n >= 0 ? n : 0;
    const across = head.map((c, i) => [i, i > first && c.v !== '' ? readDay(c) : null]).filter(([, d]) => d);
    if (across.length && (n >= 0 || at(head, first).v === '')) {
      layout = () => grid.slice(h + 1).forEach((r, i) => across.forEach(([c]) => add(top + h + i + 2, at(r, first), at(head, c), at(r, c))));
    }
  }
}
if (!layout) throw new Error('The tab "Ziffr" needs the columns Name, Period and Value, or names down the first column and months across the first row.');
layout();
const list = (names) => [...names].slice(0, 20).join(', ') + '.';
const notKnown = (unknown.size ? ' Names Ziffr does not know: ' + list(unknown) : '') + (twice.size ? ' Two numbers in Ziffr have the same name (rename one): ' + list(twice) : '');
return [{ json: { rows, skipped, none: 'No number to send from the tab "Ziffr".' + notKnown } }];`;
