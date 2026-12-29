// Zendesk, hours to the first reply: one item for each page of 100 tickets of each question that needs the tickets themselves.
// "Read totals" has counted them, so the number of pages is known and no address from an answer is ever followed. Zendesk's search hands
// over 1,000 tickets at most; a larger question is not read, and "Figures" says so. With nothing to read, one question that finds nothing.
const asked = $('Questions').all().map((i) => i.json);
const answers = $('Read totals').all().map((i) => i.json);
// Ticket texts come with the tickets, so none is fetched for hours that "Figures" would refuse anyway (it says why).
const overview = $('What is filled').all().map((i) => i.json);
const metricOf = new Map(overview.flatMap((p) => (p.metrics && p.metrics.items) || []).map((m) => [m.slug, m]));
const state = ((overview[0] || {}).update_mode === 'state');
const countOf = new Map(asked.map((q, i) => [q.key, Number(answers[i] && answers[i].count)]));
const sound = (j) => state && (metricOf.get(j.metric) || {}).submission_rule === 'average' &&
  (j.checks || []).every((c) => countOf.has(c.key) && (c.want === 'none') === (countOf.get(c.key) === 0));
const wanted = new Set(((asked[0] && asked[0].jobs) || []).filter((j) => j.hours && sound(j)).map((j) => j.ask));
const pages = [];
asked.forEach((q, i) => {
  const count = Number(answers[i] && answers[i].count);
  if (q.idle || !wanted.has(q.key) || !(count > 0 && count <= 1000)) return;
  for (let page = 1; page <= Math.ceil(count / 100); page++) pages.push({ key: q.key, query: q.query, page });
});
if (pages.length === 0) return [{ json: { idle: true, query: 'type:ticket created<2000-01-01', page: 1 } }];
return pages.map((json) => ({ json }));
