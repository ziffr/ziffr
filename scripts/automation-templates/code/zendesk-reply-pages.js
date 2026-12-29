// Zendesk, hours to the first reply: one item for each page of 100 tickets of each question that needs the tickets themselves.
// "Read totals" has counted them, so the number of pages is known and no address from an answer is ever followed. Zendesk's search hands
// over 1,000 tickets at most; a larger question is not read, and "Figures" says so. With nothing to read, one question that finds nothing.
const asked = $('Questions').all().map((i) => i.json);
const answers = $('Read totals').all().map((i) => i.json);
const wanted = new Set(((asked[0] && asked[0].jobs) || []).filter((j) => j.hours).map((j) => j.ask));
const pages = [];
asked.forEach((q, i) => {
  const count = Number(answers[i] && answers[i].count);
  if (q.idle || !wanted.has(q.key) || !(count > 0 && count <= 1000)) return;
  for (let page = 1; page <= Math.ceil(count / 100); page++) pages.push({ key: q.key, query: q.query, page });
});
if (pages.length === 0) return [{ json: { idle: true, query: 'type:ticket created<2000-01-01', page: 1 } }];
return pages.map((json) => ({ json }));
