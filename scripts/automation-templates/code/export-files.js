// One item for each file of each run the API lists. The address is built from your Settings, never taken from the message.
const { exportId } = $('Verify and filter').first().json;
const base = String($('Settings').first().json.ziffrUrl).replace(/\/+$/, '');
const items = [];
for (const run of $input.first().json.items || []) {
  for (const f of run.files || []) {
    if (!/^[a-z]+\.(csv|json)$/.test(f.name) || !Number.isSafeInteger(run.number)) throw new Error('Unexpected file in the run list');
    items.push({ json: { run: run.number, name: f.name, sha256: f.sha256, url: base + '/api/v1/exports/' + encodeURIComponent(exportId) + '/runs/' + run.number + '/files/' + f.name } });
  }
}
return items;
