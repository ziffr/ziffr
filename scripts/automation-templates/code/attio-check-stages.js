// Attio: are the stage titles of the node Stages the ones Attio has? Asked before any deal is read, so a typo stops the
// run with a plain message and not with an empty sum.
const st = $('Stages').first().json.stages;
const listed = $('Read stages').first().json.data;
if (!Array.isArray(listed)) throw new Error('Attio did not answer with a list of stages. Check the API key (it needs the permissions to read records and to read the object configuration). No figure was sent.');
const found = listed.map((x) => String(x.title));
const KEYS = ['won', 'lost', 'open'];
for (const k of KEYS) if (!Array.isArray(st[k]) || st[k].some((t) => typeof t !== 'string' || t.trim() === '')) throw new Error('Stages: ' + k + ' is a list of stage titles in quotes, such as [\'Lead\'].');
if (!st.won.length) throw new Error('Stages: won is empty. Name the stage(s) that mean a deal is won.');
if (!st.open.length) throw new Error('Stages: open is empty. Name the stage(s) of a deal that can still close.');
for (const k of KEYS) {
  const missing = st[k].filter((t) => !found.includes(t));
  if (missing.length) throw new Error('Stages: ' + k + ' names ' + missing.map((t) => '“' + t.slice(0, 60) + '”').join(', ') + ', which Attio does not have as a stage of deals. It has: ' + found.map((t) => '“' + t + '”').join(', ').slice(0, 500) + '. No figure was sent.');
}
for (const [a, b] of [['won', 'open'], ['lost', 'open'], ['won', 'lost']]) {
  const both = st[a].filter((t) => st[b].includes(t));
  if (both.length) throw new Error('Stages: “' + both[0].slice(0, 60) + '” is in both ' + a + ' and ' + b + '.');
}
// A figure is only sent when what it needs is named: a sum of nothing would pass for the real thing.
const given = (v) => v !== undefined && v !== null && String(v).trim() !== '' && !String(v).trim().startsWith('REPLACE-WITH-');
const cfg = $('Settings').first().json;
// The Feed's own figures count too (the Period node already left out any whose attribute is not set, so they never stop the run here:
// whoever may edit a Metric in Ziffr must not be able to halt the Feed for everybody).
const fromFeed = [].concat($('Period').first().json.feed ?? []);
const wants = (...fs) => fs.some((f) => fromFeed.some((m) => m?.figure === f)) || wantsNamed(...fs);
const wantsNamed = (...fs) => fs.some((f) => [cfg[f + 'Metric'], ...[].concat($('Owners').first().json.owners ?? []).map((l) => l?.[f])].some(given));
if (wants('commit', 'nextCommit') && !given(cfg.commitAttribute)) throw new Error('A Metric for commit is named, but Settings: commitAttribute is not set. Name the commit flag of your deals, or empty the Metric settings. No figure was sent.');
if (wants('worst', 'nextWorst') && !given(cfg.worstAttribute)) throw new Error('A Metric for worst case is named, but Settings: worstAttribute is not set. Name the attribute of your deals that holds the worst-case value, or empty the Metric setting. No figure was sent.');
if (wants('best', 'nextBest') && !given(cfg.bestAttribute)) throw new Error('A Metric for best case is named, but Settings: bestAttribute is not set. Name the attribute of your deals that holds the best-case value, or empty the Metric setting. No figure was sent.');
// A lost figure a Feed Metric asks for while no lost stage is named is left out with a note by the Figures node, never a stop.
if (wantsNamed('closedLost', 'yearLost') && !st.lost.length) throw new Error('A Metric for lost deals is named, but Stages: lost is empty. Name the stage(s) that mean a deal is lost, or empty the Metric setting. No figure was sent.');
return [{ json: { found } }];
