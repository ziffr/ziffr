// Attio: deals asked for by their stages, every page (the node "Read won deals" and "Read open deals"), and the rates of
// the European Central Bank (via Frankfurter) for the currencies other than the home currency. All adding up and all
// converting happens here: Ziffr is sent the final figures only. A deal in another currency is converted at the rate of the
// day of the run; a deal without a currency, or a currency without a rate, stops the run.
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
for (const l of counted) lines.push({ owner: l.owner, kind: l.kind, amount: l.code === home || l.amount === 0 ? l.amount : l.amount / rates[l.code], category: l.category });
if (unpriced) notes.push({ why: unpriced + ' deal(s) have no value and count as 0' });
if (undated) notes.push({ why: undated + ' open deal(s) have no date in ' + closeAttr.slice(0, 60) + ' and are not in the pipeline' });
if (!closeAttr) notes.push({ why: 'closeDateAttribute is empty: a won deal counts by the time its stage was set (' + stagedWon + ' deal(s) read so), and every open deal is in the pipeline, whatever its quarter' });
