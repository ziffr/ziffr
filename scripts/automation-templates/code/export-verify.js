// Ziffr -> this workflow: checks the signature, drops repeats and says which runs to fetch.
@@HMAC@@
const input = $input.first().json;
const headers = Object.fromEntries(Object.entries(input.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
const out = (httpStatus, rest = {}) => [{ json: { httpStatus, action: 'none', ...rest } }];

// 1. Who may send, decided as far as the headers can before the body is hashed: the flow's own start key
// ("Authorization: Bearer <startKey>", for another system), or Ziffr's signature over the raw body with a timestamp of the last
// five minutes. A secret replaced in the last 24 hours may sign too (oldSecret). A value still to fill in opens nothing.
const startKey = ownSecret(input.startKey);
const byKey = startKey !== '' && sameText(String(headers.authorization || ''), 'Bearer ' + startKey);
const secrets = [input.secret, input.oldSecret].map(ownSecret).filter(Boolean);
const timestamp = headers['x-ziffr-timestamp'] || '';
const given = (headers['x-ziffr-signature'] || '').split(',').map((h) => h.trim());
const mayBeSigned = secrets.length > 0 && /^\d{1,12}$/.test(timestamp) && Math.abs(Date.now() / 1000 - Number(timestamp)) <= 300 && given.length <= 2 && given.every((h) => /^sha256=[0-9a-f]{64}$/.test(h));
if (!byKey && !mayBeSigned) return out(401);
const bytes = await this.helpers.getBinaryDataBuffer(0, 'data');
if (bytes.length > 1000000) return out(413);
const raw = bytes.toString('utf8');
if (!byKey) {
  let match = false;
  for (const secret of secrets) {
    const expected = 'sha256=' + hmacHex(secret, timestamp + '.' + raw);
    for (const g of given) match = sameText(g, expected) || match;
  }
  if (!match) return out(401);
}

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
