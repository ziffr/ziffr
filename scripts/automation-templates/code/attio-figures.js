// Attio -> Ziffr: the sales forecast figures as they stand now, for the quarter that is running (and the Fiscal Year). The
// first part reads what Attio answered and makes one plain line per deal that counts (the node "Read ..."; the rules are in the
// part shared with the node that asks for rates); the next node gets the rows { metric, period, value } and notes for the person
// running it, which may name owner ids and stay in n8n. Only the rows are sent to Ziffr: no deal, name, email or owner id leaves n8n.
// All adding up and all converting happens here: a deal in another currency is converted at the rate of the day of the run
// (the European Central Bank, via Frankfurter); a deal without a currency, or a currency without a rate, stops the run.
// What is sent (each figure only when it has a Metric slug in the Settings node, or in a line of Owners):
//  - closedWon: deals won this quarter up to now;  closedLost: deals lost this quarter up to now;
//  - pipeline: the open deals that close this quarter;
//  - commit, bestCase, worstCase: closedWon plus the open deals of this quarter in the stages of that case (Stages node);
//  - yearClosed: deals won since the Fiscal Year began, filed under its first day;
//  - nextPipeline, nextCommit, nextBestCase, nextWorstCase: the same for open deals that close NEXT quarter, without the closed
//    part, filed under the current quarter (Ziffr takes no period that has not begun); they need closeDateAttribute;
//  - the team's figures add up every owner; a line in Owners adds up that owner's deals only;
//  - 0 is sent when Attio showed deals and the figure's own deals add up to nothing. When it showed no deal at all (for the
//    team, or for an owner of the table), nothing is sent: that is more often a missing right or a wrong id than a real
//    nothing, and a missing value can be typed in, while a wrong 0 would stay.
// Every run sends the figures as they are now; Ziffr (a Feed set to State) replaces the earlier ones and ignores identical ones.
const lines = [];
const notes = [];
@@READ@@
const rates = {};
let rateDate = '';
const foreign = [...new Set(counted.filter((l) => l.amount !== 0 && l.code !== home).map((l) => l.code))];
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
for (const l of counted) lines.push({ ...l, amount: l.code === home || l.amount === 0 ? l.amount : l.amount / rates[l.code] });
if (unpriced) notes.push({ why: unpriced + ' deal(s) have no value and count as 0' });
if (undated) notes.push({ why: undated + ' open deal(s) have no date in ' + closeAttr.slice(0, 60) + ' and are not in the pipeline' });
if (!closeAttr) notes.push({ why: 'closeDateAttribute is empty: a closed deal counts by the time its stage was set (' + stagedClosed + ' deal(s) read so), and every open deal is in the pipeline of this quarter, whatever its date' });

const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;
const OWNER = /^[A-Za-z0-9-]{1,40}$/;
const FIGURES = ['closedWon', 'closedLost', 'pipeline', 'commit', 'bestCase', 'worstCase', 'yearClosed', 'nextPipeline', 'nextCommit', 'nextBestCase', 'nextWorstCase'];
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
if (used.size === 0) throw new Error('Name at least one Metric to fill, in the Settings node or in Owners.');

const sum = (list) => list.reduce((total, l) => total + l.amount, 0);
const figuresOf = (list) => {
  const closed = sum(list.filter((l) => l.kind === 'won' && l.q));
  const open = list.filter((l) => l.kind === 'open');
  const now = open.filter((l) => l.q);
  const later = open.filter((l) => l.next);
  return {
    closedWon: closed,
    closedLost: sum(list.filter((l) => l.kind === 'lost' && l.q)),
    pipeline: sum(now),
    commit: closed + sum(now.filter((l) => l.commit)),
    bestCase: closed + sum(now.filter((l) => l.best)),
    worstCase: closed + sum(now.filter((l) => l.worst)),
    yearClosed: sum(list.filter((l) => l.kind === 'won' && l.y)),
    nextPipeline: sum(later),
    nextCommit: sum(later.filter((l) => l.commit)),
    nextBestCase: sum(later.filter((l) => l.best)),
    nextWorstCase: sum(later.filter((l) => l.worst)),
  };
};
// A figure that cannot be told is left out, and the run says why once.
const left = {};
for (const f of FIGURES) {
  if (f.startsWith('next') && !closeAttr) left[f] = 'closeDateAttribute is empty, so next quarter\'s deals cannot be told from this quarter\'s: no next-quarter figure is sent. Name a close date attribute of your deals in the Settings node.';
  else if (/orst/.test(f) && !STAGES.worstCase.length) left[f] = 'Stages: worstCase is empty, so no worst case is sent. Name the stages of your worst case, or leave the Metric setting empty.';
}
const said = new Set();
const rows = [];
const add = (slugs, list, who, nobody) => {
  if (!Object.values(slugs).some(Boolean)) return;
  if (list === null) { notes.push({ why: nobody }); return; }
  const values = figuresOf(list);
  for (const f of FIGURES) {
    if (!slugs[f]) continue;
    if (left[f]) { if (!said.has(f)) { said.add(f); notes.push({ why: left[f] }); } continue; }
    rows.push({ metric: slugs[f], period: f === 'yearClosed' ? p.yearFirst : p.quarterFirst, value: Math.round(values[f] * 100) / 100 });
  }
};
const read = (owner) => seen.some((o) => owner === undefined || ownerKey(o) === ownerKey(owner));
add(team, read() ? lines : null, 'team', 'Attio showed no deal at all in the stages of the Stages node: nothing is sent for the team (not 0). Check that the key may read the deals.');
for (const person of people) add(person.slugs, read(person.owner) ? lines.filter((l) => ownerKey(l.owner) === ownerKey(person.owner)) : null, person.owner, 'Attio showed no deal of owner ' + person.owner + ' in the stages of the Stages node: nothing is sent for them (not 0). Check the id.');
// Ids only, to help fill the table: whose deals are in this read and have no line.
const unlisted = [...new Set(seen.filter((o) => o !== '' && !seenOwners.has(ownerKey(o))))].filter((o) => OWNER.test(o));
if (unlisted.length) notes.push({ why: 'Owner ids with deals and no line in Owners (they count towards the team only): ' + unlisted.slice(0, 50).join(', ') + (unlisted.length > 50 ? ' and more' : '') });
return [{ json: { rows, skipped: notes, none: 'Nothing was sent for the quarter starting ' + p.quarterFirst + '. ' + notes.map((n) => n.why).join(' ') } }];
