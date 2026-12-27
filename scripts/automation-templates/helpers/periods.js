// Periods for a Feed flow (spec 0130 decision 2): which ended period of a Metric a flow fills, whether the figure can still be read
// for it, and the run report. Plain functions and no imports, because the same text is put into the Code nodes (generate.mjs) and run
// by the tests. Calendar days are written YYYY-MM-DD and counted in UTC arithmetic after the time zone has named "today", so a
// daylight saving week is seven days like any other.
const PERIOD_UNITS = ['day', 'week', 'month', 'quarter', 'year'];
const DAY_MS = 86400000;
const FIGURE_TEXT = /^[a-zA-Z0-9:=._-]{1,80}$/;
const dayMs = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);
const addDays = (s, n) => dayOf(dayMs(s) + n * DAY_MS);
const weekdayOf = (s) => new Date(dayMs(s)).getUTCDay(); // 0 Sunday .. 6 Saturday
/** The calendar day it is now in a time zone (an IANA name); throws for a name that is not one. */
function todayIn(now, tz) {
  let parts;
  try { parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now); } catch { throw new Error('Settings: timeZone is not a time zone name such as Europe/Berlin.'); }
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return p.year + '-' + p.month + '-' + p.day;
}
/** The first day of the period that holds `day`: quarters and years count from the month the fiscal year starts in, weeks from `weekStart` (0 Sunday, 1 Monday). */
function periodStart(unit, day, yearStartMonth = 1, weekStart = 1) {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  if (unit === 'day') return day;
  if (unit === 'week') return addDays(day, -((weekdayOf(day) - weekStart + 7) % 7));
  if (unit === 'month') return day.slice(0, 8) + '01';
  const pad = (n) => String(n).padStart(2, '0');
  if (unit === 'year') return (m >= yearStartMonth ? y : y - 1) + '-' + pad(yearStartMonth) + '-01';
  if (unit === 'quarter') {
    let qm = m - (((m - yearStartMonth + 12) % 12) % 3);
    let qy = y;
    if (qm < 1) { qm += 12; qy -= 1; }
    return qy + '-' + pad(qm) + '-01';
  }
  throw new Error('Not a period: ' + unit);
}
/** The last day of the period that starts on `start`. */
function periodEnd(unit, start, yearStartMonth = 1, weekStart = 1) {
  const next = unit === 'day' ? addDays(start, 1) : unit === 'week' ? addDays(start, 7) : addMonths(start, unit === 'month' ? 1 : unit === 'quarter' ? 3 : 12);
  return addDays(next, -1);
}
function addMonths(start, n) {
  const total = Number(start.slice(0, 4)) * 12 + (Number(start.slice(5, 7)) - 1) + n;
  return Math.floor(total / 12) + '-' + String((total % 12) + 1).padStart(2, '0') + '-01';
}
/** The period that ended most recently before today in the time zone, then the ones before it: [{ start, end }], newest first. */
function endedPeriods(unit, now, tz, count = 1, yearStartMonth = 1, weekStart = 1) {
  const out = [];
  let end = addDays(periodStart(unit, todayIn(now, tz), yearStartMonth, weekStart), -1);
  for (let i = 0; i < count; i++) {
    const start = periodStart(unit, end, yearStartMonth, weekStart);
    out.push({ start, end });
    end = addDays(start, -1);
  }
  return out;
}
const daysBetween = (from, to) => Math.round((dayMs(to) - dayMs(from)) / DAY_MS);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDay = (s) => Number(s.slice(8, 10)) + ' ' + MONTHS[Number(s.slice(5, 7)) - 1];
/** The Value Note of a snapshot figure filed after the closing window (decision 3f). */
function lateNote(daysLate, today) { return 'Approximate: filed ' + daysLate + (daysLate === 1 ? ' day' : ' days') + ' late, read as it stood on ' + shortDay(today); }
/** Reads a figure text "name" or "name:key=value" against the template's table { name: { kind: 'range' | 'snapshot', keys?: { key: RegExp | pattern text | [allowed] }, rest?: pattern text of what follows the ":" whole, needsRest?: true, as?: the name the figure is read as, toDate?: true } }.
 * The text is only a lookup key: an unknown name or a value the table does not allow is refused with the reason, never passed on. */
