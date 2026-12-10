// Any system -> Ziffr (spec 0043): the part that is about your system. Whatever your nodes before this one hand over must end
// as plain rows { metric, value, period? }: metric is a Metric's slug, value a number, period (optional) the period's first
// day as YYYY-MM-DD; a row without a period is the current period. At most 500 rows. Nothing else is copied out of a row,
// so nothing else of your system's data can reach Ziffr. The checks, and what is sent, are in the node after this one.
// As shipped it sends rows that are already in this shape and, when there are none, one example row, so that the
// workflow runs from end to end the first time.
const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;
const own = $input.all().map((i) => i.json).filter((j) => j && typeof j === 'object' && 'metric' in j && 'value' in j);
if (own.length) {
  return [{ json: { rows: own.map((j, n) => ({ row: n + 1, metric: j.metric, value: j.value, period: j.period })), none: 'Your system handed over no row with a metric and a value.' } }];
}
const metric = String($('Settings').first().json.metric ?? '').trim();
if (!SLUG.test(metric)) throw new Error('Settings: metric is not a Metric slug (lower case letters, digits and hyphens). Put the slug of one of your Metrics there.');
return [{ json: { rows: [{ row: 1, metric, value: 1 }], none: 'Nothing to send.' } }];
