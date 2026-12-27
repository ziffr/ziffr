// Google Forms -> Ziffr (spec 0133): the figures of the jobs of "Pick periods", made from the answers of the form's response sheet.
// "Read the form answers" hands over one item for each response (a row of the sheet, keyed by its header). This node:
//  - reads the period of each response from the period column (Settings: periodColumn, default Timestamp) in any spelling it knows
//    (a date, 2026-11, November 2026, 11/2026, Q4 2026, a year, an ISO week); a response with no period or one it cannot read is left out and counted;
//  - makes one figure for each job from the responses whose period lies inside the job's period:
//    count (all responses), count:<question>, avg:, sum:, min:, max: of a question, share:<question>=<answer> (the percent who gave that answer);
//  - the question is written in small letters with hyphens (its header, "Satisfaction score" is satisfaction-score), because a figure is written so;
//  - a period no response falls in gets no value (not 0): Ziffr cannot tell an empty month from a wrong column.
// Every response counts, whoever sent it and however often (no duplicates are removed). Numbers are read both ways ("1.234,5" and "1,234.5").
// A run with nothing to do (every period already has a value) ends here quietly. Only the rows are sent to Ziffr: no answer leaves n8n.
@@PERIODS@@
const s = $('Settings').first().json;
const picked = $('Pick periods').first().json;
if (picked.jobs.length === 0) return [];
const MAX_ROWS = 50000;
const MAX_COLUMNS = 200;
const MAX_CELL = 200;
const setting = (name, fallback) => { const v = String(s[name] ?? '').trim(); return v === '' || /^REPLACE-WITH/.test(v) ? fallback : v; };
const periodColumn = setting('periodColumn', 'Timestamp');
const numberFormat = setting('numberFormat', 'auto').toLowerCase();
const dateOrder = setting('dateOrder', 'month-first').toLowerCase();
if (!['auto', 'us', 'european'].includes(numberFormat)) throw new Error('Settings: numberFormat is auto, us (1,234.5) or european (1.234,5).');
if (!['month-first', 'day-first'].includes(dateOrder)) throw new Error('Settings: dateOrder is month-first (12/05/2026 is 5 December) or day-first (12/05/2026 is 12 May).');

const items = $('Read the form answers').all().map((i) => i.json).filter((j) => j && Object.keys(j).length > 0);
// A sheet with no response yet has nothing to add up: that is not a failure.
if (items.length === 0) return [];
if (items.length > MAX_ROWS) throw new Error('The sheet holds ' + items.length + ' responses; this template reads at most ' + MAX_ROWS + '. Archive the old ones (copy them to another tab) and run again. No figure was sent.');
const headers = [...new Set(items.slice(0, 50).flatMap((j) => Object.keys(j)))].filter((h) => h !== 'row_number');
if (headers.length > MAX_COLUMNS) throw new Error('The sheet has ' + headers.length + ' columns; this template reads at most ' + MAX_COLUMNS + '.');
const slug = (t) => String(t ?? '').toLowerCase().replace(/ß/g, 'ss').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
// What a cell looks like, never what it says: letters become a, digits 9. Survey answers must not reach run logs or notes.
const shape = (v) => String(v).slice(0, 12).replace(/\p{L}|\p{M}/gu, 'a').replace(/\p{N}/gu, '9').replace(/[^a9 .,:;%()+\-\/]/gu, '?');
const cell = (item, header) => { const v = item[header]; return v === undefined || v === null ? '' : typeof v === 'number' ? v : String(v).trim().slice(0, MAX_CELL); };
const periodHeader = headers.find((h) => h === periodColumn) ?? headers.find((h) => h.trim().toLowerCase() === periodColumn.toLowerCase()) ?? headers.find((h) => slug(h) === slug(periodColumn));
if (periodHeader === undefined) throw new Error('Settings: periodColumn "' + periodColumn + '" is not a header of the sheet. The headers are: ' + headers.slice(0, 15).join(', ') + (headers.length > 15 ? ', and more' : '') + '. No figure was sent.');

