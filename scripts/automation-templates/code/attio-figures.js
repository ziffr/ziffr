// Attio -> Ziffr: the sales forecast figures as they stand now, for the quarter that is running (and the Fiscal Year). The
// first part reads what Attio answered and makes one plain line per deal that counts (the node "Read ..."; the rules are in the
// part shared with the node that asks for rates); the next node gets the rows { metric, period, value } and notes for the person
// running it, which may name owner ids and stay in n8n. Only the rows are sent to Ziffr: no deal, name, email or owner id leaves n8n.
// All adding up and all converting happens here: a deal in another currency is converted at the rate of the day of the run
// (the European Central Bank, via Frankfurter); a deal without a currency, or a currency without a rate, stops the run.
// What is sent (each figure only when it has a Metric slug in the Settings node, or in a line of Owners). Of the open deals that
// close this quarter (V is a deal's value, W its worst-case value, B its best-case value, C its commit flag):
//  - pipeline: V of all of them, committed included;  commit: V of those with C on (a plain sum, not plus closed won);
//  - worst: W of all of them;  best: B of all of them (committed included: W and B are the low and high end of the deal's own
//    value, so C does not matter to them). A deal with no W (or no B) uses its own value V for that figure (a deal with no range
//    is read as "no spread"), and the output says how many did, per figure. A W or B of 0 is a number and is used as it is. W above V and B below V are not checked, only noted;
//  - closedWon, closedLost: deals won / lost this quarter up to now, and again for every EARLIER quarter of the Fiscal Year (the deals
//    that closed inside that quarter), each filed under its quarter's first day, so the figure of a quarter that has ended is rebuilt
//    from Attio on every run and a deal changed later corrects it;  yearWon, yearLost: since the Fiscal Year began, filed under its first day;
//  - nextPipeline, nextCommit, nextWorst, nextBest: the same four for open deals that close NEXT quarter, filed under the current
//    quarter (Ziffr takes no period that has not begun); they need closeDateAttribute;
//  - the team's figures add up every owner; a line in Owners adds up that owner's deals only;
//  - 0 is sent when Attio showed deals and the figure's own deals add up to nothing. When it showed no deal at all (for the
//    team, or for an owner of the table), nothing is sent: that is more often a missing right or a wrong id than a real
//    nothing, and a missing value can be typed in, while a wrong 0 would stay.
// The low case (closed won + worst), the high case (closed won + best) and the commit view (closed won + commit) are not worked
// out here: they are Derived Metrics (sums of Metrics) that the person makes in Ziffr.
// Every run sends the figures as they are now; Ziffr (a Feed set to State) replaces the earlier ones and ignores identical ones.
const lines = [];
const notes = [];
@@READ@@
const rates = {};
let rateDate = '';
const foreign = [...new Set(counted.flatMap(moneys).filter((m) => m.amount !== 0 && m.code !== home).map((m) => m.code))];
if (foreign.length) {
  const got = $('Read rates').first().json;
  // Frankfurter v1: { base, date, rates: { USD: 1.08 } }, "1 base is this many of the currency".
  const table = got && typeof got.rates === 'object' && got.rates !== null && !Array.isArray(got.rates) ? got.rates : {};
  for (const c of foreign) {
    const r = Number(table[c]);
    if (!Number.isFinite(r) || r <= 0) throw new Error('No exchange rate for ' + c + ' (to ' + home + ') from Frankfurter, so the deals in ' + c + ' cannot be added up. No figure was sent.');
    rates[c] = r;
  }
  rateDate = String(got.date ?? '').slice(0, 10);
  notes.push({ why: 'Rates used (European Central Bank' + (rateDate ? ', ' + rateDate : '') + '): ' + foreign.map((c) => '1 ' + home + ' = ' + rates[c] + ' ' + c).join('; ') });
}
const conv = (m) => (m === null ? null : { amount: m.code === home || m.amount === 0 ? m.amount : m.amount / rates[m.code], code: home });
for (const l of counted) lines.push({ ...l, amount: conv(l).amount, code: home, w: conv(l.w), b: conv(l.b) });
// Worst and best case count every open deal of the period, committed ones too. An empty value counts the deal's own value (already in the
// home currency here), and is reported, per figure. A value on the "wrong" side of V is used as given.
for (const [when, key] of [['this quarter', 'q'], ['next quarter', 'next']]) {
  const open = lines.filter((l) => l.kind === 'open' && l[key]);
  for (const [attrName, field, label, odd, oddWhy] of [[worstAttr, 'w', 'worst case', (l) => l.w.amount > l.amount + 0.005, 'above the deal\'s value'], [bestAttr, 'b', 'best case', (l) => l.b.amount < l.amount - 0.005, 'below the deal\'s value']]) {
    if (!attrName) continue;
    const lacking = open.filter((l) => l[field] === null).length;
    if (lacking) {
      notes.push({ why: label[0].toUpperCase() + label.slice(1) + ': ' + lacking + ' of ' + open.length + ' deal(s) closing ' + when + ' had no ' + attrName.slice(0, 60) + ' and counted its value' });
      for (const l of open) if (l[field] === null) l[field] = { amount: l.amount, code: home };
    }
    const strange = open.filter((l) => l[field] !== null && odd(l)).length;
    if (strange) notes.push({ why: strange + ' deal(s) closing ' + when + ' have a ' + label + ' value ' + oddWhy + ' (' + attrName.slice(0, 60) + '); it is used as it is' });
  }
}
if (unpriced) notes.push({ why: unpriced + ' deal(s) have no value and count as 0' });
if (noCycle) notes.push({ why: noCycle + ' closed deal(s) have no usable creation time or close before they were made: they count in the totals and the numbers of deals, not in the sales cycle days' });
if (undated) notes.push({ why: undated + ' open deal(s) have no date in ' + closeAttr.slice(0, 60) + ' and are not in the pipeline' });
if (!closeAttr) notes.push({ why: 'closeDateAttribute is empty: a closed deal counts by the time its stage was set (' + stagedClosed + ' deal(s) read so), and every open deal is in the pipeline of this quarter, whatever its date' });

