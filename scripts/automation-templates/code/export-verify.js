// Ziffr -> this workflow: checks the signature, drops repeats and says which runs to fetch.
@@HMAC@@
const input = $input.first().json;
const headers = Object.fromEntries(Object.entries(input.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
const raw = (await this.helpers.getBinaryDataBuffer(0, 'data')).toString('utf8');
const out = (httpStatus, rest = {}) => [{ json: { httpStatus, action: 'none', ...rest } }];

// 1. The signature, over the raw body, within five minutes; a secret replaced in the last 24 hours may sign too (oldSecret).
const secrets = [input.secret, input.oldSecret].filter((s) => s && !String(s).startsWith('REPLACE'));
const timestamp = headers['x-ziffr-timestamp'] || '';
const given = (headers['x-ziffr-signature'] || '').split(',').map((h) => h.trim()).filter((h) => /^sha256=[0-9a-f]{64}$/.test(h));
let match = false;
for (const secret of secrets) {
  const expected = 'sha256=' + hmacHex(secret, timestamp + '.' + raw);
  for (const g of given) match = sameText(g, expected) || match;
}
const signed = match && /^\d{1,12}$/.test(timestamp) && Math.abs(Date.now() / 1000 - Number(timestamp)) <= 300;
// Or another system sends the same message with this flow's own start key, "Authorization: Bearer <startKey>".
const startKey = String(input.startKey ?? '').trim();
const byKey = startKey.length >= 24 && !startKey.startsWith('REPLACE') && sameText(String(headers.authorization || ''), 'Bearer ' + startKey);
if (!byKey && !signed) return out(401);

let event;
try { event = JSON.parse(raw); } catch (e) { return out(400); }
const d = event && event.data;
if (!d || !d.export || (event.type !== 'export.ready' && event.type !== 'export.failed')) return out(200, { why: 'not an export' });
// The id and number go into an address: only the shapes Ziffr writes.
const id = String(d.export.id);
if (id !== String(input.exportId).trim() || !/^[0-9a-f-]{36}$/.test(id)) return out(200, { why: 'another export' });
if (!Number.isSafeInteger(d.run) || d.run < 1) return out(200, { why: 'no run' });
if (event.type === 'export.failed') return out(200, { action: 'failed', exportId: id, run: d.run });

// 2. From the last run fetched, so a message that never arrived is caught up with the next one. Static data only lasts while
// the workflow is active.
const last = $getWorkflowStaticData('global').last || 0;
if (d.run <= last) return out(200, { why: 'repeat' });
return out(200, { action: 'fetch', exportId: id, run: d.run, after: last || d.run - 1 });
