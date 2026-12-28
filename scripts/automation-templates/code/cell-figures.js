// With cell lines in the Settings node: a "cell:" line gives the figure of the Metric's current period; "dates:" and "values:"
// give one figure per period. A cell that is empty, holds text or an error is skipped and named, never sent as 0.
const settings = $('Settings').first().json;
if (Object.keys(settings).some((k) => ['cell', 'dates', 'values'].includes(k.split(':')[0]) && k.includes(':') && String(settings[k]).trim() !== '')) {
@@HELPERS@@
  const overview = $('What is filled').first().json;
  const listed = overview && overview.metrics && Array.isArray(overview.metrics.items) ? overview.metrics.items : [];
  const metrics = new Map(listed.map((m) => [m.slug, m]));
  // One answer per range of the lines that can be read, in the order "List the cells" asked for them.
  const answers = $input.all();
  const rows = [];
  const skipped = [];
  let n = 0;
  const day = (ms) => new Date(ms).toISOString().slice(0, 10);
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const GERMAN = { 'mär': 'mar', 'mae': 'mar', mai: 'may', okt: 'oct', dez: 'dec' };
  const of = (y, m, d) => {
    const made = new Date(Date.UTC(y, m - 1, d));
    return y >= 1990 && y <= 2200 && made.getUTCMonth() === m - 1 && made.getUTCDate() === d ? day(made.getTime()) : null;
  };
  // A date cell arrives as a serial number; a heading such as "Jan 2026" or "2026-01" as text.
  const dateOf = (v, period) => {
    if (typeof v === 'number') {
      if (period === 'year' && Number.isInteger(v) && v >= 1990 && v <= 2100) return of(v, 1, 1);
      return v >= 30000 && v <= 110000 ? day(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000) : null;
    }
    const t = String(v).trim().toLowerCase();
    let m = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(t);
    if (m) return of(Number(m[1]), Number(m[2]), Number(m[3] || 1));
    m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(t);
    if (m) return of(Number(m[3]), Number(m[2]), Number(m[1]));
    m = /^([a-zä]{3,9})\.?[ -]+(\d{4})$/.exec(t);
    if (!m) return null;
    const name = m[1].slice(0, 3);
    const month = MONTHS.indexOf(GERMAN[name] || name) + 1;
    return month ? of(Number(m[2]), month, 1) : null;
  };
  // The first day of the Metric's period that holds the date, in step with the current period (so a Fiscal Year is kept).
  const startOf = (date, period, current) => {
    const d = new Date(date + 'T00:00:00Z');
    const c = new Date(current + 'T00:00:00Z');
    if (period === 'day') return date;
    if (period === 'week') return day(c.getTime() + Math.floor((d - c) / 604800000) * 604800000);
    const size = { month: 1, quarter: 3, year: 12 }[period] || 1;
    const months = (d.getUTCFullYear() - c.getUTCFullYear()) * 12 + d.getUTCMonth() - c.getUTCMonth();
    return day(Date.UTC(c.getUTCFullYear(), c.getUTCMonth() + Math.floor(months / size) * size, 1));
  };
  const at = (answer, ref, i) => {
    const body = answer.body || {};
    const pick = (grid) => (grid ? (ref.across ? grid[0] && grid[0][i] : grid[i] && grid[i][0]) : undefined);
    const value = pick(body.values);
    const type = pick(body.valueTypes);
    return { value: value === null ? undefined : value, isError: @@IS_ERROR@@ };
  };
  const address = (ref, i) => {
    let c = ref.c + (ref.across ? i : 0);
    let letters = '';
    for (; c > 0; c = Math.floor((c - 1) / 26)) letters = String.fromCharCode(65 + ((c - 1) % 26)) + letters;
    return (/^[\p{L}\p{N}_]+$/u.test(ref.tab) ? ref.tab : "'" + ref.tab.replace(/'/g, "''") + "'") + '!' + letters + (ref.r + (ref.across ? 0 : i));
  };
  for (const l of cellLines(settings)) {
    const metric = metrics.get(l.slug);
    const name = metric ? metric.name : l.slug;
    const skip = (why, where) => skipped.push({ row: where || l.typed, metric: name, why });
    if (l.why) { skip(l.why); continue; }
    const got = l.refs.map(() => (answers[n++] || {}).json || {});
    // Without the overview every line would look unknown: "Shape values" then says what Ziffr answered.
    if (!listed.length) continue;
    if (!metric) { skip('this Feed fills no Metric with this slug'); continue; }
    const statuses = got.map((a) => a.statusCode);
    if (statuses.some((s) => s === 401 || s === 403)) throw new Error('@@LABEL@@ refused the sign-in or the file. Check the credential on "Read the cells" and that this account can open the file. No figure was sent.');
    const down = statuses.findIndex((s) => s !== 200 && s !== 400 && s !== 404);
    if (down >= 0) throw new Error('@@LABEL@@ did not answer (' + (statuses[down] || 'no answer') + '). No figure was sent; the next run tries again.');
    if (statuses.some((s) => s !== 200)) { skip('@@LABEL@@ found no such file, tab or cell'); continue; }
    const ref = l.refs[l.refs.length - 1];
    for (let i = 0; i < ref.size; i++) {
      const where = address(ref, i);
      const { value, isError } = at(got[got.length - 1], ref, i);
      const empty = value === undefined || value === '';
      let period = metric.current;
      if (l.history) {
        const head = at(got[0], l.refs[0], i);
        const noDate = head.value === undefined || head.value === '';
        if (noDate && empty) continue;
        const date = noDate || head.isError ? null : dateOf(head.value, metric.period);
        if (!date) { skip('no date in ' + address(l.refs[0], i), where); continue; }
        period = startOf(date, metric.period, metric.current);
        if (period > metric.current) { skip('the period ' + period + ' is in the future', where); continue; }
      }
      if (isError) { skip('the cell holds an error (' + String(value).split(' ')[0].slice(0, 12) + ')', where); continue; }
      if (empty) { skip('the cell is empty', where); continue; }
      if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) >= 1e21) { skip('the cell holds text, not a number', where); continue; }
      // A very small number is written out digit for digit (1e-7 as 0.0000001): the value stays exactly the cell's.
      const e = /^(-?)(\d)(?:\.(\d+))?e-(\d+)$/.exec(String(value));
      const plain = e ? e[1] + '0.' + '0'.repeat(e[4] - 1) + e[2] + (e[3] || '') : String(value);
      rows.push({ metric: l.slug, value: plain, period, row: where });
    }
  }
  // Nothing is added up or chosen: cells that fall in the same period of one Metric are all left out and named.
  const count = new Map();
  for (const r of rows) count.set(r.metric + ' ' + r.period, (count.get(r.metric + ' ' + r.period) || 0) + 1);
  const single = rows.filter((r) => {
    if (count.get(r.metric + ' ' + r.period) === 1) return true;
    const metric = metrics.get(r.metric);
    skipped.push({ row: r.row, metric: metric.name, why: 'more than one cell falls in the period ' + r.period + ', and nothing is added up: none is sent' });
    return false;
  });
  const none = 'No figure to send from the cells: ' + skipped.slice(0, 20).map((s) => s.metric + ' (' + s.row + '): ' + s.why).join('; ');
  return [{ json: { rows: single, skipped, none } }];
}
