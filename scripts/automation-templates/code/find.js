// A first event: is there a task with this ref in its notes already (a retry, a lost link)? Then link that one.
const SYSTEM = '@@SYSTEM@@';
@@HELPERS@@
const v = $('Verify and filter').first().json;
// The two last lines (the link and the ref) stay the same while the numbers above them change; a task made before the
// numbers were written has the old text, which must be the same whole.
const text = (s) => String(s).replace(/\r\n/g, '\n').trim();
const foot = (s) => text(s).split('\n').slice(-2).join('\n');
const isOwn = (notes, v) => text(notes) === text(v.oldNotes) || (foot(v.notes).startsWith('Open in Ziffr: ') && foot(notes) === foot(v.notes));
// Only a task that holds exactly what this workflow would have written is taken as its own; a task someone else made with the ref in it is not.
const found = TASKS($input.first().json).find((t) => @@MATCH@@);
return [{ json: { ...v, exists: !!found, taskId: found ? found.id : undefined, taskUrl: found ? found.url : undefined } }];
