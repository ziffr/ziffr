// The cell lines of the Settings node. Per Metric either "cell:<slug>" (one cell, the current period), or "dates:<slug>" and
// "values:<slug>" (two ranges of the same length, one period each), written like Summary!F17 or 'P&L 2026'!B7:M7.
// Read by the same rules Ziffr uses when it writes the file (a test holds the two together).
const MAX_CELLS = 366;
function parseRef(typed) {
  const m = /^(?:'((?:[^']|'')+)'|([^'!=][^'!]*))!\$?([A-Za-z]{1,3})\$?([1-9]\d{0,6})(?::\$?([A-Za-z]{1,3})\$?([1-9]\d{0,6}))?$/.exec(String(typed).trim());
  if (!m) return null;
  const tab = (m[1] !== undefined ? m[1].replace(/''/g, "'") : m[2]).trim();
  if (!tab || tab.length > 100 || tab.startsWith('=') || tab.includes('{{') || /[\u0000-\u001f\u007f-\u009f\[\]*?:\/\\]/.test(tab)) return null;
  const column = (letters) => [...letters.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
  const from = { c: column(m[3]), r: Number(m[4]), a: m[3].toUpperCase() + m[4] };
  const to = m[5] === undefined ? from : { c: column(m[5]), r: Number(m[6]), a: m[5].toUpperCase() + m[6] };
  if ([from, to].some((p) => p.c > 16384 || p.r > 1048576)) return null;
  // One row or one column, written from its first cell to its last.
  if (to.c < from.c || to.r < from.r || (to.c > from.c && to.r > from.r)) return null;
  const size = to.c - from.c + to.r - from.r + 1;
  if (size > MAX_CELLS) return null;
  return { tab, range: from.a === to.a ? from.a : from.a + ':' + to.a, size, across: to.r === from.r, c: from.c, r: from.r };
}
function cellLines(settings) {
  const given = new Map();
  for (const [key, v] of Object.entries(settings)) {
    const colon = key.indexOf(':');
    const kind = key.slice(0, colon);
    if (!['cell', 'dates', 'values'].includes(kind) || String(v).trim() === '') continue;
    const slug = key.slice(colon + 1).trim();
    given.set(slug, { ...given.get(slug), [kind]: String(v).trim().slice(0, 150) });
  }
  const lines = [];
  for (const [slug, g] of given) {
    if (g.cell !== undefined) {
      const ref = parseRef(g.cell);
      lines.push({ slug, typed: g.cell, refs: [ref], why: !ref || ref.size !== 1 ? 'this is not one cell such as Summary!F17' : null });
    }
    if (g.dates !== undefined || g.values !== undefined) {
      const refs = [parseRef(g.dates ?? ''), parseRef(g.values ?? '')];
      let why = null;
      if (!refs[0] || !refs[1]) why = 'give dates: and values: each as one row or column of at most ' + MAX_CELLS + ' cells, such as Plan!B3:M3';
      else if (refs[0].size !== refs[1].size) why = 'the dates (' + refs[0].size + ' cells) and the values (' + refs[1].size + ' cells) are not the same length';
      lines.push({ slug, history: true, typed: g.values ?? g.dates, refs, why });
    }
  }
  return lines;
}
