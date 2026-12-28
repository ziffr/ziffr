/**
 * "When something changes" (spec 0110, section 4) for the Feed Automation Templates whose source can push: a webhook, shipped
 * switched off, that starts the same read as the schedule. No rule about numbers is in it: the call is only "something
 * changed", nothing of what it sends is read, and the full set is read again (a State Feed: an identical set changes
 * nothing). Airtable and Attio have change paths of their own in generate.mjs.
 * How each source makes the call is from its documentation; none is tried on a real account.
 */

/** The credential a source proves itself with. Made by the person in n8n, never in the file. */
export const CHANGE_CREDENTIAL = "Ziffr change call";

const HEADER = `Make the credential "${CHANGE_CREDENTIAL}" (Header Auth): Name Authorization, Value: Bearer, a space and a long random word of yours. Send that same header from the source.`;

// Per template: how the source calls, in plain words.
const SOURCES = {
  "google-sheets": { setup: "In the spreadsheet: Extensions > Apps Script. Paste a function that calls UrlFetchApp.fetch(address, { method: 'post', headers: { Authorization: 'Bearer <your word>' } }), then add an installable trigger for it: Triggers > Add > From spreadsheet > On change." },
  "google-forms": { setup: "In the form's Apps Script, paste a function that calls UrlFetchApp.fetch(address, { method: 'post', headers: { Authorization: 'Bearer <your word>' } }), then add an installable trigger for it: From form > On form submit." },
  excel: { setup: "In Power Automate: a flow that starts on a change of the workbook (OneDrive or SharePoint, When a file is modified) with an HTTP action (a premium action): POST to the address, header Authorization. Excel itself cannot call an address." },
  notion: { setup: "In the Notion database: Automations > a trigger such as Property edited or Page added > Send webhook. Add a custom header Authorization. Needs a paid Notion plan." },
  stripe: { signature: "stripe", setup: "In Stripe: Developers > Webhooks > add an endpoint with this address and the events that change your numbers (such as customer.subscription.updated and invoice.paid). Copy its signing secret (whsec_...) into Webhook settings: signingSecret." },
  shopify: { signature: "shopify", setup: "Create webhooks (such as orders/create and orders/updated) for this address with the Admin API of your app, and put the app's client secret into Webhook settings: signingSecret. Shopify signs every call with it. Webhooks made in the Shopify admin use the secret shown there instead." },
  hubspot: { setup: "In a HubSpot workflow: add the action Send a webhook (POST) with the authentication type API key in a request header named Authorization. Needs Data Hub (Operations Hub) Professional or higher." },
  "hubspot-forecast": "hubspot",
  "salesforce-forecast": { setup: "In Salesforce: a record-triggered Flow on Opportunity, with an HTTP Callout action through a Named Credential that adds the header Authorization. Run it asynchronously." },
  "pipedrive-forecast": { basic: true, setup: "In Pipedrive: Tools and apps > Webhooks > new webhook for deals (change, create, delete) with this address and HTTP authentication (user and password)." },
  "zoho-forecast": { setup: "In Zoho CRM: Setup > Automation > Actions > Webhooks: a POST to this address with the header Authorization, then a workflow rule on Deals (create or edit) that uses it." },
  servicenow: { setup: "In ServiceNow: a Business Rule (after, async) on the tables you count, that sends an outbound REST message to this address with the header Authorization.", ended: true },
  zendesk: { setup: "In Zendesk Admin Center: Apps and integrations > Webhooks: a webhook for this address with the authentication type API key, header name Authorization; then a trigger on tickets that uses it.", ended: true },
  netsuite: { setup: "In NetSuite: a User Event SuiteScript (afterSubmit) on the records you count that calls N/https.post to this address with the header Authorization.", ended: true },
  zuora: { setup: "In Zuora: a callout notification for the events you count, to this address, with a custom header Authorization.", ended: true },
  bigquery: { setup: "BigQuery cannot call an address itself. Whatever loads your table (your pipeline, a scheduler, a Cloud Function) calls this address with the header Authorization when it is done." },
  snowflake: { setup: "Snowflake calls an address only through External Network Access from a stored procedure and a task, or whatever loads your table calls it when it is done. Send the header Authorization." },
  any: { setup: "Your system sends a POST to this address with the header Authorization whenever a number changed." },
};

// Stripe and Shopify cannot send a header of their own: they sign the body, and the node checks the signature.
const CHECKS = {
  stripe: `const m = Object.fromEntries(String(headers['stripe-signature'] || '').split(',').filter((p) => p.startsWith('t=')).map((p) => ['t', p.slice(2)]));
const given = String(headers['stripe-signature'] || '').split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
if (!/^\\d{1,12}$/.test(m.t || '') || Math.abs(Date.now() / 1000 - Number(m.t)) > 300) return [];
const expected = crypto.createHmac('sha256', secret).update(Buffer.concat([Buffer.from(m.t + '.'), raw])).digest('hex');
const ok = given.some((v) => v.length === expected.length && crypto.timingSafeEqual(Buffer.from(v), Buffer.from(expected)));`,
  shopify: `const expected = Buffer.from(crypto.createHmac('sha256', secret).update(raw).digest('base64'));
const given = Buffer.from(String(headers['x-shopify-hmac-sha256'] || ''));
const ok = given.length === expected.length && crypto.timingSafeEqual(given, expected);`,
};

