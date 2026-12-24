// Pipedrive -> Ziffr (spec 0130): the figures of the jobs of "Pick periods". "Questions" said what to read; "Read won deals" and "Read open deals"
// listed the deals, every page. This node makes one plain row { metric, period, value, note? } for each job:
//  - closed: the amounts of deals marked won whose won_time falls in the period's days (in the time zone of the Settings), exact whenever it is filed;
//  - pipeline: the amounts of all open deals as they stand when the run reads them (a snapshot, filed late with a Value Note after the closing days);
//  - "pipeline-qtd" takes only the open deals whose expected_close_date is no later than the quarter's end (overdue ones included; one
//    without that date is left out);
//  - the team's figure adds up every owner; a figure of one salesperson ("closed:owner=<Pipedrive user id>") takes the deals whose owner_id is exactly that id;
//  - 0 is not guessed: when no deal counts for a figure (for the team, or for that owner), nothing is sent: that is more often a missing right
//    or a wrong id than a real nothing, and a wrong 0 would stay.
// Pipedrive does not convert in this list, so every counted deal must be in the one currency of the Settings node.
// A run with nothing to do (every period already has a value) ends here quietly; a run that has something to tell fails with the report.
// Only the rows are sent to Ziffr: no deal, name, email or owner id leaves n8n.
@@PERIODS@@
const s = $('Settings').first().json;
const picked = $('Pick periods').first().json;
const asked = $('Questions').first().json;
if (picked.jobs.length === 0 && picked.skipped.length === 0) return [];
const KNOWN = ['closed', 'pipeline'];
const tz = String(s.timeZone || 'UTC').trim() || 'UTC';
const dealsOf = (node) => {
  const pages = $(node).all().map((i) => i.json);
  if (!pages.length || !pages.every((p) => p.success === true && (Array.isArray(p.data) || p.data === null))) throw new Error('Pipedrive did not answer with a list of deals (' + node + '). No figure was sent.');
  const last = pages[pages.length - 1];
  if (last.additional_data && last.additional_data.next_cursor) throw new Error('Pipedrive has more deals than this template reads (' + node + '). No figure was sent.');
  // A deal that moves to another page while they are read is counted once.
  return [...new Map(pages.flatMap((p) => p.data || []).map((d) => [d.id, d])).values()].filter((d) => d.is_deleted !== true);
};
// A time Pipedrive writes without a zone is in UTC.
const instant = (v) => {
  const t = String(v ?? '').trim().replace(' ', 'T');
  return Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(t) ? t : t + 'Z');
};
// The owner is a number; the id is compared whole and as written, never lower-cased or cut, so two different ids never match.
const ownerOf = (d) => String(d.owner_id !== null && typeof d.owner_id === 'object' ? d.owner_id.id : d.owner_id ?? '');
const needs = new Set(picked.jobs.map((j) => j.figure.name));
for (const n of needs) if (!KNOWN.includes(n)) throw new Error('Figures: the figure "' + String(n).slice(0, 40) + '" is not one this template reads. No figure was sent.');
let won = [];
let open = [];
if (needs.has('closed')) {
  // Every closed job must lie inside the days the read of the won deals was asked for.
  if (typeof asked.wonFrom !== 'string' || picked.jobs.some((j) => j.figure.name === 'closed' && !(j.from >= asked.wonFrom))) throw new Error('Figures: a closed figure has no window of won deals to read from. No figure was sent.');
  won = dealsOf('Read won deals').filter((d) => d.status === 'won').map((d) => {
    const at = instant(d.won_time);
    if (!Number.isFinite(at)) throw new Error('Pipedrive gave a won deal without the time it was won. No figure was sent.');
    return { d, day: todayIn(new Date(at), tz) };
  });
}
if (needs.has('pipeline')) open = dealsOf('Read open deals').filter((d) => d.status === 'open').map((d) => ({ d }));
const currency = String(s.currency ?? '').trim().toUpperCase();
if (picked.jobs.length > 0 && !/^[A-Z]{3}$/.test(currency)) throw new Error('Settings: currency is the three letters of the currency your deals are in, such as EUR.');
const others = new Set();
const seen = [...won, ...open];
const rows = [];
const mine = [];
const undated = new Set();
for (const j of picked.jobs) {
  const owner = j.figure.args.owner;
  let pool = (j.figure.name === 'closed' ? won.filter((x) => x.day >= j.from && x.day <= j.to) : open).filter((x) => owner === undefined || ownerOf(x.d) === owner);
  // Nothing in this figure is a true 0 when the token's user sees deals elsewhere in this run (any, or one of that owner).
  if (pool.length === 0 && (owner === undefined ? seen.length === 0 : !seen.some((x) => ownerOf(x.d) === owner))) {
    mine.push({ metric: j.metric, period: j.period, why: owner === undefined ? 'Pipedrive showed no deal at all in this run, so nothing is sent for the team (not 0): either there is none, or the token\'s user may not see the deals.' : 'Pipedrive showed no deal of that owner in this run, so nothing is sent for them (not 0). Check the owner id of its figure.' });
    continue;
  }
  if (j.until && j.figure.name === 'pipeline') {
    pool.filter((x) => !x.d.expected_close_date).forEach((x) => undated.add(x.d.id));
    pool = pool.filter((x) => x.d.expected_close_date && String(x.d.expected_close_date).slice(0, 10) <= j.until);
  }
  let value = 0;
  let unpriced = 0;
  for (const { d } of pool) {
    if (d.value === null || d.value === undefined) unpriced++;
    const amount = Number(d.value ?? 0);
    if (!Number.isFinite(amount)) throw new Error('Pipedrive gave a value that is not a number. No figure was sent.');
    if (amount !== 0 && String(d.currency ?? '').toUpperCase() !== currency) others.add(String(d.currency ?? '').slice(0, 3).toUpperCase() || 'none');
    value += amount;
  }
  const note = [j.note, unpriced ? unpriced + ' deal(s) have no value and count as 0' : ''].filter(Boolean).join('. ');
  rows.push({ metric: j.metric, period: j.period, value: Math.round(value * 100) / 100, ...(note ? { note } : {}) });
}
if (others.size) throw new Error('Some deals are not in ' + currency + ' (' + [...others].slice(0, 10).join(', ') + '). This template adds up one currency only. No figure was sent.');
if (undated.size) mine.push({ metric: '(deals)', why: undated.size + ' open deal(s) without an expected close date are not counted in the quarter-to-date pipeline' });
const report = runReport({ jobs: picked.jobs, skipped: [...picked.skipped, ...mine] }, rows.length);
if (rows.length === 0 && mine.length === 0) { console.log('Nothing new to file since last run.'); return []; }
return [{ json: { rows, skipped: [...picked.skipped, ...mine], none: report.text } }];
