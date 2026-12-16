// Zoho CRM: two grouped COQL queries (SUM ... GROUP BY Owner), so no deal is read, only totals per owner (and per currency
// when the Settings name one). Closed this quarter counts a deal in a won stage by its Closing_Date; the pipeline counts
// a deal in no won and no lost stage by its Closing_Date in the quarter. Zoho gives each total in the deal's own currency.
// An owner is a Zoho user id, a long number; Zoho may hand it as { id, name }, only the id is used.
const ownerKey = (id) => String(id);
const currency = String($('Settings').first().json.currency ?? '').trim().replace(/^REPLACE-WITH-[\s\S]*/, '').toUpperCase();
const totalsOf = (node) => {
  const answer = $(node).first().json;
  // Zoho answers a query that finds nothing with 204 and no body, which n8n hands over as an empty item.
  if (answer.data === undefined && Object.keys(answer).length === 0) return [];
  if (!Array.isArray(answer.data)) throw new Error('Zoho CRM did not answer with totals (' + node + '). No figure was sent.');
  if (answer.info && answer.info.more_records) throw new Error('Zoho CRM has more groups than one query hands out (' + node + '). No figure was sent.');
  return answer.data;
};
let unpriced = 0;
const others = new Set();
const take = (node, kind) => {
  for (const r of totalsOf(node)) {
    const amount = r['SUM(Amount)'] === null || r['SUM(Amount)'] === undefined ? 0 : Number(r['SUM(Amount)']);
    if (!Number.isFinite(amount)) throw new Error('Zoho CRM gave a total that is not a number. No figure was sent.');
    unpriced += Math.max(0, Number(r['COUNT(Stage)'] || 0) - Number(r['COUNT(Amount)'] || 0));
    if (currency !== '' && amount !== 0 && String(r.Currency ?? '').toUpperCase() !== currency) others.add(String(r.Currency ?? '').slice(0, 3).toUpperCase() || 'none');
    const owner = r.Owner !== null && typeof r.Owner === 'object' ? r.Owner.id : r.Owner;
    lines.push({ owner: String(owner ?? ''), kind, amount, category: '' });
  }
};
take('Read won totals', 'won');
take('Read open totals', 'open');
if (others.size) throw new Error('Some deals of this quarter are not in ' + currency + ' (' + [...others].slice(0, 10).join(', ') + '). This template adds up one currency only. No figure was sent.');
if (unpriced) notes.push({ why: unpriced + ' deal(s) have no amount and count as 0' });