const checkCode = (kind) => `// Is this call really from ${kind === "stripe" ? "Stripe" : "Shopify"}? The signature is over the raw body, compared in constant time. Anything else is
// dropped: this node returns nothing, so no later node runs. Needs NODE_FUNCTION_ALLOW_BUILTIN=crypto on a self-hosted n8n.
const crypto = require('crypto');
const input = $input.first().json;
const headers = Object.fromEntries(Object.entries(input.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
const secret = String(input.signingSecret || '').trim();
if (!secret || secret.startsWith('REPLACE')) return [];
const raw = await this.helpers.getBinaryDataBuffer(0, 'data');
if (raw.length === 0 || raw.length > 1000000) return [];
${CHECKS[kind]}
return ok ? [{ json: {} }] : [];
`;

/** Adds the change path of a template to its workflow, or nothing when the template has none here. `id` is the template's id, `nid` makes node ids. */
export function addChangePath(w, id, nid) {
  let source = SOURCES[id];
  if (typeof source === "string") source = SOURCES[source];
  if (!source) return w;
  const schedule = w.nodes.find((n) => n.type === "n8n-nodes-base.scheduleTrigger");
  const settings = w.nodes.find((n) => n.name === "Settings");
  const y = Math.max(...w.nodes.filter((n) => n.type !== "n8n-nodes-base.stickyNote").map((n) => n.position[1])) + 420;
  let x = settings.position[0] - 220 * (source.signature ? 6 : 4);
  const next = () => (x += 220) - 220;
  const hook = { httpMethod: "POST", path: `${id}-REPLACE-WITH-A-LONG-RANDOM-STRING`, responseMode: "onReceived", options: source.signature ? { rawBody: true } : {} };
  if (!source.signature) hook.authentication = source.basic ? "basicAuth" : "headerAuth";
  const credentials = source.signature ? {} : { credentials: { [source.basic ? "httpBasicAuth" : "httpHeaderAuth"]: { name: CHANGE_CREDENTIAL } } };
  w.add("Something changed", "n8n-nodes-base.webhook", hook, next(), y, 2, { disabled: true, webhookId: nid(w.key, "change-hook"), ...credentials });
  const chain = ["Something changed"];
  if (source.signature) {
    w.add("Webhook settings", "n8n-nodes-base.set", { assignments: { assignments: [{ id: nid(w.key, "signingSecret"), name: "signingSecret", value: "REPLACE-WITH-THE-SIGNING-SECRET", type: "string" }] }, includeOtherFields: true, options: { stripBinary: false } }, next(), y, 3.4);
    w.code("Check the signature", checkCode(source.signature), next(), y);
    chain.push("Webhook settings", "Check the signature");
  }
  // A burst becomes one read a minute: the first call of a minute passes, and it waits until that minute is over, so
  // the read comes after every call it stands for.
  w.add("One read a minute", "n8n-nodes-base.removeDuplicates", { operation: "removeItemsSeenInPreviousExecutions", dedupeValue: "={{ Math.floor(Date.now() / 60000) }}", options: { historySize: 100 } }, next(), y, 2);
  w.add("Wait for the rest", "n8n-nodes-base.wait", { amount: "={{ 65 - (Math.floor(Date.now() / 1000) % 60) }}", unit: "seconds" }, next(), y, 1.1, { webhookId: nid(w.key, "change-wait") });
  w.code("Forget the call", "// The call only says that something changed. Nothing it sent goes further.\nreturn [{ json: {} }];\n", next(), y);
  chain.push("One read a minute", "Wait for the rest", "Forget the call");
  for (let i = 1; i < chain.length; i++) w.link(chain[i - 1], chain[i]);
  for (const to of w.conn[schedule.name].main[0]) w.link("Forget the call", to.node);

  const proof = source.signature ? "" : source.basic ? `\n\nMake the credential "${CHANGE_CREDENTIAL}" (Basic Auth): a user and a long random password of yours, and give the source the same two.` : `\n\n${HEADER}`;
  const ended = source.ended ? "\n\nThese figures are filled for periods that have ended, so a call brings no number earlier than its period ends." : "";
  w.add("Note How it updates", "n8n-nodes-base.stickyNote", {
    content: `How it updates (switch nodes on or off, nothing else changes)\n\nOn a schedule: only ${schedule.name} is on.\nWhen something changes: switch on Something changed, switch off ${schedule.name}.\nBoth: both on; the schedule catches anything a call missed.\n\n${source.setup}${proof}\n\nReplace the path of Something changed with a long random word; its Production URL is the address the source calls. A call without the right ${source.signature ? "signature" : "login"} does nothing. Many calls within a minute end in one read.${ended}\n\nIf you move this workflow to another n8n, keep that one's path and secret and change the address in the source. Not tried on a real account of this source.`,
    width: 600, height: 620,
  }, settings.position[0] - 220 * (source.signature ? 6 : 4) - 640, y - 120);
  return w;
}
