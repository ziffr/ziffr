// Why Code: may this call start the run? Either Ziffr's Webhook signature over the raw body, with a fresh timestamp and
// not seen before, or "Authorization: Bearer <startKey>". Anything else returns nothing, so no later node runs. Nothing
// the caller sent goes further. While startKey and signingSecret are not filled in, every call is refused.
@@HMAC@@
const input = $input.first().json;
const headers = Object.fromEntries(Object.entries(input.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
const own = (v) => { const s = String(v ?? '').trim(); return s.length >= 24 && !s.startsWith('REPLACE') ? s : ''; };
const startKey = own(input.startKey);
const secret = own(input.signingSecret);
const go = [{ json: {} }];
const bearer = /^Bearer ([!-~]{1,200})$/.exec(String(headers.authorization || '').trim());
if (startKey && bearer && sameText(bearer[1], startKey)) return go;

const timestamp = headers['x-ziffr-timestamp'] || '';
if (!secret || !/^\d{1,12}$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return [];
const given = String(headers['x-ziffr-signature'] || '').split(',').map((h) => h.trim());
if (given.length > 2) return [];
let raw;
try { raw = await this.helpers.getBinaryDataBuffer(0, 'data'); } catch (e) { return []; }
if (raw.length > 100000) return [];
const expected = 'sha256=' + hmacHex(secret, Buffer.concat([Buffer.from(timestamp + '.'), raw]));
let match = false;
for (const g of given) match = sameText(g, expected) || match;
if (!match) return [];
// A delivery counts once. Kept a little longer than a timestamp stays fresh; static data lasts while the workflow is active.
const state = $getWorkflowStaticData('global');
state.asked = state.asked || {};
const now = Date.now();
for (const [k, t] of Object.entries(state.asked)) if (now - t > 660000) delete state.asked[k];
if (state.asked[expected]) return [];
state.asked[expected] = now;
return go;
