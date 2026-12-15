// Attio -> this workflow: checks that a webhook delivery really comes from Attio, and keeps the record events.
// Attio signs the raw request body with HMAC-SHA256 (hex) and the webhook's secret, in the header Attio-Signature (also
// sent as X-Attio-Signature). A delivery whose signature does not match, or a missing secret, stops the run here.
// Needs NODE_FUNCTION_ALLOW_BUILTIN=crypto on a self-hosted n8n.
const crypto = require('crypto');
const input = $input.first().json;
const secret = String($('Settings').first().json.attioWebhookSecret ?? '').trim();
if (!secret || secret.startsWith('REPLACE-WITH-')) throw new Error('Settings: attioWebhookSecret is empty. Put the secret Attio gave you when you made the webhook there. The delivery was not used.');
const headers = Object.fromEntries(Object.entries(input.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
const given = Buffer.from(String(headers['attio-signature'] || headers['x-attio-signature'] || '').trim().toLowerCase());
const raw = await this.helpers.getBinaryDataBuffer(0, 'data');
const expected = Buffer.from(crypto.createHmac('sha256', secret).update(raw).digest('hex'));
// Constant time; a different length is already a mismatch (timingSafeEqual would throw).
if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) throw new Error('Attio webhook: the signature is missing or does not match, so the delivery was not used.');

// Attio sends { webhook_id, events: [{ event_type, id: { workspace_id, object_id, record_id, ... }, actor }] }, one event a
// delivery today, an array in principle. The events carry no values: they only say that something changed.
let body;
try { body = JSON.parse(raw.toString('utf8')); } catch (e) { return []; }
const KINDS = ['record.created', 'record.updated', 'record.deleted', 'record.merged'];
const events = (body && Array.isArray(body.events) ? body.events : [])
  .filter((e) => e && KINDS.includes(e.event_type) && e.id && typeof e.id.object_id === 'string')
  .slice(0, 1000)
  .map((e) => ({ event_type: e.event_type, object_id: e.id.object_id }));
if (!events.length) return [];
return [{ json: { events } }];
