// Airtable -> Ziffr (spec 0110), the change path, step 3: keep the cursor, and go on only when there is something new.
// Airtable answers { payloads: [...], cursor: <number>, mightHaveMore: <boolean> }. The payloads are never read: the table is read
// again in full by the nodes that follow, so a ping, a repeated ping and a nightly read all end in the same figures and
// Ziffr decides what they mean. The cursor is what makes repeats free: a ping for changes already read finds no payloads, and
// this node stops the run. Static data only lasts while the workflow is active, which is how a production workflow runs.
const answer = $input.first().json || {};
const payloads = Array.isArray(answer.payloads) ? answer.payloads : null;
if (payloads === null || !Number.isInteger(answer.cursor) || answer.cursor < 1) throw new Error('Airtable did not answer with a list of changes. Check that the access token has the scope webhook:manage and that the webhook id is the one of this table.');
const state = $getWorkflowStaticData('global');
state.airtableCursor = answer.cursor;
// Remember the ping's time only now, after the read worked, so a ping whose read failed may come again. A time ahead of this
// clock is not remembered: it would make every later ping look old.
const sent = $('Check the ping').first().json.sent;
if (Number.isFinite(sent) && sent <= Date.now() + 300000) state.airtablePingAt = sent;
if (payloads.length === 0) return [];
return [{ json: { changes: Math.min(payloads.length, 50), mightHaveMore: answer.mightHaveMore === true } }];