const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;
const OWNER = /^[A-Za-z0-9-]{1,40}$/;
const FIGURES = ['closedWon', 'closedLost', 'pipeline', 'commit', 'worst', 'best', 'yearWon', 'yearLost', 'nextPipeline', 'nextCommit', 'nextWorst', 'nextBest',
  // How many deals, and the sales cycle in days (close day minus the day Attio made the deal) of the closed ones: the average and the median.
  'pipelineDeals', 'commitDeals', 'nextPipelineDeals', 'nextCommitDeals',
  'closedWonCommit', 'closedWonDeals', 'closedLostDeals', 'yearWonDeals', 'yearLostDeals',
  'closedWonCycleAvg', 'closedWonCycleMedian', 'closedLostCycleAvg', 'closedLostCycleMedian', 'yearWonCycleAvg', 'yearWonCycleMedian', 'yearLostCycleAvg', 'yearLostCycleMedian'];
const s = cfg;
const slugIn = (value, where) => {
  const v = String(value ?? '').trim();
  // Every figure is optional: an empty setting, or one left as it came, sends nothing for it.
  if (v === '' || v.startsWith('REPLACE-WITH-')) return '';
  if (!SLUG.test(v)) throw new Error(where + ' is not a Metric slug (lower case letters, digits and hyphens), or leave it empty to skip that figure.');
  return v;
};
const used = new Set();
const once = (slug) => {
  if (!slug) return slug;
  if (used.has(slug)) throw new Error('The Metric ' + slug + ' is named twice (Settings or Owners); each figure needs its own. No figure was sent.');
  used.add(slug);
  return slug;
};
const team = {};
for (const f of FIGURES) team[f] = once(slugIn(s[f + 'Metric'], 'Settings: ' + f + 'Metric'));

