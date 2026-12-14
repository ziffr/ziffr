// Airtable -> Ziffr (spec 0110), the change path: once a day, ask Airtable to keep the webhook alive.
// Airtable ends a webhook after 7 days without a refresh, so the daily visit asks for one (a refresh adds 7 days). This node lets
// only that visit through (a ping is not one) and checks the two ids before they go into an address.
const input = $input.first().json;
if (input.headers) return [];
const baseId = String(input.baseId || '').trim();
const webhookId = String(input.webhookId || '').trim();
if (!/^app[A-Za-z0-9]{14}$/.test(baseId) || !/^ach[A-Za-z0-9]{14}$/.test(webhookId)) throw new Error('Webhook settings: fill in the base id (starts with app) and the webhook id (starts with ach), or switch the nodes for changes off again.');
return [{ json: { baseId, webhookId } }];
