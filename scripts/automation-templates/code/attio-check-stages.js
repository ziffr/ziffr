// Attio: are the stage titles of the node Stages the ones Attio has? Asked before any deal is read, so a typo stops the
// run with a plain message and not with an empty sum.
const st = $('Stages').first().json.stages;
const listed = $('Read stages').first().json.data;
if (!Array.isArray(listed)) throw new Error('Attio did not answer with a list of stages. Check the API key (it needs the permissions to read records and to read the object configuration). No figure was sent.');
const found = listed.map((x) => String(x.title));
const KEYS = ['won', 'open', 'commit', 'bestCase'];
for (const k of KEYS) if (!Array.isArray(st[k]) || st[k].some((t) => typeof t !== 'string' || t.trim() === '')) throw new Error('Stages: ' + k + ' is a list of stage titles in quotes, such as [\'Lead\'].');
if (!st.won.length) throw new Error('Stages: won is empty. Name the stage(s) that mean a deal is won.');
if (!st.open.length) throw new Error('Stages: open is empty. Name the stage(s) of a deal that can still close.');
for (const k of KEYS) {
  const missing = st[k].filter((t) => !found.includes(t));
  if (missing.length) throw new Error('Stages: ' + k + ' names ' + missing.map((t) => '“' + t.slice(0, 60) + '”').join(', ') + ', which Attio does not have as a stage of deals. It has: ' + found.map((t) => '“' + t + '”').join(', ').slice(0, 500) + '. No figure was sent.');
}
const both = st.won.filter((t) => st.open.includes(t));
if (both.length) throw new Error('Stages: “' + both[0].slice(0, 60) + '” is in both won and open.');
for (const k of ['commit', 'bestCase']) {
  const outside = st[k].filter((t) => !st.open.includes(t));
  if (outside.length) throw new Error('Stages: ' + k + ' may name only stages that are also in open (“' + outside[0].slice(0, 60) + '” is not).');
}
// Commit and best case are only sent when their stages are named: a sum of nothing would pass for the real thing.
const given = (v) => v !== undefined && v !== null && String(v).trim() !== '' && !String(v).trim().startsWith('REPLACE-WITH-');
const wants = (f) => [$('Settings').first().json[f + 'Metric'], ...[].concat($('Owners').first().json.owners ?? []).map((l) => l?.[f])].some(given);
if (wants('commit') && !st.commit.length) throw new Error('A Metric for commit is named, but Stages: commit is empty. Name the stages of your commit, or empty the Metric setting. No figure was sent.');
if (wants('bestCase') && !st.bestCase.length && !st.commit.length) throw new Error('A Metric for best case is named, but Stages: bestCase and commit are both empty. Name the stages, or empty the Metric setting. No figure was sent.');
return [{ json: { found } }];
