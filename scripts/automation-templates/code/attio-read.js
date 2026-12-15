// ---- Attio: what counts, shared by the node that asks for rates and the node that adds up ----
// Needs: week, notes. Makes `counted`: one { owner, kind, amount, code, category } per deal that counts, in the deal's own currency.
const ownerKey = (id) => String(id);
const STAGES = $('Stages').first().json.stages;
const cfg = $('Settings').first().json;
const home = String(cfg.homeCurrency ?? '').trim().toUpperCase();
const closeAttr = String(cfg.closeDateAttribute ?? '').trim().replace(/^REPLACE-WITH-[\s\S]*/, '');
const dealsOf = (node) => {
  const pages = $(node).all().map((i) => i.json);
  if (!pages.length || !pages.every((p) => Array.isArray(p.data))) throw new Error('Attio did not answer with a list of deals (' + node + '). No figure was sent.');
  // A page is 500 deals and the read stops at the first shorter one: a full last page means the read hit its limit.
  if (pages[pages.length - 1].data.length >= 500) throw new Error('Attio has more deals than this template reads (' + node + '; at most 50,000). Narrow it (the stages, closeDateAttribute) or ask for it to be raised. No figure was sent.');
  // A deal that moves to another page while they are read is counted once.
  return [...new Map(pages.flatMap((p) => p.data).map((d, i) => [String((d.id && d.id.record_id) || 'n' + i), d])).values()];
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
const within = (w, firstDay, lastDay, fromMs, beforeMs) => (w.day !== undefined ? w.day >= firstDay && w.day <= lastDay : w.at >= fromMs && w.at < beforeMs);
const counted = [];
let unpriced = 0;
let undated = 0;
let stagedWon = 0;
const take = (d, kind, category) => {
  const v = valueOf(d, 'value');
  if (!v || v.currency_value === null || v.currency_value === undefined) { unpriced++; return; }
  const amount = Number(v.currency_value);
  if (!Number.isFinite(amount)) throw new Error('Attio gave a deal value that is not a number. No figure was sent.');
  const code = v.currency_code === null || v.currency_code === undefined ? '' : String(v.currency_code).trim().toUpperCase();
  if (amount !== 0 && !/^[A-Z]{3}$/.test(code)) throw new Error('A deal of this quarter has a value but no currency_code, so it cannot be added up. Set a currency on it in Attio. No figure was sent.');
  const actor = valueOf(d, 'owner');
  counted.push({ owner: String((actor && actor.referenced_actor_id) || ''), kind, amount, code, category });
};
const titleOf = (d) => { const v = valueOf(d, 'stage'); return v && v.status ? String(v.status.title) : ''; };
for (const d of dealsOf('Read won deals')) {
  if (!STAGES.won.includes(titleOf(d))) continue;
  let w = null;
  const c = closeAttr ? valueOf(d, closeAttr) : null;
  if (c) w = when(c.value);
  if (!w) { const st = valueOf(d, 'stage'); if (st && st.active_from) { w = when(st.active_from); stagedWon++; } }
  if (!w) throw new Error('A won deal has no close date' + (closeAttr ? ' in “' + closeAttr.slice(0, 60) + '”' : ' (closeDateAttribute is empty)') + ' and Attio did not say when its stage was set, so “closed this quarter” cannot be worked out. Set closeDateAttribute in the Settings node to a date attribute of your deals. No figure was sent.');
  if (within(w, week.quarterFirst, week.wonLast, week.fromMs, week.wonBeforeMs)) take(d, 'won', '');
}
for (const d of dealsOf('Read open deals')) {
  const title = titleOf(d);
  if (!STAGES.open.includes(title)) continue;
  if (closeAttr) {
    const c = valueOf(d, closeAttr);
    const w = c ? when(c.value) : null;
    if (!w) { undated++; continue; }
    if (!within(w, week.quarterFirst, week.quarterLast, week.fromMs, week.beforeMs)) continue;
  }
  take(d, 'open', STAGES.commit.includes(title) ? 'commit' : STAGES.bestCase.includes(title) ? 'upside' : '');
}
