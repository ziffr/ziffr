// Ziffr did not take the values (spec 0043): the one node where a delivery that cannot succeed ends. It fails the run on purpose,
// with Ziffr's reason, so that n8n shows the run as failed and an Error Trigger or error workflow can tell a person. To tell
// someone yourself instead, turn on the setting that continues after an error in this node and wire it on to Slack or mail.
// It is reached two ways: straight from "Route" (the batch will not be taken; the item holds `why`), or after "What Ziffr recorded"
// (the tries ran out; the item is that node's answer to GET /api/v1/idempotency/{key}, and "What now" holds the reason).
// If the lookup fails too, the old message is all there is.
const here = $input.first().json;
let gave = here;
let recorded = '';
if (here.why === undefined) {
  gave = $('What now').itemMatching(0).json;
  const status = Number(here.statusCode ?? here.status);
  const body = here.body !== null && typeof here.body === 'object' ? here.body : {};
  if (status === 200 && (body.state === 'running' || body.state === 'done') && Number.isFinite(Number(body.items_total))) {
    const results = Array.isArray(body.results) ? body.results : [];
    const refused = results.filter((r) => r && r.status === 'refused');
    recorded = ' Ziffr has ' + Number(body.items_done) + ' of ' + Number(body.items_total) + ' items recorded' + (body.state === 'running' ? ' (the batch is not finished)' : '') + '.';
    if (refused.length > 0) recorded += ' Refused: ' + refused.slice(0, 10).map((r) => String(r.metric) + ' ' + String(r.period ?? '') + ' (' + String(r.code ?? 'refused') + '): ' + String(r.detail)).join('; ') + (refused.length > 10 ? '; and more' : '') + '. Fix those by hand.';
    recorded += ' Do not send the recorded ones again, and do not make a new key for the same numbers.';
  }
}
if (gave.why !== undefined) throw new Error('Ziffr did not take the values (try ' + gave.tries + '): ' + gave.why + recorded);
return [];
