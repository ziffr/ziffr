// Attio: which currencies other than the home currency the deals that count are in, so that the next node asks for their
// rates once. Only the codes go to the rates service, never an amount or a deal.
const week = $('Week').first().json;
const notes = [];
@@READ@@
const foreign = [...new Set(counted.filter((l) => l.amount !== 0 && l.code !== home).map((l) => l.code))].sort();
// With nothing to convert the question still needs a valid one; its answer is not used.
return [{ json: { base: home, symbols: foreign.length ? foreign.join(',') : (home === 'USD' ? 'EUR' : 'USD') } }];
