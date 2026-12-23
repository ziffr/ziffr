// Checks every file against the SHA-256 the run lists, names it after its run, and remembers the newest run fetched.
const crypto = require('crypto');
const wanted = $('Files to fetch').all();
const out = [];
let newest = 0;
for (let i = 0; i < $input.all().length; i++) {
  const bytes = await this.helpers.getBinaryDataBuffer(i, 'data');
  const { run, name, sha256 } = wanted[i].json;
  if (crypto.createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error('Run ' + run + ': ' + name + ' does not match its checksum');
  const binary = $input.all()[i].binary;
  out.push({ json: { run, name }, binary: { data: { ...binary.data, fileName: 'run-' + run + '-' + name } }, pairedItem: { item: i } });
  newest = Math.max(newest, run);
}
const state = $getWorkflowStaticData('global');
state.last = Math.max(state.last || 0, newest);
return out;