const table = $('Owners').first().json.owners;
if (!Array.isArray(table)) throw new Error('Owners: OWNERS is not a list.');
const seenOwners = new Set();
const people = table.map((line, i) => {
  const where = 'Owners, line ' + (i + 1);
  const owner = String(line?.owner ?? '').trim();
  if (!OWNER.test(owner)) throw new Error(where + ': owner is not an owner id (letters and digits only, as the CRM shows it).');
  const extra = Object.keys(line).filter((k) => k !== 'owner' && !FIGURES.includes(k));
  if (extra.length) throw new Error(where + ': “' + extra[0].slice(0, 40) + '” is not known; a line takes owner, ' + FIGURES.join(', ') + '.');
  if (seenOwners.has(ownerKey(owner))) throw new Error(where + ': the same owner appears twice.');
  seenOwners.add(ownerKey(owner));
  const slugs = {};
  for (const f of FIGURES) slugs[f] = once(slugIn(line[f], where + ': ' + f));
  return { owner, slugs };
});
// The Feed's own Metrics: a Metric whose figure text in Ziffr is a figure name (closedWon) or a figure name narrowed to a salesperson
// (closedWon:owner=<id>) is filled without a slug in Settings or Owners. The text is only a key to look up: the name is matched
// exactly against FIGURES, the owner id must look like an id (OWNER) and is only ever compared, never put into a request. A Metric
// the Settings or Owners already name, or a figure the Settings already fill, is left to them. Anything else that is odd is skipped and said.
// The Period node has already checked each of them (exact name, owner id shape, period, what the figure needs) and left out the wrong
// ones; here a slug that is not a slug, one the Settings or Owners already use, or a figure they already fill, is left out again.
for (const why of p.feedSkipped ?? []) notes.push({ why });
for (const m of p.feed ?? []) {
  const name = m.figure;
  const slug = typeof m.slug === 'string' && SLUG.test(m.slug) ? m.slug : '';
  const owner = String(m.owner ?? '');
  if (!slug || !FIGURES.includes(name) || (owner !== '' && !OWNER.test(owner))) continue;
  if (used.has(slug)) continue; // already named in Settings or Owners
  let slugs = team;
  if (owner) {
    let person = people.find((x) => ownerKey(x.owner) === ownerKey(owner));
    if (!person) { person = { owner, slugs: Object.fromEntries(FIGURES.map((f) => [f, ''])), fromFeed: true }; people.push(person); seenOwners.add(ownerKey(owner)); }
    slugs = person.slugs;
  }
  if (slugs[name]) { notes.push({ why: 'The Metric ' + slug + ' has the figure ' + name + ', which the Settings or Owners already fill with another Metric: it is skipped.' }); continue; }
  slugs[name] = once(slug);
}
if (used.size === 0) throw new Error('Name at least one Metric to fill: give a Metric of the Feed its figure in Ziffr, or name it in the Settings node or in Owners.');

