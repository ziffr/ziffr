// Checks every file against the SHA-256 the run lists, names it after its run, and remembers the newest run fetched.
@@HMAC@@
const wanted = $('Files to fetch').all();
const out = [];
let newest = 0;
for (let i = 0; i < $input.all().length; i++) {
  const bytes = await this.helpers.getBinaryDataBuffer(i, 'data');
  const { run, name, sha256: listed } = wanted[i].json;
  if (hex(sha256(bytes)) !== listed) throw new Error('Run ' + run + ': ' + name + ' does not match its checksum');
  const binary = $input.all()[i].binary;
  out.push({ json: { run, name }, binary: { data: { ...binary.data, fileName: 'run-' + run + '-' + name } }, pairedItem: { item: i } });
  newest = Math.max(newest, run);
}
const state = $getWorkflowStaticData('global');
state.last = Math.max(state.last || 0, newest);
return out;
