// Shopify -> Ziffr (spec 0043): three figures for the month that has just ended, from what Shopify says of the orders and customers
// created in it: orders, revenue (in the shop's own currency) and new customers. Only read data is used and only these numbers
// leave: no order, no customer, no name, no address. A figure whose Metric slug is left empty is not sent.
// Test orders and cancelled orders are not counted. Revenue is each order's current total (after returns and refunds, with tax and
// shipping, as Shopify calls "current total price"), so a refund lowers the month the order was made in, not the month it was paid back.
@@SETTINGS@@
const slugs = { orders: want('ordersMetric'), revenue: want('revenueMetric'), customers: want('customersMetric') };
if (!slugs.orders && !slugs.revenue && !slugs.customers) throw new Error('Settings: name at least one Metric to fill.');
// Shopify only lets an app read the last 60 days of orders unless it was given access to all of them; a month that began longer
// ago would add up to a number that is too low, so the run stops instead of sending it.
if (String(s.allOrders ?? '').trim().toLowerCase() !== 'yes' && now.getTime() - from > 58 * 86400000) throw new Error('The month that ended began more than 58 days ago: Shopify shows an app only the last 60 days of orders unless it has the read_all_orders access. Run this in the first days of the month, or ask Shopify for that access and set allOrders in Settings to yes. No figure was sent.');

const failed = (what, body) => { if (!body || typeof body !== 'object' || Array.isArray(body.errors) && body.errors.length || !body.data) throw new Error('Shopify did not answer ' + what + ' (' + (body && Array.isArray(body.errors) && body.errors[0] ? String(body.errors[0].message) : 'no data') + '): no figure was sent.'); };
const pages = $('Read orders').all().map((i) => i.json);
if (pages.length === 0) throw new Error('Shopify sent no orders page: no figure was sent.');
pages.forEach((p) => { failed('for the orders', p); if (!p.data.orders || !p.data.orders.pageInfo || !Array.isArray(p.data.orders.nodes)) throw new Error('Shopify answered in a shape this template does not know: no figure was sent.'); });
if (pages[pages.length - 1].data.orders.pageInfo.hasNextPage === true) throw new Error('Shopify lists more orders than this template reads (12,500). Ask for a bigger template; no figure was sent.');
const counted = pages.flatMap((p) => p.data.orders.nodes).filter((o) => o && o.test !== true && !o.cancelledAt);
let revenue = 0;
let currency = '';
for (const o of counted) {
  const m = o.currentTotalPriceSet && o.currentTotalPriceSet.shopMoney;
  const amount = m ? Number(m.amount) : NaN;
  if (!Number.isFinite(amount) || typeof m.currencyCode !== 'string') throw new Error('An order has no total in the shop currency: no figure was sent.');
  if (currency !== '' && m.currencyCode !== currency) throw new Error('The orders are in more than one shop currency; no figure was sent.');
  currency = m.currencyCode;
  revenue += amount;
}

const rows = [];
if (slugs.orders) rows.push({ metric: slugs.orders, period, value: counted.length });
if (slugs.revenue) rows.push({ metric: slugs.revenue, period, value: Math.round(revenue * 100) / 100 });
if (slugs.customers) {
  const body = $('Count new customers').first().json;
  failed('for the new customers', body);
  const c = body.data.customersCount;
  if (!c || typeof c.count !== 'number' || !Number.isFinite(c.count) || c.count < 0 || c.precision !== 'EXACT') throw new Error('Shopify did not give an exact count of new customers: no figure was sent.');
  rows.push({ metric: slugs.customers, period, value: c.count });
}
return [{ json: { rows, skipped: [] } }];
