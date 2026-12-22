// Run report (spec 0130): what this run filled, filed late and skipped, each with its reason. It fails the run when nothing was sent and no
// Metric was skipped with a reason, so a silent run cannot look like a good one. "sent" is the number of rows that went to Ziffr.
@@PERIODS@@
const picked = $('Pick periods').first().json;
const sent = Number($input.first().json.sent ?? picked.jobs.length);
return [{ json: runReport(picked, sent) }];
