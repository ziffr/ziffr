// Shopify -> Ziffr (spec 0043): three figures for the month that has just ended, each one as Shopify itself gives it: the orders and
// the total sales of the month from a ShopifyQL report (Shopify's own "sales" report, worked out by Shopify), and Shopify's own count
// of customers created in the month. Ziffr is a record of numbers, not a calculation engine, so nothing is added up, filtered or
// compared here: no order is read, no test or cancelled order is taken out, no currency is checked. Whatever Shopify's report counts
// is what is sent; the figure is only passed on, as a number. A figure whose Metric slug is left empty is not sent.
@@SETTINGS@@
const slugs = { orders: want('ordersMetric'), sales: want('salesMetric'), customers: want('customersMetric') };
if (!slugs.orders && !slugs.sales && !slugs.customers) throw new Error('Settings: name at least one Metric to fill.');

const failed = (what, body) => { if (!body || typeof body !== 'object' || Array.isArray(body.errors) && body.errors.length || !body.data) throw new Error('Shopify did not answer ' + what + ' (' + (body && Array.isArray(body.errors) && body.errors[0] ? String(body.errors[0].message) : 'no data') + '): no figure was sent.'); };
const rows = [];
if (slugs.orders || slugs.sales) {
  const body = $('Read sales').first().json;
  failed('for the sales report', body);
  const q = body.data.shopifyqlQuery;
  if (!q || (Array.isArray(q.parseErrors) && q.parseErrors.length)) throw new Error('Shopify refused the sales report (' + (q && q.parseErrors && q.parseErrors[0] ? String(q.parseErrors[0]) : 'no answer') + '): no figure was sent.');
  const t = q.tableData;
  if (!t || !Array.isArray(t.rows) || t.rows.length !== 1) throw new Error('Shopify did not give one line for the month: no figure was sent.');
  // A line comes as an object by column name, or, on an older API version, as a list in the order of the columns.
  const names = Array.isArray(t.columns) ? t.columns.map((c) => c && c.name) : [];
  const line = t.rows[0];
  const get = (name) => Array.isArray(line) ? line[names.indexOf(name)] : line && line[name];
  const number = (name) => { const v = get(name); const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN; if (!Number.isFinite(n)) throw new Error('Shopify gave no number for ' + name + ': no figure was sent.'); return n; };
  if (slugs.orders) rows.push({ metric: slugs.orders, period, value: number('orders') });
  if (slugs.sales) rows.push({ metric: slugs.sales, period, value: number('total_sales') });
}
if (slugs.customers) {
  const body = $('Count new customers').first().json;
  failed('for the new customers', body);
  const c = body.data.customersCount;
  if (!c || typeof c.count !== 'number' || !Number.isFinite(c.count) || c.count < 0 || c.precision !== 'EXACT') throw new Error('Shopify did not give an exact count of new customers: no figure was sent.');
  rows.push({ metric: slugs.customers, period, value: c.count });
}
return [{ json: { rows, skipped: [] } }];
