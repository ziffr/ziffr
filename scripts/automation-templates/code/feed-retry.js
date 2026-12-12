// What now (spec 0043): decides what to do with Ziffr's answer to "Send to Ziffr", which keeps the whole answer (status, headers,
// body) instead of failing on a bad status. The node "Route" after it sends the run on:
//  - done:  Ziffr took the batch (2xx) and refused no value; "Check the answers" counts what happened;
//  - wait:  not now; "Wait to try again" waits, then "Send to Ziffr" sends the same items with the same key;
//  - stop:  the batch will not be taken as sent or a value was refused; "Ziffr did not take the values" says why;
//  - lookup: the tries ran out; "What Ziffr recorded" asks GET /api/v1/idempotency/{key} first, so the error says how far Ziffr got.
// The key is made once in "Shape values" and never changes for the same figures, so a try whose answer got lost records nothing twice.
const MAX_TRIES = 150; // about 24 hours: 30 s, 60 s, 120 s, 240 s, 480 s, then 10 minutes a try
const FIRST_WAIT = 30;
const LONGEST_WAIT = 600;
const CONFLICT_WAIT = 5; // a 409 `in_progress`: Ziffr's first call with this key still runs (or a dead one is taken over after 60 s of quiet)
const LONGEST_RETRY_AFTER = 3600;
const shaped = $('Shape values').first().json;
const answer = $input.first().json;
const tries = $runIndex + 1;
const status = Number(answer.statusCode ?? answer.status);
const body = answer.body !== null && typeof answer.body === 'object' ? answer.body : {};
const err = body.error !== null && typeof body.error === 'object' ? body.error : {};
const code = String(err.code ?? '');
const message = String(err.message ?? '');
const headers = answer.headers !== null && typeof answer.headers === 'object' ? answer.headers : {};
const sent = Number(headers['retry-after']);
const retryAfter = Number.isFinite(sent) && sent >= 0 ? Math.min(Math.ceil(sent), LONGEST_RETRY_AFTER) : null;
const backoff = Math.min(LONGEST_WAIT, FIRST_WAIT * Math.pow(2, tries - 1));
const out = (action, extra) => [{ json: { action, items: shaped.items, key: shaped.key, tries, ...extra } }];
const stop = (why) => out('stop', { why: why.replace(/\.?$/, '.') + ' Key: ' + shaped.key + '.' });
const said = (what) => what + (code ? ' (' + code + ')' : '') + (message ? ': ' + message : '');

if (status >= 200 && status < 300) {
  const results = Array.isArray(body.results) ? body.results : [];
  const refused = results.filter((r) => r && r.status === 'refused');
  if (refused.length === 0) return out('done', { results });
  // The other values were recorded all the same (each stands on its own); a new key is only for the values after they are fixed.
  const why = refused.slice(0, 10).map((r) => String(r.metric) + ' ' + String(r.period ?? '') + ' (' + String(r.code ?? 'refused') + '): ' + String(r.detail)).join('; ');
  return stop('Ziffr refused ' + refused.length + ' of ' + results.length + ' values: ' + why + (refused.length > 10 ? '; and more' : '') + '.');
}
// 409 `idempotency_conflict` is the same key with other values: waiting cannot help, and a new key would send the numbers twice.
if (status === 409 && code === 'idempotency_conflict') return stop('The same Idempotency-Key was used for other numbers.');
// Any other 409 is waited out with the same key, `in_progress` included. So are a lost answer (no status), 429, 500, 502, 503 and 504.
const retry = !Number.isFinite(status) || status === 409 || status === 429 || status === 500 || (status >= 502 && status <= 504);
if (!retry) return stop(said('Ziffr answered ' + status + ' and will not take this as it is.'));
if (tries >= MAX_TRIES) return out('lookup', { why: said('Ziffr kept answering ' + (Number.isFinite(status) ? status : 'with a network error') + ' for ' + tries + ' tries.') + ' Key: ' + shaped.key + '.' });
const itemsDone = status === 409 && code === 'in_progress' && Number.isFinite(Number(err.items_done)) ? Number(err.items_done) : null;
const progress = itemsDone === null ? undefined : 'Ziffr is still working on this batch: ' + itemsDone + ' of ' + shaped.items.length + ' items recorded so far.';
if (progress) console.log(progress);
const waitSeconds = status === 409 ? (retryAfter ?? CONFLICT_WAIT) : (retryAfter ?? backoff);
return out('wait', { waitSeconds, lastStatus: Number.isFinite(status) ? status : 'network error', ...(progress ? { progress } : {}) });
