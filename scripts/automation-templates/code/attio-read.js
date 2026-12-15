// ---- Attio: what counts, shared by the node that asks for rates and the node that adds up ----
// Needs: notes. Makes `counted`: one { owner, kind, amount, code, q, y, next, commit, best, worst } per deal that counts, in the
// deal's own currency. kind is 'won', 'lost' or 'open'; q: it counts for this quarter, y: it was won this Fiscal Year so far,
// next: an open deal that closes next quarter; commit, best, worst: its stage is in that case. `seen` holds the owner of every
// deal read in a listed stage, whatever its date, to tell "no deals at all" from "none this quarter".
const p = $('Period').first().json;
const ownerKey = (id) => String(id);
const STAGES = $('Stages').first().json.stages;
const cfg = $('Settings').first().json;
const home = String(cfg.homeCurrency ?? '').trim().toUpperCase();
const closeAttr = String(cfg.closeDateAttribute ?? '').trim().replace(/^REPLACE-WITH-[\s\S]*/, '');
const named = (v) => v !== undefined && v !== null && String(v).trim() !== '' && !String(v).trim().startsWith('REPLACE-WITH-');
const wantsLost = [cfg.closedLostMetric, ...[].concat($('Owners').first().json.owners ?? []).map((l) => l?.closedLost)].some(named);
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
const take = (d, kind, flags) => {
  const v = valueOf(d, 'value');
  if (!v || v.currency_value === null || v.currency_value === undefined) { unpriced++; return; }
  const amount = Number(v.currency_value);
  if (!Number.isFinite(amount)) throw new Error('Attio gave a deal value that is not a number. No figure was sent.');
  const code = v.currency_code === null || v.currency_code === undefined ? '' : String(v.currency_code).trim().toUpperCase();
  if (amount !== 0 && !/^[A-Z]{3}$/.test(code)) throw new Error('A deal that counts has a value but no currency_code, so it cannot be added up. Set a currency on it in Attio. No figure was sent.');
  const actor = valueOf(d, 'owner');
  counted.push({ owner: String((actor && actor.referenced_actor_id) || ''), kind, amount, code, q: false, y: false, next: false, commit: false, best: false, worst: false, ...flags });
};
const titleOf = (d) => { const v = valueOf(d, 'stage'); return v && v.status ? String(v.status.title) : ''; };
const ownerOf = (d) => { const a = valueOf(d, 'owner'); return String((a && a.referenced_actor_id) || ''); };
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
for (const d of dealsOf('Read won deals')) {
  if (!STAGES.won.includes(titleOf(d))) continue;
  seen.push(ownerOf(d));
  const w = closedOn(d, 'won');
  const y = upToNow(w, p.yearFirst, p.yearFromMs);
  const q = y && upToNow(w, p.quarterFirst, p.fromMs);
  if (y) take(d, 'won', { q, y });
}
for (const d of dealsOf('Read lost deals')) {
  if (!STAGES.lost.includes(titleOf(d))) continue;
  seen.push(ownerOf(d));
  if (!wantsLost) continue;
  if (upToNow(closedOn(d, 'lost'), p.quarterFirst, p.fromMs)) take(d, 'lost', { q: true });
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
  const commit = STAGES.commit.includes(title);
  take(d, 'open', { q, next, commit, best: commit || STAGES.bestCase.includes(title), worst: STAGES.worstCase.includes(title) });
}
