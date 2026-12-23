// ---- Attio: what counts, shared by the node that asks for rates and the node that adds up ----
// Needs: notes. Makes `counted`: one { owner, kind, amount, code, w, b, q, y, next, commit } per deal that counts, in the deal's
// own currency. kind is 'won', 'lost' or 'open'; amount is the deal's value; w and b (open deals only) are its worst-case and
// best-case values, each { amount, code } or null when the deal has none (or the attribute is not named); q: it counts for this
// quarter, y: it was won or lost this Fiscal Year so far, qi: which quarter of the Fiscal Year it closed in (an index into the
// Period node's `quarters`, -1 for an open deal), next: an open deal that closes next quarter; commit: the deal's commit
// flag is on. `seen` holds the owner of every deal read in a listed stage, whatever its date, to tell "no deals at all" from
// "none this quarter".
const p = $('Period').first().json;
const ownerKey = (id) => String(id);
const STAGES = $('Stages').first().json.stages;
const cfg = $('Settings').first().json;
const home = String(cfg.homeCurrency ?? '').trim().toUpperCase();
const closeAttr = String(cfg.closeDateAttribute ?? '').trim().replace(/^REPLACE-WITH-[\s\S]*/, '');
const named = (v) => v !== undefined && v !== null && String(v).trim() !== '' && !String(v).trim().startsWith('REPLACE-WITH-');
const LOST_FIGURES = ['closedLost', 'yearLost', 'closedLostDeals', 'yearLostDeals', 'closedLostCycleAvg', 'closedLostCycleMedian', 'yearLostCycleAvg', 'yearLostCycleMedian'];
const wantsLost = [...(p.feed ?? []).map((m) => (LOST_FIGURES.includes(m.figure) ? m.slug : '')), ...LOST_FIGURES.map((f) => cfg[f + 'Metric']), ...[].concat($('Owners').first().json.owners ?? []).flatMap((l) => LOST_FIGURES.map((f) => l?.[f]))].some(named);
// The deal attributes of the Settings node. A slug left as it came counts as not set (the value attribute is then `value`).
const slugOf = (v, dflt) => { const t = String(v ?? '').trim(); return t === '' || t.startsWith('REPLACE-WITH-') ? dflt : t; };
const attr = (key, dflt) => {
  const a = slugOf(cfg[key], dflt);
  if (a !== '' && !/^[a-z0-9_]{1,60}$/.test(a)) throw new Error('Settings: ' + key + ' is the slug of an attribute of your deals (lower case letters, digits and underscores), or empty.');
  return a;
};
const valueAttr = attr('valueAttribute', 'value');
const worstAttr = attr('worstAttribute', '');
const bestAttr = attr('bestAttribute', '');
const commitAttr = attr('commitAttribute', '');
const createdAttr = attr('createdDateAttribute', '');
// The words that mean "yes" for a commit flag that is a select or status (or text): a list, or a comma-separated line. Not case-sensitive.
const yes = (() => {
  let raw = cfg.commitTrueValues;
  if (typeof raw === 'string' && raw.trim().startsWith('[')) { try { raw = JSON.parse(raw); } catch { throw new Error('Settings: commitTrueValues is a list such as Yes,True.'); } }
  if (!Array.isArray(raw)) raw = String(slugOf(raw, 'Yes,True')).split(',');
  return raw.map((x) => String(x).trim().toLowerCase()).filter((x) => x !== '');
})();
const dealsOf = (node) => {
  const pages = $(node).all().map((i) => i.json);
  if (!pages.length || !pages.every((x) => Array.isArray(x.data))) throw new Error('Attio did not answer with a list of deals (' + node + '). No figure was sent.');
  // A page is 500 deals and the read stops at the first shorter one: a full last page means the read hit its limit.
  if (pages[pages.length - 1].data.length >= 500) throw new Error('Attio has more deals than this template reads (' + node + '; at most 50,000). Narrow it (the stages, closeDateAttribute) or ask for it to be raised. No figure was sent.');
  // A deal that moves to another page while they are read is counted once.
  return [...new Map(pages.flatMap((x) => x.data).map((d, i) => [String((d.id && d.id.record_id) || 'n' + i), d])).values()];
};
const first = (v) => (Array.isArray(v) && v.length ? v[0] : null);
const valueOf = (d, slug) => first(d.values && d.values[slug]);
const moneys = (l) => [l, l.w, l.b].filter(Boolean);
// A date is either a day (YYYY-MM-DD) or an instant; an instant without a zone is in UTC.
const when = (v) => {
  const t = String(v ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return { day: t };
  const at = Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(t) ? t : t + 'Z');
  return Number.isFinite(at) ? { at } : null;
};
// Is a date in the span? A day is compared as written, an instant against the instants the Period node worked out (from, before).
const within = (w, firstDay, lastDay, fromMs, beforeMs) => (w.day !== undefined ? w.day >= firstDay && w.day <= lastDay : w.at >= fromMs && w.at < beforeMs);
const counted = [];
const seen = [];
let unpriced = 0;
let undated = 0;
let stagedClosed = 0;
let noCycle = 0;
const ownerOf = (d) => { const a = valueOf(d, 'owner'); return String((a && a.referenced_actor_id) || ''); };
const titleOf = (d) => { const v = valueOf(d, 'stage'); return v && v.status ? String(v.status.title) : ''; };
// A money attribute of a deal: null when it has no value, else { amount, code } (a value needs a currency, unless it is 0).
// A currency attribute carries its own code. A plain number attribute (Attio's "number" type, `value`) has none: it is read in the
// currency of the deal's own value (`dealCode`).
const price = (d, slug, what, dealCode) => {
  const v = valueOf(d, slug);
  if (!v) return null;
  const plain = v.currency_value === null || v.currency_value === undefined;
  const raw = plain ? v.value : v.currency_value;
  if (raw === null || raw === undefined || (plain && typeof raw !== 'number' && typeof raw !== 'string')) return null;
  const amount = Number(raw);
  if (!Number.isFinite(amount)) throw new Error('Attio gave a deal ' + what + ' that is not a number. No figure was sent.');
  const own = v.currency_code === null || v.currency_code === undefined ? '' : String(v.currency_code).trim().toUpperCase();
  const code = own !== '' ? own : plain ? dealCode : '';
  if (amount !== 0 && !/^[A-Z]{3}$/.test(code)) throw new Error('A deal that counts has a ' + what + ' (' + slug.slice(0, 60) + ') but no currency_code, so it cannot be added up. Set a currency on it in Attio. No figure was sent.');
  return { amount, code };
};
// The commit flag: a checkbox (value true; an unchecked one has no value at all, which is not committed), or a select or status whose title (or a text whose value) is one of commitTrueValues.
const isCommit = (d) => {
  if (!commitAttr) return false;
  const v = valueOf(d, commitAttr);
  if (!v) return false;
  if (typeof v.value === 'boolean') return v.value;
  const label = v.option && typeof v.option === 'object' ? v.option.title : v.status && typeof v.status === 'object' ? v.status.title : typeof v.value === 'string' ? v.value : undefined;
  if (label === undefined || label === null) throw new Error('Settings: commitAttribute (' + commitAttr.slice(0, 60) + ') is not a checkbox, select, status or text attribute of your deals, so the commit flag cannot be read. No figure was sent.');
  return yes.includes(String(label).trim().toLowerCase());
};
const take = (d, kind, flags) => {
  const v = price(d, valueAttr, 'value');
  if (!v) unpriced++;
  const open = kind === 'open';
  const dealCode = v ? v.code : '';
  counted.push({ owner: ownerOf(d), kind, amount: v ? v.amount : 0, code: v ? v.code : '', w: open && worstAttr ? price(d, worstAttr, 'worst-case value', dealCode) : null, b: open && bestAttr ? price(d, bestAttr, 'best-case value', dealCode) : null, q: false, y: false, qi: -1, next: false, commit: false, days: null, ...flags });
};
// A closed deal counts by its close date, or when its stage was set if there is no close date attribute.
const closedOn = (d, what) => {
  let w = null;
  const c = closeAttr ? valueOf(d, closeAttr) : null;
  if (c) w = when(c.value);
  if (!w) { const st = valueOf(d, 'stage'); if (st && st.active_from) { w = when(st.active_from); stagedClosed++; } }
  if (!w) throw new Error('A ' + what + ' deal has no close date' + (closeAttr ? ' in “' + closeAttr.slice(0, 60) + '”' : ' (closeDateAttribute is empty)') + ' and Attio did not say when its stage was set, so “closed this quarter” cannot be worked out. Set closeDateAttribute in the Settings node to a date attribute of your deals. No figure was sent.');
  return w;
};
// Closed deals count from the first day up to now, never later: a close date still to come is not closed yet.
const upToNow = (w, firstDay, fromMs) => within(w, firstDay, p.today, fromMs, p.nowMs + 1);
// The sales cycle of a closed deal: whole days from the day the deal was made to its close day. The day it was made is the date attribute
// named in createdDateAttribute when the deal has a value there (for deals imported from another system, which Attio dates with the import),
// else the time Attio created the record (created_at, in UTC). null (and counted in `noCycle`) when there is no usable day, or the close
// day is before it; such a deal is in the counts and sums, not in the days.
const madeAt = (d) => {
  const c = createdAttr ? valueOf(d, createdAttr) : null;
  const w = c ? when(c.value) : null;
  if (w) return w.day !== undefined ? Date.parse(w.day + 'T00:00:00Z') : w.at;
  return Date.parse(d.created_at);
};
const cycleDays = (d, w) => {
  const made = madeAt(d);
  const closed = w.day !== undefined ? Date.parse(w.day + 'T00:00:00Z') : w.at;
  const n = Number.isFinite(made) && Number.isFinite(closed) ? Math.floor(closed / 864e5) - Math.floor(made / 864e5) : -1;
  if (n < 0) { noCycle++; return null; }
  return n;
};
const quarterOf = (w) => p.quarters.findIndex((k) => within(w, k.first, k.last, k.fromMs, k.beforeMs));
for (const d of dealsOf('Read won deals')) {
  if (!STAGES.won.includes(titleOf(d))) continue;
  seen.push(ownerOf(d));
  const w = closedOn(d, 'won');
  const y = upToNow(w, p.yearFirst, p.yearFromMs);
  const q = y && upToNow(w, p.quarterFirst, p.fromMs);
  if (y) take(d, 'won', { q, y, qi: quarterOf(w), days: cycleDays(d, w), commit: isCommit(d) });
}
for (const d of dealsOf('Read lost deals')) {
  if (!STAGES.lost.includes(titleOf(d))) continue;
  seen.push(ownerOf(d));
  if (!wantsLost) continue;
  const w = closedOn(d, 'lost');
  const y = upToNow(w, p.yearFirst, p.yearFromMs);
  const q = y && upToNow(w, p.quarterFirst, p.fromMs);
  if (y) take(d, 'lost', { q, y, qi: quarterOf(w), days: cycleDays(d, w) });
}
for (const d of dealsOf('Read open deals')) {
  const title = titleOf(d);
  if (!STAGES.open.includes(title)) continue;
  seen.push(ownerOf(d));
  let q = true;
  let next = false;
  if (closeAttr) {
    const c = valueOf(d, closeAttr);
    const w = c ? when(c.value) : null;
    if (!w) { undated++; continue; }
    q = within(w, p.quarterFirst, p.quarterLast, p.fromMs, p.beforeMs);
    next = !q && within(w, p.nextFirst, p.nextLast, p.beforeMs, p.nextBeforeMs);
    if (!q && !next) continue;
  }
  take(d, 'open', { q, next, commit: isCommit(d) });
}
