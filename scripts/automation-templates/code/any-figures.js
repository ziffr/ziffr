// Any system -> Ziffr (spec 0043): the part that is about your system. Whatever your nodes before this one hand over must end
// as plain rows { metric, value, period? }: metric is a Metric's slug, value a number, period (optional) the period's first
// day as YYYY-MM-DD; a row without a period is the current period. At most 500 rows. Nothing else is copied out of a row,
// so nothing else of your system's data can reach Ziffr. The checks, and what is sent, are in the node after this one.
// It never makes a row up: until your nodes hand over at least one, the run fails and says what to do, so that no
// example value can reach a real Metric.
const own = $input.all().map((i) => i.json).filter((j) => j && typeof j === 'object' && 'metric' in j && 'value' in j);
if (!own.length) throw new Error('Nothing was sent: there is no row yet. Replace the node "Put your system here" with your own nodes, ending in rows with the fields metric and value (your own figure).');
return [{ json: { rows: own.map((j, n) => ({ row: n + 1, metric: j.metric, value: j.value, period: j.period })), none: 'Your system handed over no row with a metric and a value.' } }];
