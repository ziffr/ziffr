// Zuora: a query is a job that runs for a while. This node looks at what "Check jobs" said: it goes on when every job is finished,
// asks to wait when one is still running, and gives up after 60 looks (about 15 minutes) or when Zuora says a job failed.
// The answer's file is read without the Zuora sign-in, and only from an Amazon S3 address, where Zuora puts it.
const FILE = /^https:\/\/[a-z0-9.-]+\.amazonaws\.com\/[^\s]*$/i;
const jobs = $input.all().map((i) => (i.json && i.json.data) || {});
for (const d of jobs) {
  if (typeof d.id !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(d.id)) throw new Error('Zuora did not answer with a query job. No figure was sent: check baseUrl and the Zuora user\'s permission "Run Data Queries".');
  if (d.queryStatus === 'failed' || d.queryStatus === 'cancelled') throw new Error('Zuora says the query job ' + d.queryStatus + '. No figure was sent. Open the job under Data Query in Zuora to see why. Without Invoice Settlement set creditMemos to no in Settings; without Charge Metrics, leave mrr out.');
}
const done = jobs.every((d) => d.queryStatus === 'completed');
if (!done && $runIndex >= 59) throw new Error('Zuora had not finished the queries after about 15 minutes. No figure was sent; the next run asks again.');
return jobs.map((d) => {
  if (done && !FILE.test(String(d.dataFile))) throw new Error('Zuora\'s answer file is not at an Amazon S3 address, so it is not read. No figure was sent.');
  return { json: { data: { id: d.id }, done, url: done ? d.dataFile : '' } };
});