const pad = (n) => String(n).padStart(2, '0');
const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const MONTH_WORDS = { jan: 1, january: 1, januar: 1, feb: 2, february: 2, februar: 2, mar: 3, march: 3, maerz: 3, marz: 3, mrz: 3, apr: 4, april: 4, may: 5, mai: 5, jun: 6, june: 6, juni: 6, jul: 7, july: 7, juli: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, okt: 10, oktober: 10, nov: 11, november: 11, dec: 12, december: 12, dez: 12, dezember: 12 };
const monthOf = (word) => { const k = String(word).toLowerCase().replace(/ä/g, 'ae').replace(/\./g, ''); return Object.prototype.hasOwnProperty.call(MONTH_WORDS, k) ? MONTH_WORDS[k] : 0; };
const okYear = (y) => y >= 1900 && y <= 2200;
const day = (y, m, d) => (okYear(y) && m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m) ? { from: y + '-' + pad(m) + '-' + pad(d), to: y + '-' + pad(m) + '-' + pad(d) } : null);
const month = (y, m) => (okYear(y) && m >= 1 && m <= 12 ? { from: y + '-' + pad(m) + '-01', to: y + '-' + pad(m) + '-' + pad(daysIn(y, m)) } : null);
const quarter = (y, q) => (okYear(y) ? { from: y + '-' + pad(q * 3 - 2) + '-01', to: y + '-' + pad(q * 3) + '-' + pad(daysIn(y, q * 3)) } : null);
const isoWeek = (y, w) => {
  if (!okYear(y) || w < 1 || w > 53) return null;
  const jan4 = y + '-01-04';
  const monday = addDays(jan4, -((weekdayOf(jan4) + 6) % 7) + (w - 1) * 7);
  return { from: monday, to: addDays(monday, 6) };
};
/** A slash or dash date "a/b/yyyy": a number above 12 settles the order, else the Settings do. */
const slashDay = (a, b, y) => {
  if (a > 12) return day(y, b, a);
  if (b > 12) return day(y, a, b);
  return dateOrder === 'day-first' ? day(y, b, a) : day(y, a, b);
};
/** A sheet that hands over a date as its serial number (days since 1899-12-30). */
const serial = (n) => { const d = addDays('1899-12-30', Math.floor(n)); return d >= '1900-01-01' && d <= '2200-12-31' ? { from: d, to: d } : null; };
/** The period an answer names as { from, to } (first and last day), or null when it names none. */
function parsePeriod(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 20000 && raw < 80000 ? serial(raw) : null;
  const t = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (t === '' || t.length > 60) return null;
  let m;
  if (/^\d{5}(\.\d+)?$/.test(t)) return serial(Number(t));
  if ((m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(t))) return day(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{4})[-\/.](\d{1,2})$/.exec(t))) return month(+m[1], +m[2]);
  if ((m = /^(\d{4})[- ]?W(\d{1,2})$/i.exec(t))) return isoWeek(+m[1], +m[2]);
  if ((m = /^(?:KW|CW|W|week|woche) ?(\d{1,2})[ \/,-]+(\d{4})$/i.exec(t))) return isoWeek(+m[2], +m[1]);
  if ((m = /^(\d{4}) ?(?:KW|CW|week|woche) ?(\d{1,2})$/i.exec(t))) return isoWeek(+m[1], +m[2]);
  if ((m = /^Q([1-4])[ \/,.-]*(\d{4})$/i.exec(t))) return quarter(+m[2], +m[1]);
  if ((m = /^(\d{4})[ \/,.-]*Q([1-4])$/i.exec(t))) return quarter(+m[1], +m[2]);
  if ((m = /^([^\d\s,.\/-]+\.?),? ?(\d{4})$/.exec(t)) && monthOf(m[1])) return month(+m[2], monthOf(m[1]));
  if ((m = /^(\d{1,2})\.? ([^\d\s,.\/-]+\.?),? (\d{4})(?: .*)?$/.exec(t)) && monthOf(m[2])) return day(+m[3], monthOf(m[2]), +m[1]);
  if ((m = /^([^\d\s,.\/-]+\.?) (\d{1,2}),? (\d{4})(?: .*)?$/.exec(t)) && monthOf(m[1])) return day(+m[3], monthOf(m[1]), +m[2]);
  if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:[ ,T].*)?$/.exec(t))) return day(+m[3], +m[2], +m[1]);
  if ((m = /^(\d{1,2})\.(\d{4})$/.exec(t))) return month(+m[2], +m[1]);
  if ((m = /^(\d{1,2})\/(\d{4})$/.exec(t))) return month(+m[2], +m[1]);
  if ((m = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})(?:[ ,T].*)?$/.exec(t))) return slashDay(+m[1], +m[2], +m[3]);
  if ((m = /^(\d{4})$/.exec(t)) && okYear(+m[1])) return { from: m[1] + '-01-01', to: m[1] + '-12-31' };
  return null;
}
/** A number as people write it, or null. Both "1.234,5" and "1,234.5" are read: auto takes the last separator as the decimal one. */
function parseNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let t = String(v ?? '').trim();
  if (t === '') return null;
  const negative = /^\(.+\)$/.test(t) || /^[-−]/.test(t);
  t = t.replace(/[\s\u00a0\u202f'’]/g, '').replace(/CHF|EUR|USD|GBP|[€$£¥%()+\-−]/gi, '');
  if (!/^[0-9.,]+$/.test(t) || !/[0-9]/.test(t)) return null;
  const dots = (t.match(/\./g) || []).length;
  const commas = (t.match(/,/g) || []).length;
  let decimal = '';
  if (numberFormat === 'us') decimal = '.';
  else if (numberFormat === 'european') decimal = ',';
  else if (dots > 0 && commas > 0) decimal = t.lastIndexOf('.') > t.lastIndexOf(',') ? '.' : ',';
  else if (dots + commas === 1) {
    const sep = dots === 1 ? '.' : ',';
    const [before, after] = t.split(sep);
    // 1.234 and 1,234 are a thousand and so on; 0.123 and 12.34 are decimals. Set numberFormat when your numbers differ.
    decimal = after.length === 3 && before.length >= 1 && before.length <= 3 && before[0] !== '0' ? '' : sep;
  }
  const thousands = decimal === '.' ? ',' : decimal === ',' ? '.' : null;
  let plain = thousands !== null ? t.split(thousands).join('') : t.replace(/[.,]/g, '');
  if (decimal !== '') {
    if ((plain.split(decimal).length - 1) > 1) return null;
    plain = plain.replace(decimal, '.');
  }
  if (!/^\d*\.?\d+$|^\d+\.$/.test(plain)) return null;
  const n = Number(plain);
  return Number.isFinite(n) && n < 1e15 ? (negative ? -n : n) : null;
}

// Each response with the period it names; the ones that name none are counted and a few are shown.
const responses = [];
const unreadable = [];
items.forEach((item, i) => {
  const raw = cell(item, periodHeader);
  const range = parsePeriod(raw);
  if (range === null) { unreadable.push({ row: i + 2 }); return; }
  responses.push({ item, range });
});
const columns = new Map();
for (const h of headers) { const k = slug(h); if (k !== '') columns.set(k, [...(columns.get(k) ?? []), h]); }

const inside = new Map();
const responsesOf = (from, to) => {
  const key = from + '|' + to;
  if (!inside.has(key)) inside.set(key, responses.filter((r) => r.range.from >= from && r.range.to <= to));
  return inside.get(key);
};
const rows = [];
const mine = [];
let problems = 0;
const skip = (metric, why, problem) => { mine.push({ metric, why }); if (problem) problems++; };
for (const j of picked.jobs) {
  const name = j.figure.name;
  const word = j.figure.args.rest;
  const here = responsesOf(j.from, j.to);
  if (here.length === 0) { skip(j.metric, 'no response names the period ' + j.period + ' (no value is sent, not 0)', false); continue; }
  let value;
  if (name === 'count' && word === undefined) value = here.length;
  else {
    const question = name === 'share' ? word.split('=')[0] : word;
    const found = columns.get(question);
    if (!found) { skip(j.metric, 'the sheet has no question "' + question + '" (a header written in small letters with hyphens). Its questions: ' + [...columns.keys()].slice(0, 12).join(', '), true); continue; }
    if (found.length > 1) { skip(j.metric, 'more than one column is called "' + question + '" once written in small letters: ' + found.slice(0, 4).join(' / '), true); continue; }
    const header = found[0];
    const given = here.map((r) => cell(r.item, header)).filter((v) => v !== '');
    if (name === 'count') value = given.length;
    else if (given.length === 0) { skip(j.metric, 'nobody answered "' + question + '" in the period ' + j.period + ' (no value is sent, not 0)', false); continue; }
    else if (name === 'share') {
      const wanted = word.slice(word.indexOf('=') + 1);
      // A tick-box question joins what was ticked with commas: a response counts when any of them is the answer.
      const hits = given.filter((v) => String(v).split(',').some((p) => slug(p) === wanted)).length;
      value = (hits * 100) / given.length;
    } else {
      const numbers = given.map(parseNumber).filter((n) => n !== null);
      if (numbers.length === 0) { skip(j.metric, 'the answers of "' + question + '" are not numbers (' + given.length + (given.length === 1 ? ' answer' : ' answers') + ', the first shaped like ' + shape(given[0]) + '; check numberFormat in the Settings)', true); continue; }
      value = name === 'sum' ? numbers.reduce((t, n) => t + n, 0) : name === 'min' ? Math.min(...numbers) : name === 'max' ? Math.max(...numbers) : numbers.reduce((t, n) => t + n, 0) / numbers.length;
    }
  }
  rows.push({ metric: j.metric, period: j.period, value: Math.round(value * 100) / 100 });
}
const notes = [];
if (unreadable.length > 0) {
  const shown = 'row' + (unreadable.length === 1 ? ' ' : 's ') + unreadable.slice(0, 5).map((u) => u.row).join(', ');
  notes.push({ metric: 'column "' + periodHeader + '"', why: unreadable.length + (unreadable.length === 1 ? ' answer' : ' answers') + ' skipped, not a period (' + shown + (unreadable.length > 5 ? ', and more' : '') + '). They are left out of every figure.' });
  // Every response unreadable means the wrong column, not a stray answer.
  if (responses.length === 0) problems++;
}
const skipped = [...picked.skipped, ...mine, ...notes];
if (rows.length === 0 && problems === 0) return [];
const report = runReport({ jobs: picked.jobs, skipped }, rows.length);
return [{ json: { rows, skipped, none: report.text } }];
