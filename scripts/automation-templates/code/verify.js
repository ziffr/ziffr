// Ziffr -> @@LABEL@@: checks the signature, drops repeats, own echoes and old news, and decides what to do.
@@HMAC@@
const SYSTEM = '@@SYSTEM@@';
const LIMIT = 100;
@@HELPERS@@
const extra = @@EXTRA@@;
const input = $input.first().json;
const headers = Object.fromEntries(Object.entries(input.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
const out = (httpStatus, rest = {}) => [{ json: { httpStatus, action: 'none', ...rest } }];

// 1. Who may send, decided as far as the headers can before the body is hashed: the flow's own start key
// ("Authorization: Bearer <startKey>", for another system), or Ziffr's signature over the raw body with a timestamp of the last
// five minutes. A secret replaced in the last 24 hours may sign too (oldSecret). A value still to fill in opens nothing.
const startKey = ownSecret(input.startKey);
const byKey = startKey !== '' && sameText(String(headers.authorization || ''), 'Bearer ' + startKey);
const secrets = [input.secret, input.oldSecret].map(ownSecret).filter(Boolean);
const timestamp = headers['x-ziffr-timestamp'] || '';
const given = (headers['x-ziffr-signature'] || '').split(',').map((h) => h.trim());
const mayBeSigned = secrets.length > 0 && /^\d{1,12}$/.test(timestamp) && Math.abs(Date.now() / 1000 - Number(timestamp)) <= 300 && given.length <= 2 && given.every((h) => /^sha256=[0-9a-f]{64}$/.test(h));
if (!byKey && !mayBeSigned) return out(401);
const bytes = await this.helpers.getBinaryDataBuffer(0, 'data');
if (bytes.length > 1000000) return out(413);
const raw = bytes.toString('utf8');
if (!byKey) {
  let match = false;
  for (const secret of secrets) {
    const expected = 'sha256=' + hmacHex(secret, timestamp + '.' + raw);
    for (const g of given) match = sameText(g, expected) || match;
  }
  if (!match) return out(401);
}

let event;
try { event = JSON.parse(raw); } catch (e) { return out(400); }
const d = event && event.data;
if (!event || typeof event.type !== 'string' || !event.type.startsWith('action.') || !d || typeof d.ref !== 'string') return out(200);

// Only the Tasks of the person whose list this is: a Webhook is sent every Action of the Workspace, and a task of someone else in
// this list could be ticked off here in their name. No address filled in, nothing is taken.
const mine = String(input.assigneeEmail || '').trim().toLowerCase();
if (!mine || mine.startsWith('replace') || !d.assignee || String(d.assignee.email || '').trim().toLowerCase() !== mine) return out(200, { why: 'not for this list' });

// 2. Once per delivery: Ziffr sends at least once. Static data only lasts while the workflow is active.
const state = $getWorkflowStaticData('global');
state.seen = state.seen || {};
state.latest = state.latest || {};
const now = Date.now();
for (const [k, t] of Object.entries(state.seen)) if (now - t > 86400000) delete state.seen[k];
for (const [k, v] of Object.entries(state.latest)) if (now - v.t > 30 * 86400000) delete state.latest[k];
// The id in the signed body is the delivery id; the header is not signed, so it is not trusted.
const delivery = typeof event.id === 'string' ? event.id : '';
if (!delivery) return out(200, { why: 'no id' });
if (state.seen[delivery]) return out(200, { why: 'repeat' });
state.seen[delivery] = now;

// 3. Not our own echo, only Tasks, only the newest news per Action.
if (d.source && d.source.type === 'webhook' && d.source.webhook_id === input.webhookId) return out(200, { why: 'echo' });
if (d.kind !== 'task') return out(200, { why: 'question' });
const seenUpdate = state.latest[d.ref];
if (seenUpdate && Date.parse(d.updated_at) < Date.parse(seenUpdate.u)) return out(200, { why: 'older' });
state.latest[d.ref] = { u: d.updated_at, t: now };

// 4. What to do. A redacted message has no title: the task says what it is and links back.
const link = (d.external_ids || []).find((e) => e.system === SYSTEM);
if (link && !ID.test(String(link.external_id))) return out(200, { why: 'bad id' });
const open = d.status === 'open';
const clean = (s) => String(s).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/-{3,}/g, "-").replace(/To answer from here/gi, "To answer here").replace(/^(?:\s*Reply:)+/i, "").trim();
@@HEADING@@
const title = d.redacted ? 'A Ziffr task for you (' + d.ref + ')' : clean(headingOf(d));
// What the task says: every value stripped of line breaks, every line but the first behind words of its own, so no name or
// comment can end Ziffr's text or write a Reply line. A redacted message has only the link.
const due = d.due_label || d.due;
const facts = d.redacted ? [] : [
  d.metric ? clean(d.metric.name) + (d.period_label ? ', ' + clean(d.period_label) : '') : null,
  d.figures ? clean(d.figures) + (d.value_updated_label ? ', updated ' + clean(d.value_updated_label) : '') : null,
  d.history && d.history.length ? 'Last values: ' + d.history.map((h) => clean(h.label) + ' ' + clean(h.value)).join(' · ') : null,
  d.comment ? 'Latest comment (' + clean(d.comment.author) + '): "' + clean(d.comment.text) + '"' : null,
  d.asker ? 'Asked by ' + clean(d.asker.name) + (due ? ', due ' + clean(due) : '') + (d.workspace_name ? ', in ' + clean(d.workspace_name) : '') : null,
];
// The Task's text comes first, line by line, each line cleaned as every value is; then a blank line.
const body = d.redacted ? [] : bodyOf(d).map(clean);
const rest = [...facts.filter((f) => f !== title), 'Open in Ziffr: ' + clean(d.link), clean(d.ref) + '. To answer from here, write "Reply: your text" below this line.'].filter(Boolean);
const notes = [...(body.length ? [...body, ''] : []), ...rest].join("\n");
// As tasks were written before, so that one made then is still recognised as this workflow's own.
const oldNotes = ["Ziffr ref: " + clean(d.ref), clean(d.link), !d.redacted && d.metric ? "Metric: " + clean(d.metric.name) : null, !d.redacted && d.asker ? "Asked by: " + clean(d.asker.name) : null, "--- end of Ziffr text ---"].filter(Boolean).join("\n");
const base = { ref: d.ref };
if (event.type === 'action.done') return link ? out(200, { ...base, action: '@@CLOSE@@', taskId: link.external_id, patchBody: closeBody() }) : out(200, { why: 'not linked' });
if (event.type === 'action.created' || event.type === 'action.updated') {
  if (link) return out(200, { ...base, action: 'patch', taskId: link.external_id, patchBody: patchBody(title, d.due, open) });
  return open ? out(200, { ...base, action: 'create', notes, oldNotes, createBody: createBody(title, notes, d.due, open), ...extra(notes) }) : out(200, { why: 'closed and not linked' });
}
return out(200, { why: 'nothing to do' });
