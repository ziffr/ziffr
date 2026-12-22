// Pipedrive (spec 0130): what the jobs of "Pick periods" need to read, written from days the period helper worked out. The figure text of a
// Metric is data and never gets here: a job carries only a figure name of the template's table and, for a salesperson, an id the table
// checked as digits. The id is not put into any request: the reads list deals and "Figures" picks the owner's by exact id.
// Pipedrive cannot group, so there are two reads: the won deals changed since two days before the earliest day a "closed" job needs
// (a deal marked won was changed then or later), and the open deals as they stand now. A read nobody needs asks for deals changed after a
// day that has not come, so it answers with an empty list at once.
@@PERIODS@@
const picked = $('Pick periods').first().json;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const NEVER = '2999-01-01T00:00:00Z';
let wonFrom = null;
let open = false;
for (const j of picked.jobs) {
  if (j.figure.name === 'closed') {
    if (!DAY.test(String(j.from)) || !DAY.test(String(j.to))) throw new Error('A period of Pick periods is not written as days. No request was made.');
    if (wonFrom === null || j.from < wonFrom) wonFrom = j.from;
  } else if (j.figure.name === 'pipeline') open = true;
  else throw new Error('Questions: the figure "' + String(j.figure.name).slice(0, 40) + '" is not one this template reads. No request was made.');
}
return [{ json: { wonFrom, wonSince: wonFrom === null ? NEVER : addDays(wonFrom, -2) + 'T00:00:00Z', openSince: open ? '2000-01-01T00:00:00Z' : NEVER } }];