function parseFigure(text, table) {
  const t = String(text ?? '');
  if (!FIGURE_TEXT.test(t)) return { why: 'its figure is not written as name or name:key=value' };
  const [name, ...rest] = t.split(':');
  if (!Object.prototype.hasOwnProperty.call(table, name)) return { why: 'the figure "' + name + '" is not one this template reads' };
  const entry = table[name];
  const args = {};
  if (rest.length > 1) return { why: 'its figure has more than one ":"' };
  // A figure that names one free word (spec 0130, Google Forms): `rest` is the pattern of everything after the ":", kept whole as args.rest.
  if (rest.length === 1 && entry.rest && new RegExp(entry.rest).test(rest[0])) return { figure: { name, kind: entry.kind, args: { rest: rest[0] } } };
  if (rest.length === 0 && entry.rest && entry.needsRest) return { why: 'the figure "' + name + '" needs a ":" and what it reads' };
  if (rest.length === 1) {
    const m = /^([a-z]+)=([a-z0-9._-]+)$/.exec(rest[0]);
    if (!m) return { why: 'the part of its figure after ":" is not key=value' };
    const keys = entry.keys || {};
    if (!Object.prototype.hasOwnProperty.call(keys, m[1])) return { why: 'the figure "' + name + '" has no "' + m[1] + '"' };
    const rule = keys[m[1]];
    const ok = Array.isArray(rule) ? rule.includes(m[2]) : typeof rule === 'string' ? new RegExp(rule).test(m[2]) : rule.test(m[2]);
    if (!ok) return { why: 'the value of "' + m[1] + '" is not one this template accepts' };
    args[m[1]] = m[2];
  }
  return { figure: { name: entry.as || name, kind: entry.kind, args, ...(entry.toDate ? { toDate: true } : {}) } };
}
/** What one run does, from the Feed's Metrics (GET /api/v1/feed, every page): { jobs, skipped }.
 * A job is one Metric and one ended, still empty period with how its figure is read: range (ask for from..to), now (a snapshot inside the
 * closing window) or late (a snapshot after it, filed with a Value Note). A skip always names its reason. `figure` of the Metric is used
 * when the server sends it, else the old slug settings `fallback` { slug: 'figure text' }. */
function pickPeriods(metrics, o) {
  const jobs = [];
  const skipped = [];
  const today = todayIn(o.now, o.tz);
  const lookback = Math.max(1, Math.min(12, Number(o.lookback) || 1));
  const closingDays = Number.isFinite(Number(o.closingDays)) ? Number(o.closingDays) : 2;
  const table = o.figures || null;
  const seen = new Set();
  for (const m of metrics) {
    const slug = String(m && m.slug);
    if (seen.has(slug)) continue;
    seen.add(slug);
    if (!PERIOD_UNITS.includes(m.period)) { skipped.push({ metric: slug, why: 'its period "' + m.period + '" is not one this template knows' }); continue; }
    let figure = null;
    let named = false; // whether the figure came from the Feed, not from the old settings
    if (table) {
      named = m.figure !== undefined && m.figure !== null;
      const text = named ? m.figure : (o.fallback || {})[slug];
      if (text === undefined || text === null || text === '') { skipped.push({ metric: slug, why: 'it has no figure, and the Settings do not name it' }); continue; }
      const parsed = parseFigure(text, table);
      if (!parsed.figure) { skipped.push({ metric: slug, why: parsed.why }); continue; }
      figure = parsed.figure;
    }
    // Weeks start on the weekday of the Metric's current period, as Ziffr counts them (Monday when it does not say).
    const weekStart = m.period === 'week' && /^\d{4}-\d{2}-\d{2}$/.test(String(m.current)) ? weekdayOf(m.current) : 1;
    const filled = new Set(Array.isArray(m.filled) ? m.filled : []);
    const empty = endedPeriods(m.period, o.now, o.tz, lookback, o.yearStartMonth || 1, weekStart).filter((p) => !filled.has(p.start));
    if (empty.length === 0) { skipped.push({ metric: slug, why: 'the last ' + (lookback === 1 ? 'ended period' : lookback + ' ended periods') + ' already ' + (lookback === 1 ? 'has' : 'have') + ' a value' }); continue; }
    for (const p of empty) {
      const job = { metric: slug, unit: m.period, period: p.start, from: p.start, to: p.end, figure, mode: 'range' };
      // A quarter-to-date figure ("closed-qtd"): from the start of the quarter the period starts in up to the period's end, never past that quarter.
      // The old settings name it too, but they always meant that for a week only: their other periods stay as they were.
      if (figure && figure.toDate && m.period !== 'year' && (named || m.period === 'week')) {
        job.from = periodStart('quarter', p.start, o.yearStartMonth || 1);
        const quarterEnd = periodEnd('quarter', job.from);
        if (quarterEnd < job.to) job.to = quarterEnd;
        job.until = quarterEnd; // the last closing day of an open deal that can still close in that quarter
      }
      if (figure && figure.kind === 'snapshot') {
        const late = daysBetween(p.end, today);
        if (late <= closingDays) job.mode = 'now';
        else { job.mode = 'late'; job.daysLate = late; job.note = lateNote(late, today); }
      }
      jobs.push(job);
    }
  }
  return { today, jobs, skipped };
}
/** The run's report: one line for each Metric filed, late or skipped. Fails when the run neither sent nor skipped a Metric with a known reason. */
function runReport(picked, sent) {
  const lines = [];
  // A job a source node could not fill is skipped with its reason (it names the metric and the period): it is listed as skipped only, never as filed.
  const failed = (j) => picked.skipped.some((s) => s.metric === j.metric && (s.period === undefined || s.period === j.period));
  const done = picked.jobs.filter((j) => !failed(j));
  for (const j of done) lines.push((j.mode === 'late' ? 'Late: ' : 'Filed: ') + j.metric + ' for ' + j.period + (j.note ? ' (' + j.note + ')' : ''));
  for (const s of picked.skipped) lines.push('Skipped: ' + s.metric + ': ' + s.why);
  if (sent === 0 && picked.skipped.length === 0) throw new Error('This run sent nothing and skipped no Metric with a reason: the Feed lists no Metric, or the figures could not be read.');
  return { sent, skipped: picked.skipped.length, late: done.filter((j) => j.mode === 'late').length, lines, text: lines.join('\n') };
}
