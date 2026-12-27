// HubSpot -> Ziffr (spec 0130): the figures of the jobs of "Pick periods". "Questions" wrote the two searches and the days of each period, the
// read nodes answered. This node makes one plain row { metric, period, value, note? } for each job:
//  - closed: the amounts of deals won whose closing day is in the period;  pipeline: the amounts open now (a snapshot);
//  - commit: closed plus the open amounts in the forecast category Commit;  best-case: closed plus the open amounts in Commit, Best case and
//    Most likely (both snapshots: the open part is what HubSpot says now);
//  - a quarter-to-date figure ("pipeline-qtd", "commit-qtd", "best-case-qtd") takes only the open deals whose closing day is no later than the
//    quarter's end (overdue ones included; one without a closing day is left out);
//  - the team's figure adds up every owner; a figure of one salesperson ("closed:owner=<HubSpot owner id>") takes that owner's deals only;
//  - 0 is sent when HubSpot showed deals and this figure's own add up to nothing. When it showed no deal at all (for the team, or for that
//    owner), nothing is sent: that is more often a missing right or a wrong id than a real nothing, and a wrong 0 would stay.
// A run with nothing to do (every period already has a value) ends here quietly; a run that has something to tell fails with the report.
// Only the rows are sent to Ziffr: no deal, name or owner id leaves n8n.
@@PERIODS@@
// If your portal's forecast categories have other values than these, change them here.
const COMMIT = ['COMMIT'];
const UPSIDE = ['BEST_CASE', 'MOST_LIKELY'];
const picked = $('Pick periods').first().json;
const asked = $('Questions').first().json;
const dealsOf = (node) => {
  const pages = $(node).all().map((i) => i.json);
  if (!pages.length || !pages.every((p) => Array.isArray(p.results))) throw new Error('HubSpot did not answer with a list of deals (' + node + '). No figure was sent.');
  const last = pages[pages.length - 1];
  if (last.paging && last.paging.next) throw new Error('HubSpot has more deals than this template reads (' + node + '; a search hands out 10,000). No figure was sent.');
  // A deal that moves to another page while they are read is counted once.
  return [...new Map(pages.flatMap((p) => p.results).map((d) => [String(d.id), d.properties || {}])).values()];
};
const given = (v) => v !== undefined && v !== null && String(v).trim() !== '';

// Commit and best case need the category values above to be HubSpot's own: asked once, only when one is wanted.
const names = new Set(picked.jobs.map((j) => j.figure.name));
const needed = [...(names.has('commit') || names.has('best-case') ? COMMIT : []), ...(names.has('best-case') ? [UPSIDE[0]] : [])];
if (needed.length) {
  const options = $('Read forecast categories').first().json.options;
  if (!Array.isArray(options)) throw new Error('Commit or best case is asked for, and HubSpot did not say which forecast categories there are. Leave those figures out, or check the key (it needs to read deals). No figure was sent.');
  const values = options.map((o) => String(o.value));
  const missing = needed.filter((v) => !values.includes(v));
  if (missing.length) throw new Error('HubSpot has no forecast category ' + missing.join(', ') + '; it has: ' + values.join(', ').slice(0, 300) + '. Change COMMIT and UPSIDE at the top of the node Figures. No figure was sent.');
}

let unpriced = 0;
const amountOf = (p) => {
  if (given(p.amount_in_home_currency)) return Number(p.amount_in_home_currency);
  if (!given(p.amount)) { unpriced++; return 0; }
  if (given(p.deal_currency_code)) throw new Error('HubSpot gave a deal in ' + String(p.deal_currency_code).slice(0, 3) + ' without its amount in your company currency, so the deals cannot be added up. No figure was sent.');
  return Number(p.amount);
};
const dateOf = (p) => {
  const v = String(p.closedate ?? '');
  return /^\d+$/.test(v) ? Number(v) : Date.parse(v);
};
const closedAt = (p) => {
  const ms = dateOf(p);
  if (!Number.isFinite(ms)) throw new Error('HubSpot gave a won deal without a closing day. No figure was sent.');
  return ms;
};
const take = (node, kind) => dealsOf(node).map((p) => {
  const amount = amountOf(p);
  if (!Number.isFinite(amount)) throw new Error('HubSpot gave an amount that is not a number. No figure was sent.');
  const c = String(p.hs_manual_forecast_category ?? '');
  return { owner: String(p.hubspot_owner_id ?? ''), kind, amount, at: kind === 'won' ? closedAt(p) : dateOf(p), category: kind === 'won' ? '' : COMMIT.includes(c) ? 'commit' : UPSIDE.includes(c) ? 'upside' : '' };
});
const deals = [...(asked.needWon ? take('Read won deals', 'won') : []), ...(asked.needOpen ? take('Read open deals', 'open') : [])];
const sum = (list) => list.reduce((t, l) => t + l.amount, 0);
const rows = [];
const mine = [];
const undated = new Set();
if (unpriced) mine.push({ metric: '(deals)', why: unpriced + ' deal(s) have no amount and count as 0' });
for (const j of picked.jobs) {
  const owner = j.figure.args.owner;
  const own = owner === undefined ? deals : deals.filter((l) => l.owner === owner);
  // `own` holds every deal read in this run (won and open, any period) of the team or of that owner: only when there is none is the figure left out, else its sum is a true 0.
  if (own.length === 0) {
    mine.push({ metric: j.metric, period: j.period, why: owner === undefined ? 'HubSpot showed no deal at all in this run, so nothing is sent for the team (not 0): either there is none, or the key may not read deals.' : 'HubSpot showed no deal of that owner in this run, so nothing is sent for them (not 0). Check the owner id of its figure.' });
    continue;
  }
  const w = asked.windows[j.from + '|' + j.to];
  const needsWon = j.figure.name !== 'pipeline';
  if (needsWon && (!w || !asked.needWon)) throw new Error('The won deals of ' + j.from + ' to ' + j.to + ' were not read for the figure ' + String(j.figure.name).slice(0, 40) + '. No figure was sent.');
  const won = w ? sum(own.filter((l) => l.kind === 'won' && l.at >= w[0] && l.at < w[1])) : 0;
  let open = own.filter((l) => l.kind === 'open');
  if (j.until && j.figure.name !== 'closed') {
    open.filter((l) => !Number.isFinite(l.at)).forEach((l) => undated.add(l));
    open = open.filter((l) => l.at < asked.limits[j.until]);
  }
  const value = { closed: won, pipeline: sum(open), commit: won + sum(open.filter((l) => l.category === 'commit')), 'best-case': won + sum(open.filter((l) => l.category !== '')) }[j.figure.name];
  if (value === undefined) throw new Error('The figure ' + String(j.figure.name).slice(0, 40) + ' is not one this template adds up. No figure was sent.');
  rows.push({ metric: j.metric, period: j.period, value: Math.round(value * 100) / 100, ...(j.note ? { note: j.note } : {}) });
}
if (undated.size) mine.push({ metric: '(deals)', why: undated.size + ' open deal(s) without a close date are not counted in the quarter-to-date figures' });
const report = runReport({ jobs: picked.jobs, skipped: [...picked.skipped, ...mine] }, rows.length);
if (rows.length === 0 && mine.length === 0) { console.log('Nothing new to file since last run.'); return []; }
return [{ json: { rows, skipped: [...picked.skipped, ...mine], none: report.text } }];