const sum = (list, field) => list.reduce((total, l) => total + (field === undefined ? l.amount : l[field] === null ? 0 : l[field].amount), 0);
const timed = (l) => l.filter((x) => x.days !== null && x.days !== undefined);
const mean = (l) => (l.length ? Math.round((l.reduce((t, x) => t + x.days, 0) / l.length) * 10) / 10 : null);
const median = (l) => {
  if (!l.length) return null;
  const d = l.map((x) => x.days).sort((x, y) => x - y);
  const m = d.length >> 1;
  return d.length % 2 ? d[m] : (d[m - 1] + d[m]) / 2;
};
// What the closed deals of a span add up to: the amount (and the part of the won amount that was committed), how many, and their sales cycle (a figure with no deal to tell it from is null and is not sent).
const closedSet = (list, keep, prefix) => {
  const won = list.filter((l) => l.kind === 'won' && keep(l));
  const lost = list.filter((l) => l.kind === 'lost' && keep(l));
  return {
    [prefix + 'Won']: sum(won), [prefix + 'Lost']: sum(lost), [prefix + 'WonCommit']: sum(won.filter((l) => l.commit)), [prefix + 'WonDeals']: won.length, [prefix + 'LostDeals']: lost.length,
    [prefix + 'WonCycleAvg']: mean(timed(won)), [prefix + 'WonCycleMedian']: median(timed(won)), [prefix + 'LostCycleAvg']: mean(timed(lost)), [prefix + 'LostCycleMedian']: median(timed(lost)),
  };
};
const figuresOf = (list) => {
  const open = list.filter((l) => l.kind === 'open');
  const now = open.filter((l) => l.q);
  const later = open.filter((l) => l.next);
  return {
    ...closedSet(list, (l) => l.q, 'closed'),
    ...closedSet(list, (l) => l.y, 'year'),
    pipeline: sum(now),
    commit: sum(now.filter((l) => l.commit)),
    worst: sum(now, 'w'),
    best: sum(now, 'b'),
    pipelineDeals: now.length,
    commitDeals: now.filter((l) => l.commit).length,
    // One entry per earlier quarter of the Fiscal Year, in order (the quarter running is not in it: its figures are above).
    earlier: p.quarters.slice(0, -1).map((k, i) => ({ period: k.first, ...closedSet(list, (l) => l.qi === i, 'closed') })),
    nextPipeline: sum(later),
    nextCommit: sum(later.filter((l) => l.commit)),
    nextWorst: sum(later, 'w'),
    nextBest: sum(later, 'b'),
    nextPipelineDeals: later.length,
    nextCommitDeals: later.filter((l) => l.commit).length,
  };
};
// A figure that cannot be told is left out, and the run says why once.
const left = {};
for (const f of FIGURES) {
  // Never a 0 for a figure whose attribute or stage is not set: a sum of nothing would pass for the real thing and could replace a recorded value.
  if (f.includes('ommit') && !commitAttr) left[f] = 'commitAttribute is not set, so no commit figure is sent. Name the commit flag of your deals in the Settings node.';
  else if (/^(worst|nextWorst)$/.test(f) && !worstAttr) left[f] = 'worstAttribute is not set, so no worst-case figure is sent. Name it in the Settings node.';
  else if (/^(best|nextBest)$/.test(f) && !bestAttr) left[f] = 'bestAttribute is not set, so no best-case figure is sent. Name it in the Settings node.';
  else if (f.includes('Lost') && !(STAGES.lost ?? []).length) left[f] = 'Stages: lost is empty, so no lost figure is sent. Name the stage(s) that mean a deal is lost.';
  else if (f.startsWith('next') && !closeAttr) left[f] = 'closeDateAttribute is empty, so next quarter\'s deals cannot be told from this quarter\'s: no next-quarter figure is sent. Name a close date attribute of your deals in the Settings node.';
}
const said = new Set();
const rows = [];
// Earlier quarters come after every current figure, so a call that is cut at its row limit loses history, not the quarter running.
const history = [];
const add = (slugs, list, who, nobody) => {
  if (!Object.values(slugs).some(Boolean)) return;
  if (list === null) { notes.push({ why: nobody }); return; }
  const values = figuresOf(list);
  for (const f of FIGURES) {
    if (!slugs[f]) continue;
    if (left[f]) { if (!said.has(f)) { said.add(f); notes.push({ why: left[f] }); } continue; }
    if (values[f] === null) continue; // no closed deal to tell a sales cycle from
    rows.push({ metric: slugs[f], period: f.startsWith('year') ? p.yearFirst : p.quarterFirst, value: Math.round(values[f] * 100) / 100 });
  }
  for (const f of FIGURES.filter((x) => x.startsWith('closed'))) {
    if (!slugs[f]) continue;
    for (const k of values.earlier) if (k[f] !== null) history.push({ metric: slugs[f], period: k.period, value: Math.round(k[f] * 100) / 100 });
  }
};
const read = (owner) => seen.some((o) => owner === undefined || ownerKey(o) === ownerKey(owner));
add(team, read() ? lines : null, 'team', 'Attio showed no deal at all in the stages of the Stages node: nothing is sent for the team (not 0). Check that the key may read the deals.');
for (const person of people) add(person.slugs, read(person.owner) ? lines.filter((l) => ownerKey(l.owner) === ownerKey(person.owner)) : null, person.owner, 'Attio showed no deal of owner ' + person.owner + ' in the stages of the Stages node: nothing is sent for them (not 0). Check the id.');
// Ids only, to help fill the table: whose deals are in this read and have no line.
const unlisted = [...new Set(seen.filter((o) => o !== '' && !seenOwners.has(ownerKey(o))))].filter((o) => OWNER.test(o));
if (unlisted.length) notes.push({ why: 'Owner ids with deals and no line in Owners (they count towards the team only): ' + unlisted.slice(0, 50).join(', ') + (unlisted.length > 50 ? ' and more' : '') });
rows.push(...history);
return [{ json: { rows, skipped: notes, none: 'Nothing was sent for the quarter starting ' + p.quarterFirst + '. ' + notes.map((n) => n.why).join(' ') } }];
