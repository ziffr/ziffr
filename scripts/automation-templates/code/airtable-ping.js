// Airtable -> Ziffr (spec 0110), the change path, step 1: is this a real ping from our Airtable webhook?
// Airtable sends a "ping" (no data, only "something changed") with a signature: the header X-Airtable-Content-MAC holds
// "hmac-sha256=" and the hex HMAC-SHA256 of the raw body, made with the webhook's MAC secret (its base64 form is what Airtable
// shows once when the webhook is made). Anything that does not pass is dropped with no side effect: this node returns nothing,
// so no later node runs, and n8n answers every caller alike. Needs NODE_FUNCTION_ALLOW_BUILTIN=crypto on a self-hosted n8n.
// This node only decides "real or not" and hands on the cursor; it holds no rule about numbers.
const crypto = require('crypto');
const input = $input.first().json;
// The daily visit that keeps the webhook alive comes through the same Settings node but is not a ping.
if (!input.headers || typeof input.headers !== 'object') return [];
const headers = Object.fromEntries(Object.entries(input.headers).map(([k, v]) => [k.toLowerCase(), String(v)]));
const secret = String(input.macSecret || '').trim();
if (!secret || secret.startsWith('REPLACE')) return [];
const raw = (await this.helpers.getBinaryDataBuffer(0, 'data')).toString('utf8');
if (raw.length === 0 || raw.length > 20000) return [];
// 1. The signature, over the raw body, compared in constant time.
const m = /^hmac-sha256=([0-9a-fA-F]{64})$/.exec(headers['x-airtable-content-mac'] || '');
if (!m) return [];
const expected = crypto.createHmac('sha256', Buffer.from(secret, 'base64')).update(raw, 'utf8').digest();
const given = Buffer.from(m[1], 'hex');
if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return [];
// 2. Only after that is the body read; it must name our base and our webhook (ids are checked for their shape before they go into an address).
let ping;
try { ping = JSON.parse(raw); } catch (e) { return []; }
const baseId = ping && ping.base && ping.base.id;
const webhookId = ping && ping.webhook && ping.webhook.id;
if (!/^app[A-Za-z0-9]{14}$/.test(String(baseId)) || !/^ach[A-Za-z0-9]{14}$/.test(String(webhookId))) return [];
if (baseId !== String(input.baseId || '').trim() || webhookId !== String(input.webhookId || '').trim()) return [];
// 3. A ping no newer than the last one whose changes were read is a repeat: stop before it costs a call (Airtable allows 5 a second per base).
const state = $getWorkflowStaticData('global');
const sent = Date.parse(ping.timestamp);
if (Number.isFinite(sent) && Number.isFinite(state.airtablePingAt) && sent <= state.airtablePingAt) return [];
// 4. Where we read up to last time. A ping is only "something changed": one for changes already read finds nothing new.
const cursor = Number.isInteger(state.airtableCursor) && state.airtableCursor > 0 ? state.airtableCursor : undefined;
return [{ json: { baseId, webhookId, cursor, sent } }];
