// Only a change to a deal starts a run, and only one run waits at a time.
//  - The events say which object changed, not what changed; other objects (people, companies) are ignored here.
//  - updateDelaySeconds (Settings, 60 if left as shipped) is how long to wait after the first change before the same
//    full read as the weekly run: bursts of changes become one run. Nothing is ever added up from the events.
//  - The lock is in the workflow's static data (kept only while the workflow is active). It is released at the end of a
//    run, and expires after 10 minutes so a run that died cannot block the next ones for ever.
const s = $('Settings').first().json;
const got = $('Read Deals object').first().json;
const dealsId = got && got.data && got.data.id && got.data.id.object_id;
if (typeof dealsId !== 'string' || !dealsId) throw new Error('Attio did not say which object is the Deals object, so the change was not used. The weekly run is not affected.');
if (!$('Verify Attio event').first().json.events.some((e) => e.object_id === dealsId)) return [];

const text = String(s.updateDelaySeconds ?? '').trim();
let delay = 60;
if (text !== '' && !text.startsWith('REPLACE-WITH-')) {
  delay = /^\d{1,6}$/.test(text) ? Number(text) : NaN;
  if (!(delay >= 10 && delay <= 300)) throw new Error('Settings: updateDelaySeconds is the seconds to wait after a change in Attio, a whole number from 10 to 300. Leave it as it is for 60.');
}

const state = $getWorkflowStaticData('global');
const now = Date.now();
const EXPIRES = 10 * 60 * 1000;
if (state.attioRun && Number.isFinite(state.attioRun.at) && now - state.attioRun.at < EXPIRES) return [];
state.attioRun = { at: now };
return [{ json: { waitSeconds: delay } }];
