// Automation Templates (docs/automations): the one script that writes every n8n workflow file. The workflows share
// their checks (signature, repeats, echoes, ids, exact adoption, replies only below the closing marker), so they are
// generated from the code in ./code, the per-system code in ./helpers and the settings below, never edited by hand.
//   node scripts/automation-templates/generate.mjs          writes docs/automations/*.json
//   node scripts/automation-templates/generate.mjs --check  fails when a file differs (CI runs this as a test)
import { addChangePath } from "./change.mjs";
import { addStartTrigger, HMAC, START_KEY_PLACEHOLDER } from "./start.mjs";
import { folderFlows } from "./folder.mjs";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { runFeedAgain } from "./run-feed-again.mjs";
import { fileURLToPath } from "node:url";
import { makeFeedBlueprint } from "../../packages/core/src/make-blueprint.ts";

const here = new URL("./", import.meta.url);
const read = (p) => readFileSync(new URL(p, here), "utf8");
const code = (name) => read(`code/${name}.js`);
const helpers = (name) => read(`helpers/${name}.js`).trim();
const BASE = JSON.parse(read("base-nodes.json"));
for (const node of [BASE.signFrom, BASE.signTo]) node.parameters.jsCode = node.parameters.jsCode.replace("@@HMAC@@", () => HMAC);
const clone = (x) => JSON.parse(JSON.stringify(x));
const fill = (tpl, vars) => Object.entries(vars).reduce((s, [k, v]) => s.split(`@@${k}@@`).join(v), tpl);

// Node ids are derived from the workflow and node name, so regenerating changes nothing.
const NS = Buffer.from("6f1d4c529a3e4b7d8c112a5e7f90b1c3", "hex");
function nid(wf, name) {
  const h = createHash("sha1").update(NS).update(`${wf}/${name}`, "utf8").digest().subarray(0, 16);
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

class WF {
  constructor(key, name) { Object.assign(this, { key, name, nodes: [], conn: {} }); }
  add(name, type, parameters, x, y, version = 1, extra = {}) {
    const n = { parameters, id: nid(this.key, name), name, type, typeVersion: version, position: [x, y], ...extra };
    this.nodes.push(n);
    return n;
  }
  link(a, b, out = 0) {
    const outs = (this.conn[a] ??= { main: [] }).main;
    while (outs.length <= out) outs.push([]);
    outs[out].push({ node: b, type: "main", index: 0 });
  }
  copy(node, x, y) {
    const n = clone(node);
    n.id = nid(this.key, n.name);
    n.position = [x, y];
    this.nodes.push(n);
    return n;
  }
  code(name, js, x, y) { return this.add(name, "n8n-nodes-base.code", { jsCode: js }, x, y, 2); }
  http(name, method, url, cred, x, y, { body, headers, query } = {}) {
    const p = { method, url };
    let creds;
    if (cred[0] === "none") { p.authentication = "none"; } // a public service that wants no login
    else if (cred[0] === "predefined") { p.authentication = "predefinedCredentialType"; p.nodeCredentialType = cred[1]; }
    else { p.authentication = "genericCredentialType"; p.genericAuthType = cred[1]; }
    creds = cred[0] === "none" ? undefined : { [cred[1]]: { name: cred[2] } };
    if (query) { p.sendQuery = true; p.queryParameters = { parameters: query.map(([name, value]) => ({ name, value })) }; }
    if (headers) { p.sendHeaders = true; p.headerParameters = { parameters: headers.map(([name, value]) => ({ name, value })) }; }
    if (body) Object.assign(p, { sendBody: true, contentType: "json", specifyBody: "json", jsonBody: body });
    p.options = {};
    return this.add(name, "n8n-nodes-base.httpRequest", p, x, y, 4.2, creds ? { credentials: creds } : {});
  }
  settings(fields, x, y) {
    const assignments = fields.map(([name, value]) => ({ id: nid(this.key, "set" + name), name, value, type: "string" }));
    return this.add("Settings", "n8n-nodes-base.set", { assignments: { assignments }, includeOtherFields: true, options: { includeBinary: true } }, x, y, 3.4);
  }
  note(text, height = 300) { return this.add("Read me", "n8n-nodes-base.stickyNote", { content: text, width: 460, height }, -60, -60); }
  /** A person tests a flow with "Execute workflow", and `n8n execute` needs a manual start: every flow that starts on a schedule also starts by hand,
   * through a Manual Trigger beside the schedule that goes to the same next nodes. Built on copies, so the flow itself is not changed. */
  withManualStart() {
    const schedule = this.nodes.find((n) => n.type === "n8n-nodes-base.scheduleTrigger" && !n.disabled && !/alive/i.test(n.name) && this.conn[n.name]);
    if (!schedule || this.nodes.some((n) => n.type === "n8n-nodes-base.manualTrigger")) return { nodes: this.nodes, conn: this.conn };
    const name = "When clicking \u2018Execute workflow\u2019";
    const manual = { parameters: {}, id: nid(this.key, name), name, type: "n8n-nodes-base.manualTrigger", typeVersion: 1, position: [schedule.position[0], schedule.position[1] + 140] };
    return { nodes: [...this.nodes, manual], conn: { ...this.conn, [name]: clone(this.conn[schedule.name]) } };
  }
  // A node that sends the Feed Key or a Spreadsheet Source's key follows no redirect, so it is never carried on elsewhere.
  file() { const { nodes, conn } = this.withManualStart(); for (const n of nodes) if (["Ziffr Feed Key", "Ziffr Spreadsheet Key"].includes(n.credentials?.httpHeaderAuth?.name)) n.parameters.options = { ...n.parameters.options, redirect: { redirect: { followRedirects: false } } }; return { name: this.name, nodes, connections: conn, settings: { executionOrder: "v1", ...(this.timezone ? { timezone: this.timezone } : {}) }, pinData: {}, active: false, tags: [] }; }
}

/** The task-list workflows also name whose list this is: they take only that person's Tasks (a Webhook is sent every Action of the Workspace). */
const ASSIGNEE_FIELD = ["assigneeEmail", "REPLACE-WITH-THE-EMAIL-OF-THE-LIST-OWNER"];
const BASE_FIELDS = [["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ["webhookId", "REPLACE-WITH-THE-WEBHOOK-ID"], ["secret", "REPLACE-WITH-THE-WEBHOOK-SECRET"]];
/** Flows that start by Ziffr's message take it with this key too, so another system can send the same message. */
const START_FIELD = ["startKey", START_KEY_PLACEHOLDER];
const BY_KEY = "Another system can send the same message as Ziffr with the header Authorization: Bearer <startKey> (Settings node; a long random value, 24 characters or more).";

function verifyCode(s, { extra = "() => ({})", close = "patch", helperFile }) {
  return fill(code("verify"), { HMAC, LABEL: s.label, SYSTEM: s.system, HELPERS: helpers(helperFile), EXTRA: extra, HEADING: code("heading").trimEnd(), CLOSE: close });
}
const findCode = (s, helperFile, match) => fill(code("find"), { SYSTEM: s.system, HELPERS: helpers(helperFile), MATCH: match ?? "isOwn(t.notes, v)" });
const prepareCode = (s, helperFile) => fill(code("prepare"), { SYSTEM: s.system, HELPERS: helpers(helperFile) });
function changesCode(s, helperFile, { gettasks = "TASKS($input.first().json)", refcheck = "", whole = "tasks.length < LIMIT" } = {}) {
  return fill(code("changes"), { LABEL: s.label, SYSTEM: s.system, HELPERS: helpers(helperFile), GETTASKS: gettasks, WHOLE: whole }).replace("@@REFCHECK@@\n", refcheck);
}

function sharedTo(w, s, fields, steps, noteText, { gettasks, refcheck, whole, helperFile }) {
  w.note(`${s.label} to Ziffr\n\n${noteText}`, s.noteHeight ?? 300);
  w.add("Every 5 minutes", "n8n-nodes-base.scheduleTrigger", { rule: { interval: [{ field: "minutes", minutesInterval: 5 }] } }, 0, 300, 1.2);
  w.settings([...BASE_FIELDS, ...fields], 220, 300);
  w.link("Every 5 minutes", "Settings");
  let last = "Settings"; let x = 440;
  for (const step of steps) { const n = step(x, 300); x += 220; w.link(last, n.name); last = n.name; }
  w.code("Changes to tell Ziffr", changesCode(s, helperFile, { gettasks, refcheck, whole }), x, 300);
  w.link(last, "Changes to tell Ziffr");
  w.copy(BASE.signTo, x + 220, 300);
  // A network error must not throw away the answers of the calls that went through.
  w.copy(BASE.callTo, x + 440, 300).onError = "continueRegularOutput";
  w.copy(BASE.remember, x + 660, 300);
  for (const [a, b] of [["Changes to tell Ziffr", "Sign request"], ["Sign request", "Call Ziffr"], ["Call Ziffr", "Remember what Ziffr took"]]) w.link(a, b);
}

const FROM_EVENTS = "(events: action.created, action.updated, action.done)";
const sticky = (s, listIds, nodes) => `Ziffr to ${s.label}\n\n1. Fill in the Settings node: your Ziffr address, the Webhook's id and secret, the email address you have in Ziffr (assigneeEmail) and ${listIds}.\n2. ${s.credNote(nodes)}\n3. Replace the Webhook path with a long random string, activate the workflow and put its production URL into the Webhook in Ziffr ${FROM_EVENTS}.\n\n${BY_KEY} Details: docs/automations/${s.file}.md`;

/** A task list with a create, an update and a list call (To Do, Google Tasks, Asana): the same graph. */
function listFrom(s) {
  const w = new WF(`${s.key}-from`, `Ziffr to ${s.label}`);
  w.note(sticky(s, s.listIds, "the three HTTP Request nodes"), s.noteHeight ?? 300);
  w.copy(BASE.hook, 0, 300); w.settings([...BASE_FIELDS, START_FIELD, ASSIGNEE_FIELD, ...s.fields], 220, 300);
  w.code("Verify and filter", verifyCode(s, { helperFile: s.helper }), 440, 300);
  w.copy(BASE.answer, 660, 300); w.copy(BASE.switch, 880, 300);
  w.http("List tasks", "GET", s.listUrl, s.cred, 1100, 200, { query: s.listQuery });
  w.code("Find by ref", findCode(s, s.helper), 1320, 200);
  w.copy(BASE.if, 1540, 200);
  w.http("Create task", "POST", s.listUrl, s.cred, 1760, 300, { body: "={{ JSON.stringify($('Verify and filter').first().json.createBody) }}" });
  w.code("Prepare link", prepareCode(s, s.helper), 1980, 200);
  w.http("Update task", s.updateMethod, s.updateUrl, s.cred, 1100, 420, { body: "={{ JSON.stringify($json.patchBody) }}" });
  w.copy(BASE.signFrom, 2200, 200); w.copy(BASE.callFrom, 2420, 200);
  for (const [a, b, o] of [["Ziffr event", "Settings", 0], ["Settings", "Verify and filter", 0], ["Verify and filter", "Answer Ziffr", 0], ["Answer Ziffr", "What to do", 0], ["What to do", "List tasks", 0], ["What to do", "Update task", 1], ["List tasks", "Find by ref", 0], ["Find by ref", "Already there?", 0], ["Already there?", "Prepare link", 0], ["Already there?", "Create task", 1], ["Create task", "Prepare link", 0], ["Prepare link", "Sign request", 0], ["Sign request", "Call Ziffr", 0]]) w.link(a, b, o);
  return w;
}
function listTo(s) {
  const w = new WF(`${s.key}-to`, `${s.label} to Ziffr`);
  sharedTo(w, s, s.fields, [(x, y) => w.http("List tasks", "GET", s.listUrl, s.cred, x, y, { query: s.listQueryTo ?? s.listQuery })], s.toNote, { helperFile: s.helper });
  return w;
}

const ASANA_API = "https://app.asana.com/api/1.0";
const SYSTEMS_LIST = [
  {
    key: "microsoft-todo", system: "microsoft-todo", label: "Microsoft To Do", file: "microsoft-todo", helper: "microsoft-todo",
    cred: ["predefined", "microsoftToDoOAuth2Api", "Microsoft To Do account"], fields: [["listId", "REPLACE-WITH-THE-LIST-ID"]],
    listIds: "the id of the To Do list (from Microsoft Graph: `GET /me/todo/lists`)",
    credNote: (n) => `Add the Microsoft To Do credential to ${n}.`,
    listUrl: "=https://graph.microsoft.com/v1.0/me/todo/lists/{{ $('Settings').first().json.listId }}/tasks", listQuery: [["$top", "100"]],
    updateMethod: "PATCH", updateUrl: "=https://graph.microsoft.com/v1.0/me/todo/lists/{{ $('Settings').first().json.listId }}/tasks/{{ encodeURIComponent($json.taskId) }}",
    toNote: "1. Fill in the Settings node: your Ziffr address, the Webhook's id and secret, and the id of the To Do list (from Microsoft Graph: `GET /me/todo/lists`).\n2. Add the Microsoft To Do credential to the List tasks node.\n3. Activate the workflow. Every 5 minutes it tells Ziffr which tasks were ticked or un-ticked, and passes on a line starting \"Reply:\" in a task's notes.\n\nDetails: docs/automations/microsoft-todo.md",
  },
  {
    key: "google-tasks", system: "google-tasks", label: "Google Tasks", file: "google-tasks", helper: "google-tasks",
    cred: ["predefined", "googleTasksOAuth2Api", "Google Tasks account"], fields: [["listId", "REPLACE-WITH-THE-LIST-ID"]],
    listIds: "the id of the task list (`@default` is your main list)",
    credNote: (n) => `Add the Google Tasks credential to ${n}.`,
    listUrl: "=https://tasks.googleapis.com/tasks/v1/lists/{{ $('Settings').first().json.listId }}/tasks", listQuery: [["maxResults", "100"], ["showCompleted", "true"], ["showHidden", "true"]],
    listQueryTo: [["maxResults", "100"], ["showCompleted", "true"], ["showHidden", "true"], ["updatedMin", "={{ new Date(Date.now() - 7 * 864e5).toISOString() }}"]],
    updateMethod: "PATCH", updateUrl: "=https://tasks.googleapis.com/tasks/v1/lists/{{ $('Settings').first().json.listId }}/tasks/{{ encodeURIComponent($json.taskId) }}",
    toNote: "1. Fill in the Settings node: your Ziffr address, the Webhook's id and secret, and the id of the task list (`@default` is your main list).\n2. Add the Google Tasks credential to the List tasks node.\n3. Activate the workflow. Every 5 minutes it tells Ziffr which tasks were ticked or un-ticked, and passes on a line starting \"Reply:\" in a task's notes.\n\nDetails: docs/automations/google-tasks.md",
  },
  {
    key: "asana", system: "asana", label: "Asana", file: "asana", helper: "asana",
    cred: ["predefined", "asanaOAuth2Api", "Asana account"], fields: [["projectId", "REPLACE-WITH-THE-PROJECT-ID"]],
    listIds: "the id of the Asana project (the number in the project's address)",
    credNote: (n) => `Add the Asana credential to ${n}.`,
    listUrl: `=${ASANA_API}/projects/{{ $('Settings').first().json.projectId }}/tasks`, listQuery: [["opt_fields", "name,notes,completed,permalink_url"], ["limit", "100"]],
    createUrl: `${ASANA_API}/tasks`,
    updateMethod: "PUT", updateUrl: `=${ASANA_API}/tasks/{{ encodeURIComponent($json.taskId) }}`,
    toNote: "1. Fill in the Settings node: your Ziffr address, the Webhook's id and secret, and the id of the Asana project.\n2. Add the Asana credential to the List tasks node.\n3. Activate the workflow. Every 5 minutes it tells Ziffr which tasks were completed or reopened, and passes on a line starting \"Reply:\" in a task's description.\n\nDetails: docs/automations/asana.md",
  },
];

function asanaFrom(s) {
  const w = listFrom(s);
  w.nodes.find((n) => n.name === "Create task").parameters.url = s.createUrl;
  return w;
}

// ---- Todoist: closes with a call of its own, and lists open and completed tasks apart ----
const TODO_API = "https://api.todoist.com/api/v1";
const TODOIST = { key: "todoist", system: "todoist", label: "Todoist", file: "todoist", helper: "todoist", cred: ["predefined", "todoistApi", "Todoist account"], fields: [["projectId", "REPLACE-WITH-THE-PROJECT-ID"]] };
function todoistFrom() {
  const s = TODOIST;
  const w = new WF("todoist-from", "Ziffr to Todoist");
  w.note("Ziffr to Todoist\n\n1. Fill in the Settings node: your Ziffr address, the Webhook's id and secret, the email address you have in Ziffr (assigneeEmail) and the id of the Todoist project.\n2. Add the Todoist credential to the HTTP Request nodes.\n3. Replace the Webhook path with a long random string, activate the workflow and put its production URL into the Webhook in Ziffr " + FROM_EVENTS + ".\n\n" + BY_KEY + " Details: docs/automations/todoist.md");
  w.copy(BASE.hook, 0, 300); w.settings([...BASE_FIELDS, START_FIELD, ASSIGNEE_FIELD, ...s.fields], 220, 300);
  w.code("Verify and filter", verifyCode(s, { helperFile: "todoist", close: "close" }), 440, 300);
  w.copy(BASE.answer, 660, 300);
  const sw = clone(BASE.switch);
  const third = clone(sw.parameters.rules.values[1]);
  third.conditions.conditions[0].id = nid("todoist-from", "swclose"); third.conditions.conditions[0].rightValue = "close"; third.outputKey = "close";
  sw.parameters.rules.values.push(third);
  w.copy(sw, 880, 300);
  const proj = ["project_id", "={{ $('Settings').first().json.projectId }}"];
  w.http("List tasks", "GET", `${TODO_API}/tasks`, s.cred, 1100, 200, { query: [proj, ["limit", "100"]] });
  w.code("Find by ref", findCode(s, "todoist"), 1320, 200);
  w.copy(BASE.if, 1540, 200);
  w.http("Create task", "POST", `${TODO_API}/tasks`, s.cred, 1760, 300, { body: "={{ JSON.stringify($('Verify and filter').first().json.createBody) }}" });
  w.code("Prepare link", prepareCode(s, "todoist"), 1980, 200);
  w.http("Update task", "POST", `=${TODO_API}/tasks/{{ encodeURIComponent($json.taskId) }}`, s.cred, 1100, 420, { body: "={{ JSON.stringify($json.patchBody) }}" });
  w.http("Close task", "POST", `=${TODO_API}/tasks/{{ encodeURIComponent($json.taskId) }}/close`, s.cred, 1100, 560);
  w.copy(BASE.signFrom, 2200, 200); w.copy(BASE.callFrom, 2420, 200);
  for (const [a, b, o] of [["Ziffr event", "Settings", 0], ["Settings", "Verify and filter", 0], ["Verify and filter", "Answer Ziffr", 0], ["Answer Ziffr", "What to do", 0], ["What to do", "List tasks", 0], ["What to do", "Update task", 1], ["What to do", "Close task", 2], ["List tasks", "Find by ref", 0], ["Find by ref", "Already there?", 0], ["Already there?", "Prepare link", 0], ["Already there?", "Create task", 1], ["Create task", "Prepare link", 0], ["Prepare link", "Sign request", 0], ["Sign request", "Call Ziffr", 0]]) w.link(a, b, o);
  return w;
}
function todoistTo() {
  const s = TODOIST;
  const w = new WF("todoist-to", "Todoist to Ziffr");
  const proj = ["project_id", "={{ $('Settings').first().json.projectId }}"];
  const active = (x, y) => w.http("List active tasks", "GET", `${TODO_API}/tasks`, s.cred, x, y, { query: [proj, ["limit", "100"]] });
  const completed = (x, y) => w.http("List completed tasks", "GET", `${TODO_API}/tasks/completed/by_completion_date`, s.cred, x, y, { query: [proj, ["since", "={{ new Date(Date.now() - 7 * 86400000).toISOString() }}"], ["until", "={{ new Date().toISOString() }}"], ["limit", "100"]] });
  sharedTo(w, s, s.fields, [active, completed], "1. Fill in the Settings node: your Ziffr address, the Webhook's id and secret, and the id of the Todoist project.\n2. Add the Todoist credential to the two List nodes.\n3. Activate the workflow. Every 5 minutes it tells Ziffr which tasks were completed in the last 7 days or reopened, and passes on a line starting \"Reply:\" in a task's description.\n\nDetails: docs/automations/todoist.md", { helperFile: "todoist", gettasks: "TASKS($('List active tasks').first().json, $input.first().json)" });
  return w;
}

// ---- Planner: the text lives in a separate details object; the ref leads the title and the notes ----
const PLAN_API = "https://graph.microsoft.com/v1.0/planner";
const PLANNER = { key: "planner", system: "planner", label: "Planner", file: "planner", helper: "planner", cred: ["generic", "oAuth2Api", "Microsoft Graph (Planner)"], fields: [["planId", "REPLACE-WITH-THE-PLAN-ID"]] };
function plannerFrom() {
  const s = PLANNER;
  const w = new WF("planner-from", "Ziffr to Planner");
  w.note("Ziffr to Planner\n\n1. Fill in the Settings node: your Ziffr address, the Webhook's id and secret, the email address you have in Ziffr (assigneeEmail) and the id of the plan and of the bucket new tasks go into (Microsoft Graph: GET /me/planner/plans, GET /planner/plans/{id}/buckets).\n2. Add a credential \"OAuth2 API\" for Microsoft Graph (scope Tasks.ReadWrite) to the HTTP Request nodes.\n3. Replace the Webhook path with a long random string, activate the workflow and put its production URL into the Webhook in Ziffr " + FROM_EVENTS + ".\n\n" + BY_KEY + " Details: docs/automations/planner.md", 340);
  w.copy(BASE.hook, 0, 300); w.settings([...BASE_FIELDS, START_FIELD, ASSIGNEE_FIELD, ["planId", "REPLACE-WITH-THE-PLAN-ID"], ["bucketId", "REPLACE-WITH-THE-BUCKET-ID"]], 220, 300);
  w.code("Verify and filter", verifyCode(s, { helperFile: "planner", extra: "(notes) => ({ detailsBody: { description: notes } })" }), 440, 300);
  w.copy(BASE.answer, 660, 300); w.copy(BASE.switch, 880, 300);
  w.http("List tasks", "GET", `=${PLAN_API}/plans/{{ $('Settings').first().json.planId }}/tasks`, s.cred, 1100, 200);
  w.code("Find by ref", findCode(s, "planner", "t.title === v.createBody.title"), 1320, 200);
  w.copy(BASE.if, 1540, 200);
  w.http("Create task", "POST", `${PLAN_API}/tasks`, s.cred, 1760, 300, { body: "={{ JSON.stringify($('Verify and filter').first().json.createBody) }}" });
  w.http("Read details", "GET", `=${PLAN_API}/tasks/{{ encodeURIComponent($json.id) }}/details`, s.cred, 1980, 300);
  w.http("Write notes", "PATCH", `=${PLAN_API}/tasks/{{ encodeURIComponent($json.id) }}/details`, s.cred, 2200, 300, { body: "={{ JSON.stringify($('Verify and filter').first().json.detailsBody) }}", headers: [["If-Match", "={{ $json['@odata.etag'] }}"], ["Prefer", "return=representation"]] });
  w.code("Prepare link", prepareCode(s, "planner"), 2420, 200);
  w.http("Read task", "GET", `=${PLAN_API}/tasks/{{ encodeURIComponent($json.taskId) }}`, s.cred, 1100, 420);
  w.http("Update task", "PATCH", `=${PLAN_API}/tasks/{{ encodeURIComponent($json.id) }}`, s.cred, 1320, 420, { body: "={{ JSON.stringify($('Verify and filter').first().json.patchBody) }}", headers: [["If-Match", "={{ $json['@odata.etag'] }}"]] });
  w.copy(BASE.signFrom, 2640, 200); w.copy(BASE.callFrom, 2860, 200);
  for (const [a, b, o] of [["Ziffr event", "Settings", 0], ["Settings", "Verify and filter", 0], ["Verify and filter", "Answer Ziffr", 0], ["Answer Ziffr", "What to do", 0], ["What to do", "List tasks", 0], ["What to do", "Read task", 1], ["Read task", "Update task", 0], ["List tasks", "Find by ref", 0], ["Find by ref", "Already there?", 0], ["Already there?", "Prepare link", 0], ["Already there?", "Create task", 1], ["Create task", "Read details", 0], ["Read details", "Write notes", 0], ["Write notes", "Prepare link", 0], ["Prepare link", "Sign request", 0], ["Sign request", "Call Ziffr", 0]]) w.link(a, b, o);
  return w;
}
function plannerTo() {
  const s = PLANNER;
  const w = new WF("planner-to", "Planner to Ziffr");
  const list = (x, y) => w.http("List tasks", "GET", `=${PLAN_API}/plans/{{ $('Settings').first().json.planId }}/tasks`, s.cred, x, y);
  const refs = (x, y) => w.code("Tasks with a Ziffr ref", code("planner-refs"), x, y);
  const details = (x, y) => w.http("Read notes", "GET", `=${PLAN_API}/tasks/{{ encodeURIComponent($json.id) }}/details`, s.cred, x, y);
  sharedTo(w, s, [["planId", "REPLACE-WITH-THE-PLAN-ID"]], [list, refs, details], "1. Fill in the Settings node: your Ziffr address, the Webhook's id and secret, and the id of the plan.\n2. Add the Microsoft Graph \"OAuth2 API\" credential to the List tasks and Read notes nodes.\n3. Activate the workflow. Every 5 minutes it tells Ziffr which tasks were completed or reopened, and passes on a line starting \"Reply:\" in a task's notes (its description).\n\nDetails: docs/automations/planner.md", {
    helperFile: "planner",
    gettasks: "roots.map((x, i) => ({ id: x.json.id, done: x.json.done, notes: (details[i] && details[i].json && details[i].json.description) || '', titleRef: x.json.ref }))",
    refcheck: "  if (m[1] !== t.titleRef) continue;\n", whole: "(roots.length ? roots[0].json.whole : true)",
  });
  const n = w.nodes.find((x) => x.name === "Changes to tell Ziffr");
  n.parameters.jsCode = n.parameters.jsCode.replace("const tasks = roots.map", "const roots = $('Tasks with a Ziffr ref').all();\nconst details = $input.all();\nconst tasks = roots.map");
  return w;
}

// ---- Feed templates (spec 0043): another system's figures into Ziffr through a Feed ----
// Every one reads a few figures on a schedule, shapes them into { metric, period?, value } items (feed-shape.js), sends them
// to the Feed endpoint with the Feed Key in an n8n credential, and fails the run when Ziffr refuses an item (feed-answers.js).
const FEED_CRED = ["generic", "httpHeaderAuth", "Ziffr Feed Key"];
const FEED_BASE = "={{ $('Settings').first().json.ziffrUrl }}/api/v1/feed";
const FEED_URL = `${FEED_BASE}/observations`;
const SHEETS = {
  key: "google-sheets", id: "google-sheets", usesFeedSchedule: true, system: "sheets", label: "Google Sheets", file: "google-sheets-feed.json", guide: "google-sheets-feed.md",
  reads: "The rows of one sheet: a column metric (the Metric's slug), a column value, and optionally a column period (the period's first day).",
  needs: "A Google account that can read the sheet.",
  rows: true,
};
const DAILY = { name: "Every day at 9", rule: { interval: [{ triggerAtHour: 9 }] }, when: "every day at 9" };
// Figures that are a month's total are sent once a month, for the month that has just ended: one value a period, never two.
const MONTHLY = { name: "On the 1st at 9", rule: { interval: [{ field: "months", triggerAtDayOfMonth: 1, triggerAtHour: 9 }] }, when: "on the 1st of every month at 9, for the month that has just ended" };
/** The node every Feed template shares (feed-finish.js): checks the rows, leaves out what is filled, makes the key. */
const REFUSAL = code("feed-refusal").trimEnd();
const finishFor = (system, sendPast = false) => {
  const text = fill(code("feed-finish"), { REFUSAL, SYSTEM: system, NOTES: String(!sendPast) });
  if (!sendPast) return text;
  // A State Feed rebuilds the figure of a quarter that has ended on every run (a deal changed later corrects it): an identical figure
  // changes nothing in Ziffr, a changed one replaces it, a locked period answers "locked" (a proposed correction). So no past period is held back here.
  const held = "  return !(m && i.period && i.period !== m.current && Array.isArray(m.filled) && m.filled.includes(i.period));\n";
  if (!text.includes(held)) throw new Error("feed-finish.js changed: the filter of filled past periods was not found");
  return text.replace(held, "  return true; // State Feed: earlier periods are sent again, Ziffr ignores identical values and replaces changed ones\n");
};
/** What the source nodes of the figure-making kind share: the Settings' slugs and the month that has just ended. */
/** "What is filled" never fails on a status (#3574): a refused key stays an item that holds Ziffr's error, and the next Code node says it in plain words (code/feed-refusal.js). */
function askFeed(node) {
  node.parameters.options = { ...(node.parameters.options ?? {}), response: { response: { neverError: true, responseFormat: "json" } } };
  node.onError = "continueRegularOutput";
  return node;
}
/** The body of "Send to Ziffr": the items, and what started the run so the Feed can show it. `webhook` names the node a change in the source starts. */
const feedBody = (webhook) => `={{ JSON.stringify({ items: $json.items, trigger: ${webhook ? `$('${webhook}').isExecuted ? 'change' : 'schedule'` : "'schedule'"} }) }}`;
/** Makes "Send to Ziffr" say when the change path started the run (a template that has one). */
function sayTrigger(w, webhook) {
  const params = w.nodes.find((n) => n.name === "Send to Ziffr").parameters;
  const at = Object.keys(params).find((k) => params[k] === feedBody());
  if (!at) throw new Error("Send to Ziffr no longer holds the body feedBody() makes");
  params[at] = feedBody(webhook);
}
const withSettings = (name) => fill(code(name), { SETTINGS: code("feed-settings").trimEnd() });
/** The "Read me" of a sheet template: what it does and how to change it, for a table or for single cells. */
const cellReadMe = (label, table, nodes, fileId, sys) => `${label} to Ziffr: values

What it does: reads numbers from your file and sends them to Ziffr. Nothing is calculated. Each value is exactly what stands in the cell (a cell showing 12 % is stored as 0.12, and 0.12 is sent). Need a sum, a difference or a percentage? Put a formula in your sheet and point at that cell.

Set up
1. Settings node: your Ziffr address and ${fileId}.
2. Add the ${label} credential on ${nodes}, and, unless the file holds your Feed Key already, a Header Auth credential named "Ziffr Feed Key" (name Authorization, value Bearer <your Feed Key>) on every step that calls Ziffr. For a file downloaded in Ziffr, its note Start here says what is left.
3. Press Execute workflow once to try it, then activate it: it runs ${DAILY.when} (UTC).

Two ways to read. With no line below, it reads a table: ${table}. With such a line in the Settings node, it reads single cells on any tab.

How to change it (all in the Settings node, Add Field, type String)
- Add a number: name cell:monthly-revenue, value Summary!F17 (a tab name with spaces: 'P&L 2026'!C4). It is the figure of the current period.
- Move a cell: change the value of its line.
- Add history: two lines instead of the cell: line. dates:monthly-revenue = Plan!B3:M3 and values:monthly-revenue = Plan!B7:M7 (one row or column each, same length). A date cell, Jan 2026 or 2026-01 each work. Two dates in one period: neither is sent.
- Add a Metric later: create it in Ziffr, add this Feed under Who submits, then add its line. The part after cell: is the Metric's slug, the last part of its address in Ziffr.

An empty cell, text or an error such as #REF! is left out and named in the run (Check the answers, skippedRows). It is never sent as 0. Running twice records nothing twice.

${sys}`;
/** What a sheet template's own notes say, in place of the general ones. */
const cellNotes = (label, table) => ({
  settingsNote: "Settings\n\nYour Ziffr address and your file. To read single cells, add one line per number here: cell:<Metric slug> = Summary!F17. The Read me says how.",
  readNoteTitle: "What it reads",
  readNoteText: `What it reads\n\nTable or cells? picks the way.\nNo cell lines: ${table}.\nWith cell lines: List the cells and Read the cells, below.\nSame ${label} sign-in for both.`,
  readMeHeight: 900,
});
/** `reads` adds the read nodes (in order) and returns their names; `figures` is the code of the one node about the source,
 * which hands plain rows { metric, value, period? } to "Shape values", the shared node that checks and sends them. */
function feedFlow(s, reads) {
  const when = s.schedule ?? DAILY;
  const w = new WF(`${s.key}-feed`, `${s.label} to Ziffr (values)`);
  const readMe = w.note(s.readMe ?? `${s.label} to Ziffr: values\n\n1. Fill in the Settings node: your Ziffr address and ${s.fillIn ?? "where the figures are"}.\n2. Add the credentials: ${s.credLabel ?? s.label} on the read node${s.readNames?.length > 1 ? "s" : ""}, and, unless the file holds your Feed Key already, a Header Auth credential named "Ziffr Feed Key" (name Authorization, value Bearer <your Feed Key>) on every step that calls Ziffr. For a file downloaded in Ziffr, its note Start here says what is left. Make the key in Ziffr under Connectors → Coming in → Feeds, and add the Feed under Who submits on each Metric.\n3. Press Execute workflow once to try it, then activate it: it runs ${when.when} (UTC).\n\n${s.reads}${s.extraNote ? `\n\n${s.extraNote}` : ""}`, s.readMeHeight ?? (s.extraNote ? 420 : 340));
  // The Read me sits above the row of notes below, clear of every node and of those notes.
  readMe.position = [-60, -80 - readMe.parameters.height];
  w.add(when.name, "n8n-nodes-base.scheduleTrigger", { rule: when.rule }, 0, 300, 1.2);
  w.timezone = "UTC"; // "at 9" and "the month that has just ended" are both read in UTC, whatever zone the n8n server is set to
  w.settings(s.settings, 220, 300);
  // 100 is the most GET /feed hands out in one page; asking for more is refused, so no template may (a test says so).
  // A template on the period helper reads every page of the Feed's Metrics (its daily run may serve more than 100); the others read one page.
  if (s.pagedReader) feedReader(w, 440, 300); else askFeed(w.http("What is filled", "GET", FEED_BASE, FEED_CRED, 440, 300, { query: [["limit", "100"]] }));
  const names = reads(w, 660, 300);
  const x = 660 + 220 * names.length;
  w.code("Figures", s.figures, x, 300);
  w.code("Shape values", finishFor(s.system, s.sendPast), x + 220, 300);
  const send = w.http("Send to Ziffr", "POST", FEED_URL, FEED_CRED, x + 440, 300, { headers: [["Idempotency-Key", "={{ $json.key }}"]], body: feedBody() });
  // Keep the whole answer and never fail on a status: "What now" reads it. A refused connection stays an item too, so it is waited out like a 503.
  send.parameters.options = { response: { response: { fullResponse: true, neverError: true, responseFormat: "json" } }, timeout: 60000 };
  send.onError = "continueRegularOutput";
  w.code("What now", code("feed-retry"), x + 660, 300);
  w.add("Route", "n8n-nodes-base.switch", { rules: { values: ["done", "wait", "stop", "lookup"].map((v) => ({ conditions: { options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 2 }, conditions: [{ leftValue: "={{ $json.action }}", rightValue: v, operator: { type: "string", operation: "equals" } }], combinator: "and" }, renameOutput: true, outputKey: v })) }, options: {} }, x + 880, 300, 3.2);
  w.code("Check the answers", code("feed-answers"), x + 1100, 200);
  // The one place a delivery that cannot succeed ends: it fails the run with the reason, for n8n's Error Trigger, or wire it on to Slack or mail.
  w.code("Ziffr did not take the values", code("feed-gave-up"), x + 1100, 440);
  // Only when the tries ran out: ask what Ziffr recorded under this key, so the error says how far it got. If this call fails too, the error keeps its old message.
  const asked = w.http("What Ziffr recorded", "GET", "x", FEED_CRED, x + 1100, 680);
  asked.parameters.url = "={{ $('Settings').first().json.ziffrUrl }}/api/v1/idempotency/{{ encodeURIComponent($json.key) }}";
  asked.parameters.options = { response: { response: { fullResponse: true, neverError: true, responseFormat: "json" } }, timeout: 30000 };
  asked.onError = "continueRegularOutput";
  w.add("Wait to try again", "n8n-nodes-base.wait", { resume: "timeInterval", amount: "={{ $json.waitSeconds }}", unit: "seconds" }, x + 880, 500, 1.1);
  // One yellow note over each part, so a person sees what each node is for. They hold no Feed Key and no address.
  const note = (name, text, nx, width, height = 190, ny = 80) => w.add(`Note ${name}`, "n8n-nodes-base.stickyNote", { content: text, width, height }, nx, ny);
  note("Settings", s.settingsNote ?? "Settings\n\nYour Ziffr address (the address you open Ziffr at, with no / at the end) and the other lines this template asks for, each marked REPLACE-WITH. Add a line here for each further Metric.", 210, 210);
  note("What is filled", "What is filled\n\nAsks Ziffr which periods already hold a value, so that a past period is never sent twice. Leave it as it is.", 430, 210);
  note(s.readNoteTitle ?? "What it reads", s.readNoteText ?? `What it reads\n\n${s.reads}\n\nCredential: ${s.credLabel ?? s.label}.`, 650, 220 * (names.length + 1) - 10);
  note("Shape values", "Shape values\n\nChecks every row and leaves out a filled past period. A row Ziffr would refuse is skipped and reported, not sent. Do not edit it.", x + 210, 210);
  note("Send to Ziffr", "Send to Ziffr and the retry loop\n\nSends with a key made from the rows. When Ziffr is busy or down it waits and sends again with the same key for up to about 24 hours, so nothing is recorded twice. It signs in with your Feed Key (see Read me).", x + 430, 660);
  note("Ziffr did not take the values", "Ziffr did not take the values\n\nThe one place a failed delivery ends: it fails the run with the reason. Wire it on to Slack or mail, or use an n8n Error Trigger.", x + 1090, 300, 120, 300);
  // What a figure means where that was a choice, in n8n's own yellow, under the node that makes the rows.
  if (s.figureNote) note("figures", s.figureNote, x - 20, 460, 300, 460);
  if (s.setupNote) note("set up", s.setupNote.text, s.setupNote.x, s.setupNote.width, s.setupNote.height, s.setupNote.y);
  const chain = [when.name, "Settings", "What is filled", ...names, "Figures", "Shape values", "Send to Ziffr", "What now", "Route"];
  for (let i = 0; i + 1 < chain.length; i++) w.link(chain[i], chain[i + 1]);
  w.link("Route", "Check the answers", 0);
  w.link("Route", "Wait to try again", 1);
  w.link("Route", "Ziffr did not take the values", 2);
  w.link("Route", "What Ziffr recorded", 3);
  w.link("What Ziffr recorded", "Ziffr did not take the values");
  w.link("Wait to try again", "Send to Ziffr");
  s.extend?.(w);
  return w;
}
/** Reading single cells (any tab, formula cells too) instead of a table: a second path, taken when the Settings node has a "cell:<slug>" line.
 * Each cell is read by its own request with the same sign-in as the table read; the values arrive computed and unformatted. */
const CELLS = {
  "google-sheets": {
    id: "spreadsheetId", cred: ["predefined", "googleSheetsOAuth2Api", "Google Sheets account"], isError: "typeof value === 'string' && /^#(REF!|N\\/A|VALUE!|DIV\\/0!|NAME\\?|NUM!|NULL!|ERROR!|SPILL!|CALC!)/.test(value)",
    url: "'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(file) + '/values/' + encodeURIComponent(\"'\" + tab + \"'!\" + ref.range) + '?valueRenderOption=UNFORMATTED_VALUE'",
  },
  excel: {
    id: "workbookId", cred: ["predefined", "microsoftExcelOAuth2Api", "Microsoft Excel account"], isError: "type === 'Error'",
    url: "'https://graph.microsoft.com/v1.0/me/drive/items/' + encodeURIComponent(file) + \"/workbook/worksheets('\" + encodeURIComponent(tab) + \"')/range(address='\" + ref.range + \"')\"",
  },
};
const cellFigures = (id, label, figures) => fill(code(figures), { CELLS: fill(code("cell-figures"), { HELPERS: helpers("cells"), LABEL: label, IS_ERROR: CELLS[id].isError }).trimEnd(), LABEL: label });
function cellPath(w, id, readName) {
  const c = CELLS[id];
  const some = "={{ Object.entries($('Settings').first().json).some(([k, v]) => ['cell:', 'dates:', 'values:'].some((p) => k.startsWith(p)) && String(v).trim() !== '') }}";
  const read = w.nodes.find((n) => n.name === readName);
  const [x, y] = read.position;
  w.add("Table or cells?", "n8n-nodes-base.if", { conditions: { options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 2 }, conditions: [{ id: nid(w.key, "no cells"), leftValue: some, rightValue: "", operator: { type: "boolean", operation: "false", singleValue: true } }], combinator: "and" }, options: {} }, x - 220, y, 2.2);
  w.code("List the cells", fill(code("cell-list"), { HELPERS: helpers("cells"), ID: c.id, URL: c.url }), x - 220, y + 340);
  const cells = w.http("Read the cells", "GET", "={{ $json.url }}", c.cred, x, y + 340);
  cells.parameters.options = { response: { response: { fullResponse: true, neverError: true, responseFormat: "json" } }, timeout: 30000, batching: { batch: { batchSize: 1, batchInterval: 1100 } } };
  cells.onError = "continueRegularOutput";
  w.link("Table or cells?", "List the cells", 1);
  w.link("List the cells", "Read the cells");
  w.add("Note cells", "n8n-nodes-base.stickyNote", { content: "Single cells\n\nList the cells turns each cell: line, or dates: and values: pair, of the Settings node into one request. Read the cells fetches the computed value (not the formula). Figures hands it on unchanged.\n\nNothing to edit here: add or move a number in the Settings node.", width: 460, height: 190 }, x - 220, y + 500);
  w.link("Read the cells", "Figures");
}
const sheetsFeed = () => feedFlow({ ...SHEETS, figures: cellFigures("google-sheets", SHEETS.label, "sheets-figures"), settings: [["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ["spreadsheetId", "REPLACE-WITH-THE-SPREADSHEET-ID"], ["sheetName", "REPLACE-WITH-THE-SHEET-NAME"]], fillIn: "where the figures are", readNames: ["Table or cells?", "Read the sheet"], readMe: cellReadMe("Google Sheets", "rows with the columns metric (the slug), value and, if you like, period (fill in sheetName)", "Read the sheet and Read the cells", "the spreadsheet id (the long part of its link)", SHEETS.reads), ...cellNotes("Google", "the rows of one tab"), extend: (w) => cellPath(w, "google-sheets", "Read the sheet") }, (w, x, y) => {
  w.add("Read the sheet", "n8n-nodes-base.googleSheets", {
    resource: "sheet", operation: "read",
    documentId: { __rl: true, value: "={{ $('Settings').first().json.spreadsheetId }}", mode: "id" },
    sheetName: { __rl: true, value: "={{ $('Settings').first().json.sheetName }}", mode: "name" },
    options: {},
  }, x + 220, y, 4.5, { credentials: { googleSheetsOAuth2Api: { name: "Google Sheets account" } } });
  return ["Table or cells?", "Read the sheet"];
});

const EXCEL = {
  key: "excel", id: "excel", usesFeedSchedule: true, system: "excel", label: "Microsoft Excel", file: "excel-feed.json", guide: "excel-feed.md",
  reads: "The rows of one Excel table in a workbook on OneDrive or SharePoint: a column metric (the Metric's slug), a column value, and optionally a column period (the period's first day, a date cell).",
  needs: "A Microsoft account that can read the workbook, and an app registration for n8n.",
  rows: true,
};
const excelFeed = () => feedFlow({ ...EXCEL, figures: cellFigures("excel", EXCEL.label, "excel-figures"), settings: [["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ["workbookId", "REPLACE-WITH-THE-WORKBOOK-ID"], ["sheetName", "REPLACE-WITH-THE-SHEET-NAME"], ["tableName", "REPLACE-WITH-THE-TABLE-NAME"]], fillIn: "where the figures are (the workbook, its sheet and the table)", readNames: ["Table or cells?", "Read the table"], readMe: cellReadMe("Microsoft Excel", "an Excel table with the columns metric (the slug), value and, if you like, period (fill in sheetName and tableName)", "Read the table and Read the cells", "the workbook id", EXCEL.reads), ...cellNotes("Microsoft", "the rows of one Excel table"), extend: (w) => cellPath(w, "excel", "Read the table") }, (w, x, y) => {
  w.add("Read the table", "n8n-nodes-base.microsoftExcel", {
    resource: "table", operation: "getRows",
    workbook: { __rl: true, value: "={{ $('Settings').first().json.workbookId }}", mode: "id" },
    worksheet: { __rl: true, value: "={{ $('Settings').first().json.sheetName }}", mode: "id" },
    table: { __rl: true, value: "={{ $('Settings').first().json.tableName }}", mode: "id" },
    returnAll: true,
    options: {},
  }, x + 220, y, 2.2, { credentials: { microsoftExcelOAuth2Api: { name: "Microsoft Excel account" } } });
  return ["Table or cells?", "Read the table"];
});

/** How it updates (spec 0110), the part Airtable can push: three nodes that start a run are in the file, and which of them are on is the whole choice.
 * On a schedule = only "Every day" on (as shipped). When something changes = "Airtable pings" and "Keep the webhook alive" on, "Every day" off.
 * Both = all three on (the daily read is the full read that catches anything a ping missed). The mapping nodes are the same ones in every case, and
 * nothing here counts or compares: a ping only starts the same read, and Ziffr decides what an identical set or a repeated key means. */
function airtableChanges(w) {
  const API = "https://api.airtable.com/v0/bases/";
  w.add("Airtable pings", "n8n-nodes-base.webhook", { httpMethod: "POST", path: "REPLACE-WITH-A-LONG-RANDOM-STRING", responseMode: "onReceived", options: { rawBody: true } }, 0, 900, 2, { webhookId: nid(w.key, "pings-webhook"), disabled: true });
  w.add("Keep the webhook alive", "n8n-nodes-base.scheduleTrigger", { rule: { interval: [{ field: "days", daysInterval: 1, triggerAtHour: 3 }] } }, 0, 1100, 1.2, { disabled: true });
  w.add("Webhook settings", "n8n-nodes-base.set", { assignments: { assignments: [["baseId", "REPLACE-WITH-THE-BASE-ID"], ["webhookId", "REPLACE-WITH-THE-AIRTABLE-WEBHOOK-ID"], ["macSecret", "REPLACE-WITH-THE-WEBHOOK-MAC-SECRET"]].map(([name, value]) => ({ id: nid(w.key, "set" + name + "hook"), name, value, type: "string" })) }, includeOtherFields: true, options: { stripBinary: false } }, 220, 1000, 3.4);
  w.code("Check the ping", code("airtable-ping"), 440, 900);
  w.http("Read what changed", "GET", "={{ '" + API + "' + $json.baseId + '/webhooks/' + $json.webhookId + '/payloads?limit=50' + ($json.cursor ? '&cursor=' + $json.cursor : '') }}", ["predefined", "airtableTokenApi", "Airtable account"], 660, 900);
  w.code("Keep the cursor", code("airtable-cursor"), 880, 900);
  w.code("Only on the daily visit", code("airtable-alive"), 440, 1100);
  w.http("Refresh the webhook", "POST", "={{ '" + API + "' + $json.baseId + '/webhooks/' + $json.webhookId + '/refresh' }}", ["predefined", "airtableTokenApi", "Airtable account"], 660, 1100);
  const note = (name, text, x, y, width, height) => w.add(`Note ${name}`, "n8n-nodes-base.stickyNote", { content: text, width, height }, x, y);
  note("How it updates", "How it updates (switch nodes on or off, nothing else changes)\n\nOn a schedule: only the schedule node (named for the time it runs) is on.\nWhen something changes: switch on Airtable pings and Keep the webhook alive, switch off the schedule node.\nBoth: switch all three on; the schedule node is then the full read that catches anything a ping missed.\n\nThe table is mapped the same way in every case. Needs an Airtable plan that has webhooks, a token that also has the scope webhook:manage, and the webhook made as the guide says. Airtable ends a webhook after 7 days without a refresh: Keep the webhook alive refreshes it every day.", 0, 640, 520, 240);
  note("Check the ping", "Check the ping\n\nOnly a ping signed with this webhook's MAC secret goes on; a forged, unsigned or foreign ping stops here and nothing happens. Fill in Webhook settings and give Airtable pings a long random path.", 430, 1180, 440, 130);
  sayTrigger(w, "Airtable pings");
  w.link("Airtable pings", "Webhook settings");
  w.link("Keep the webhook alive", "Webhook settings");
  w.link("Webhook settings", "Check the ping");
  w.link("Webhook settings", "Only on the daily visit");
  w.link("Check the ping", "Read what changed");
  w.link("Read what changed", "Keep the cursor");
  w.link("Keep the cursor", "Settings");
  w.link("Only on the daily visit", "Refresh the webhook");
  return w;
}
const AIRTABLE = {
  key: "airtable", id: "airtable", usesFeedSchedule: true, system: "airtable", label: "Airtable", file: "airtable-feed.json", guide: "airtable-feed.md",
  reads: "The rows of one Airtable table: a field metric (the Metric's slug), a field value (a number), and optionally a field period (a date field holding the period's first day). A table with other field names is read by naming its fields, a Metric map and a Period unit in the Settings node, all optional.",
  needs: "An Airtable personal access token with access to that one base and the scope data.records:read (add webhook:manage only if it should also update when something changes), stored as an n8n credential.",
};
const airtableFeed = () => airtableChanges(feedFlow({ ...AIRTABLE, figures: fill(code("airtable-figures"), { LABEL: AIRTABLE.label }), settings: [["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ["baseId", "REPLACE-WITH-THE-BASE-ID"], ["tableId", "REPLACE-WITH-THE-TABLE-ID"], ["Metric field", ""], ["Value field", ""], ["Period field", ""], ["Period unit", ""], ["Metric map", ""]], fillIn: "which base and table hold the figures (and, if the table already exists, which fields to read: Metric field, Value field, Period field, Period unit and Metric map, all optional)", readNames: ["Read the table"] }, (w, x, y) => {
  // Search with no formula lists every record, paged by n8n through Airtable's API; "Figures" keeps the first 500. Read only.
  w.add("Read the table", "n8n-nodes-base.airtable", {
    authentication: "airtableTokenApi", resource: "record", operation: "search",
    base: { __rl: true, value: "={{ $('Settings').first().json.baseId }}", mode: "id" },
    table: { __rl: true, value: "={{ $('Settings').first().json.tableId }}", mode: "id" },
    returnAll: true, options: {},
    // alwaysOutputData: an empty table still reaches the check, which fails the run in words instead of ending it quietly (tried in n8n).
}, x, y, 2.1, { credentials: { airtableTokenApi: { name: "Airtable account" } }, alwaysOutputData: true });
  return ["Read the table"];
}));
const NOTION = {
  key: "notion", id: "notion", usesFeedSchedule: true, system: "notion", label: "Notion", file: "notion-feed.json", guide: "notion-feed.md",
  reads: "The rows of one Notion database: a property metric (the Metric's slug), a property value (a number), and optionally a property period (a date property holding the period's first day).",
  needs: "A Notion integration (internal) with read access, shared with that one database, stored as an n8n credential.",
};
const notionFeed = () => feedFlow({ ...NOTION, figures: fill(code("notion-figures"), { LABEL: NOTION.label }), settings: [["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ["databaseId", "REPLACE-WITH-THE-DATABASE-ID"]], fillIn: "which database holds the figures", readNames: ["Read the database"] }, (w, x, y) => {
  // Not simplified: the raw page properties keep their type, so a number is told from text. At most 500 pages, as many as Ziffr takes in one run.
  w.add("Read the database", "n8n-nodes-base.notion", {
    resource: "databasePage", operation: "getAll",
    databaseId: { __rl: true, value: "={{ $('Settings').first().json.databaseId }}", mode: "id" },
    returnAll: false, limit: 500, simple: false, filterType: "none", options: {},
  }, x, y, 2.2, { credentials: { notionApi: { name: "Notion account" } } });
  return ["Read the database"];
});

const SHOPIFY = {
  key: "shopify", id: "shopify", system: "shopify", label: "Shopify", file: "shopify-feed.json", guide: "shopify-feed.md",
  reads: "Your shop, read only, for the month that has just ended: orders and total sales from Shopify's own sales report (ShopifyQL), and new customers from Shopify's own customer count. Shopify does the counting; nothing is added up or filtered here.",
  needs: "A Shopify custom app with the read_reports and read_customers scopes, its Admin API access token kept in an n8n credential, on a plan whose Admin API answers ShopifyQL.",
};
// The month that has just ended (UTC), as n8n expressions (made here, never from data): its first and last day for ShopifyQL, and
// its first instant and the first instant after it for the customer count.
const SHOPIFY_ISO = (back) => `new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - ${back}, 1)).toISOString()`;
const SHOPIFY_RANGE = "created_at:>='${" + SHOPIFY_ISO(1) + ".slice(0, 19) + 'Z'}' created_at:<'${" + SHOPIFY_ISO(0) + ".slice(0, 19) + 'Z'}'";
const SHOPIFY_DAYS = "SINCE ${" + SHOPIFY_ISO(1) + ".slice(0, 10)} UNTIL ${new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 0)).toISOString().slice(0, 10)}";
// Only the shop's name is typed, never an address, so the access token can only go to a myshopify.com shop.
const SHOPIFY_URL = "={{ /^[a-z0-9][a-z0-9-]{0,60}$/.test($('Settings').first().json.shopName.trim()) ? 'https://' + $('Settings').first().json.shopName.trim() + '.myshopify.com/admin/api/2026-07/graphql.json' : '' }}";
const shopifyFeed = () => feedFlow({
  ...SHOPIFY, fillIn: "your shop's name and which Metric each figure is for",
  credLabel: "Shopify (a Header Auth credential, name X-Shopify-Access-Token, value your Admin API access token)",
  settings: [["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ["shopName", "REPLACE-WITH-THE-NAME-BEFORE-.myshopify.com"], ["ordersMetric", "REPLACE-WITH-THE-ORDERS-METRIC-SLUG-OR-EMPTY"], ["salesMetric", "REPLACE-WITH-THE-TOTAL-SALES-METRIC-SLUG-OR-EMPTY"], ["customersMetric", "REPLACE-WITH-THE-NEW-CUSTOMERS-METRIC-SLUG-OR-EMPTY"]],
  schedule: MONTHLY, readNames: ["Read sales", "Count new customers"],
  figures: withSettings("shopify-figures"),
  extraNote: "Not tried against a real shop yet. The sales figure is Shopify's own total sales, in the shop's own currency.",
}, (w, x, y) => {
  const cred = ["generic", "httpHeaderAuth", "Shopify Access Token"];
  // One question to Shopify's sales report for the whole month: Shopify gives the month's orders and total sales; this flow adds nothing up.
  w.http("Read sales", "POST", SHOPIFY_URL, cred, x, y, { body: "={{ JSON.stringify({ query: `{ shopifyqlQuery(query: \"FROM sales SHOW orders, total_sales " + SHOPIFY_DAYS + "\") { parseErrors tableData { columns { name } rows } } }` }) }}" });
  const customers = w.http("Count new customers", "POST", SHOPIFY_URL, cred, x + 220, y, { body: "={{ JSON.stringify({ query: `{ customersCount(limit: null, query: \"" + SHOPIFY_RANGE + "\") { count precision } }` }) }}" });
  customers.executeOnce = true; // asked once
  return ["Read sales", "Count new customers"];
});

const STRIPE = {
  key: "stripe", id: "stripe", system: "stripe", label: "Stripe", file: "stripe-feed.json", guide: "stripe-feed.md",
  reads: "Your subscriptions, read only: monthly recurring revenue, customers with a subscription and customers who cancelled, for the month that has just ended.",
  needs: "A Stripe restricted key that can read subscriptions and nothing else.",
};
/** A Stripe list read through every page (up to 50 of 100); a list that goes on after that fails the run in the shaping node. */
const stripeList = (w, name, status, x, y) => w.http(name, "GET", "https://api.stripe.com/v1/subscriptions", ["predefined", "stripeApi", "Stripe account"], x, y, { query: [["limit", "100"], ...(status ? [["status", status]] : [])] });
const stripeFeed = () => feedFlow({
  ...STRIPE, fillIn: "which Metric each figure is for, and the currency",
  settings: [["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ["mrrMetric", "REPLACE-WITH-THE-MRR-METRIC-SLUG-OR-EMPTY"], ["customersMetric", "REPLACE-WITH-THE-CUSTOMERS-METRIC-SLUG-OR-EMPTY"], ["churnedMetric", "REPLACE-WITH-THE-CHURNED-CUSTOMERS-METRIC-SLUG-OR-EMPTY"], ["currency", "REPLACE-WITH-THE-CURRENCY-CODE-SUCH-AS-eur"]],
  schedule: MONTHLY, readNames: ["Read current subscriptions", "Read cancelled subscriptions"],
  figures: withSettings("stripe-figures"),
}, (w, x, y) => {
  const paged = (n) => { n.parameters.options = { pagination: { pagination: { paginationMode: "updateAParameterInEachRequest", parameters: { parameters: [{ type: "qs", name: "starting_after", value: "={{ $response.body.data[$response.body.data.length - 1].id }}" }] }, paginationCompleteWhen: "other", completeExpression: "={{ !$response.body.has_more }}", limitPagesFetched: true, maxRequests: 50 } } }; };
  paged(stripeList(w, "Read current subscriptions", null, x, y));
  const cancelled = stripeList(w, "Read cancelled subscriptions", "canceled", x + 220, y);
  paged(cancelled);
  cancelled.executeOnce = true; // the first read hands over one item a page; this one is asked once, not once a page
  return ["Read current subscriptions", "Read cancelled subscriptions"];
});

const HUBSPOT = {
  key: "hubspot", id: "hubspot", system: "hubspot", label: "HubSpot", file: "hubspot-feed.json", guide: "hubspot-feed.md",
  reads: "Two counts, read only: deals won and new contacts, for the month that has just ended.",
  needs: "A HubSpot private app token with read access to deals and contacts.",
};
// The month that has just ended, as milliseconds since 1970 (what HubSpot's search takes): from its first day up to the next month's.
const MONTH_FROM = "new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 1)).getTime()";
const MONTH_TO = "new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).getTime()";
const hubspotCount = (w, name, object, filters, x, y) => w.http(name, "POST", `https://api.hubapi.com/crm/v3/objects/${object}/search`, ["predefined", "hubspotAppToken", "HubSpot App Token"], x, y, {
  body: `={{ JSON.stringify({ filterGroups: [{ filters: [${filters}] }], properties: ['hs_object_id'], limit: 1 }) }}`,
});
const hubspotFeed = () => feedFlow({
  ...HUBSPOT, fillIn: "which Metric each figure is for",
  settings: [["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ["dealsWonMetric", "REPLACE-WITH-THE-DEALS-WON-METRIC-SLUG-OR-EMPTY"], ["newContactsMetric", "REPLACE-WITH-THE-NEW-CONTACTS-METRIC-SLUG-OR-EMPTY"]],
  schedule: MONTHLY, readNames: ["Count deals won", "Count new contacts"],
  figures: withSettings("hubspot-figures"),
}, (w, x, y) => {
  const range = (prop) => `{ propertyName: '${prop}', operator: 'GTE', value: String(${MONTH_FROM}) }, { propertyName: '${prop}', operator: 'LT', value: String(${MONTH_TO}) }`;
  hubspotCount(w, "Count deals won", "deals", `{ propertyName: 'hs_is_closed_won', operator: 'EQ', value: 'true' }, ${range("closedate")}`, x, y);
  hubspotCount(w, "Count new contacts", "contacts", range("createdate"), x + 220, y);
  return ["Count deals won", "Count new contacts"];
});
// ---- Warehouses (spec 0048): one query on a schedule through n8n's own node, the rows it returns are the figures ----
// The month that has just ended, read in UTC (the flow runs in UTC): its first day and the next month's, as n8n expressions
// that stand where a query writes :period_start and :period_end. They are made by this template, never taken from data.
const PERIOD_START = "{{ $now.minus({ months: 1 }).startOf('month').toFormat('yyyy-MM-dd') }}";
const PERIOD_END = "{{ $now.startOf('month').toFormat('yyyy-MM-dd') }}";
const WAREHOUSE_NOTE = "Edit the query in the node \"Your query\": it must return one row per figure with the columns metric (the Metric's slug), value (a number) and period (the first day of the month). The first date in the example query is :period_start and the second :period_end: leave them as they are, they are the month that has just ended.";
const BIGQUERY = {
  key: "bigquery", id: "bigquery", system: "bigquery", label: "BigQuery", file: "bigquery-feed.json", guide: "bigquery-feed.md",
  reads: "The rows of a query you write in BigQuery, read only: each row has a metric (the Metric's slug), a value and the period's first day. Runs once a month, for the month that has just ended.",
  fillIn: "the Google Cloud project id and the tables in Your query (the query names the Metrics)",
  needs: "A Google Cloud project and a service account (or login) that may run queries and read the tables the query names, and nothing more.",
};
const SNOWFLAKE = {
  key: "snowflake", id: "snowflake", system: "snowflake", label: "Snowflake", file: "snowflake-feed.json", guide: "snowflake-feed.md",
  reads: "The rows of a query you write in Snowflake, read only: each row has a metric (the Metric's slug), a value and the period's first day. Runs once a month, for the month that has just ended.",
  fillIn: "the tables in Your query (the query names the Metrics)",
  needs: "A Snowflake user with a role that may run queries on a warehouse and read the tables the query names, and nothing more.",
};
const BQ_QUERY = `-- EDIT THIS QUERY. One row per figure: metric (the Metric's slug), value (a number), period (the month's first day).
-- Add more Metrics with UNION ALL. Keep the dates as they are: they are the month that has just ended.
SELECT 'revenue' AS metric, CAST(SUM(amount) AS NUMERIC) AS value, DATE '${PERIOD_START}' AS period
FROM \`my-project.my_dataset.orders\`
WHERE created_at >= TIMESTAMP '${PERIOD_START}' AND created_at < TIMESTAMP '${PERIOD_END}'
UNION ALL
SELECT 'new-customers', COUNT(*), DATE '${PERIOD_START}'
FROM \`my-project.my_dataset.customers\`
WHERE created_at >= TIMESTAMP '${PERIOD_START}' AND created_at < TIMESTAMP '${PERIOD_END}'`;
const SF_QUERY = `-- EDIT THIS QUERY. One row per figure: metric (the Metric's slug), value (a number), period (the month's first day).
-- Add more Metrics with UNION ALL. Keep the dates as they are: they are the month that has just ended.
SELECT 'revenue' AS metric, SUM(amount)::NUMBER(18,2) AS value, DATE '${PERIOD_START}' AS period
FROM my_db.my_schema.orders
WHERE created_at >= '${PERIOD_START}' AND created_at < '${PERIOD_END}'
UNION ALL
SELECT 'new-customers', COUNT(*), DATE '${PERIOD_START}'
FROM my_db.my_schema.customers
WHERE created_at >= '${PERIOD_START}' AND created_at < '${PERIOD_END}'`;
const warehouseFeed = (s, readType, version, params, cred) => feedFlow({
  ...s, figures: fill(code("warehouse-figures"), { LABEL: s.label }), schedule: MONTHLY,
  settings: [["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"]],
  fillIn: s.fillIn, readNames: ["Your query"], extraNote: WAREHOUSE_NOTE,
}, (w, x, y) => {
  // alwaysOutputData: an empty answer still reaches the check, which fails the run in words instead of ending it quietly.
  w.add("Your query", readType, params, x, y, version, { credentials: cred, alwaysOutputData: true });
  return ["Your query"];
});
const bigqueryFeed = () => warehouseFeed(BIGQUERY, "n8n-nodes-base.googleBigQuery", 2.1, {
  resource: "database", operation: "executeQuery",
  projectId: { __rl: true, value: "REPLACE-WITH-YOUR-PROJECT-ID", mode: "id" },
  sqlQuery: "=" + BQ_QUERY, options: {},
}, { googleBigQueryOAuth2Api: { name: "Google BigQuery account" } });
const snowflakeFeed = () => warehouseFeed(SNOWFLAKE, "n8n-nodes-base.snowflake", 1, {
  operation: "executeQuery", query: "=" + SF_QUERY,
}, { snowflake: { name: "Snowflake account" } });
// ---- CRM sales forecasts (spec 0043): the weekly figures of the Sales forecast Pack ----
// Each reads deals or totals for the quarter, read only, and hands "Shape values" one row per Metric for the week that has
// just ended. The three share the table of salespeople (crm-owners.js), the week and quarter (crm-week.js) and the sums
// (crm-figures.js); only the reads and a few lines about each CRM differ.
// Monday at 12 UTC is Monday, or early Tuesday, in every time zone, so the week is over everywhere and still fresh.
const WEEKLY = { name: "Mondays at 12", rule: { interval: [{ field: "weeks", triggerAtDay: [1], triggerAtHour: 12 }] }, when: "every Monday at 12, for the week that has just ended" };
const WEEK = "$('Week').first().json";
const CRM_NOTE = "Salespeople with Metrics of their own go in the node \"Owners\". Pipeline, commit and best case are what the CRM says at the moment of the run and are sent only on a Monday or Tuesday.";
const SLUG_SETTING = {
  closedMetric: "REPLACE-WITH-THE-CLOSED-THIS-QUARTER-METRIC-SLUG-OR-EMPTY",
  pipelineMetric: "REPLACE-WITH-THE-PIPELINE-VALUE-METRIC-SLUG-OR-EMPTY",
  commitMetric: "REPLACE-WITH-THE-COMMIT-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  bestCaseMetric: "REPLACE-WITH-THE-BEST-CASE-METRIC-SLUG-OR-LEAVE-TO-SKIP",
};
const crmSettings = (figures, own = []) => [
  ["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ...own,
  ["timeZone", "REPLACE-WITH-YOUR-TIME-ZONE-SUCH-AS-Europe/Berlin"],
  ...figures.map((f) => [`${f}Metric`, SLUG_SETTING[`${f}Metric`]]),
];
const WITH_CATEGORIES = ["closed", "pipeline", "commit", "bestCase"];
const CATEGORY_RULES = "//  - commit: closed plus the open amounts in the forecast category Commit;  bestCase: closed plus the open amounts in\n//    Commit, Best case and Most likely;\n";
/** The Feed workflow of one CRM: the table, the week, the CRM's reads (`reads` adds them and returns their names), the sums. */
function crmFeed(s, reads) {
  const categories = s.figures.includes("commit");
  const figures = fill(code("crm-figures"), {
    SOURCE: (s.source ?? code(`crm-${s.system}`)).trimEnd(), LABEL: s.crm, FIGURES: s.figures.map((f) => `'${f}'`).join(", "),
    RULES: categories ? CATEGORY_RULES : `//  - ${s.crm} has no forecast category, so there is no commit or best case here;\n`,
  });
  const owners = fill(code("crm-owners"), { OWNER: s.ownerHelp, EXAMPLE: s.ownerExample, MORE: categories ? ", commit: 'commit-ana', bestCase: 'best-case-ana'" : "" });
  return feedFlow({ ...s, key: s.id, system: s.id, figures, schedule: WEEKLY, settings: crmSettings(s.figures, s.own), extraNote: CRM_NOTE + (s.noteMore ?? "") }, (w, x, y) => {
    w.code("Owners", owners, x, y);
    w.code("Week", fill(code("crm-week"), { CHECK: s.check ?? "" }), x + 220, y);
    return ["Owners", "Week", ...reads(w, x + 440, y)];
  });
}

const HUBSPOT_FORECAST = {
  id: "hubspot-forecast", system: "hubspot", crm: "HubSpot", label: "HubSpot forecast", file: "hubspot-forecast-feed.json", guide: "hubspot-forecast-feed.md", usesFeedSchedule: true,
  reads: "Deal amounts, read only: deals won in a period (closed), the open pipeline, and if you like commit and best case, for the team and per salesperson, for any ended period of a Metric: day, week, month, quarter or year.",
  needs: "A HubSpot service key or private app token that can read deals and nothing else.",
  fillIn: "your time zone and which Metric each figure is for", credLabel: "HubSpot App Token", readNames: ["Read won deals", "Read open deals"],
  figures: WITH_CATEGORIES, ownerHelp: "HubSpot's owner id of the deal owner (the property hubspot_owner_id), a number", ownerExample: "1234567",
};
const HUBSPOT_CREDENTIAL = ["predefined", "hubspotAppToken", "HubSpot App Token"];
/** The figures this template reads (spec 0130): the table "Pick periods" checks a Metric's figure text against. The text is data: only these names, and an owner as digits, get any further. */
/** A figure table with a "name-qtd" entry beside each named figure: the same figure with its won deals counted quarter to date (periods.js), for a weekly Metric such as the Sales forecast Pack's "Closed this quarter". */
const withToDate = (table, names) => ({ ...table, ...Object.fromEntries(names.map((n) => [n + "-qtd", { ...table[n], as: n, toDate: true }])) });
const HUBSPOT_FIGURE_NAMES = { closed: "closed", pipeline: "pipeline", commit: "commit", bestCase: "best-case" }; // a figure text is lower case, so best case is "best-case"
const HUBSPOT_FIGURES = withToDate(Object.fromEntries(Object.values(HUBSPOT_FIGURE_NAMES).map((f) => [f, { kind: f === "closed" ? "range" : "snapshot", keys: { owner: "^[0-9]{1,30}$" } }])), ["closed", "pipeline", "commit", "best-case"]);
/** What the old settings mean: closed, commit and best case of a week are quarter to date, as the flow always counted them. */
const HUBSPOT_OLD_NAMES = { closed: "closed-qtd", pipeline: "pipeline-qtd", commit: "commit-qtd", bestCase: "best-case-qtd" };
/** The old way, kept as the fallback: Metric slugs in the Settings and the table "Owners" name the figure text of a Metric the Feed does not name itself. A slug that is not one stops the run with the setting's name. */
const HUBSPOT_FALLBACK = `(() => {
  const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;
  const FIGURES = ${JSON.stringify(HUBSPOT_OLD_NAMES).replaceAll('"', "'")};
  const out = {};
  const put = (value, where, text) => {
    const v = String(value ?? '').trim();
    if (v === '' || v.startsWith('REPLACE-WITH-')) return;
    if (!SLUG.test(v)) throw new Error(where + ' is not a Metric slug (lower case letters, digits and hyphens), or leave it empty.');
    out[v] = text;
  };
  for (const f of Object.keys(FIGURES)) put(s[f + 'Metric'], 'Settings: ' + f + 'Metric', FIGURES[f]);
  const table = $('Owners').first().json.owners;
  if (!Array.isArray(table)) throw new Error('Owners: OWNERS is not a list.');
  table.forEach((line, i) => {
    const owner = String(line?.owner ?? '').trim().toLowerCase();
    for (const f of Object.keys(FIGURES)) put(line?.[f], 'Owners, line ' + (i + 1) + ': ' + f, FIGURES[f] + ':owner=' + owner);
  });
  return out;
})()`;
/** Every page of one deal search: 200 deals a page, under 5 searches a second, and no further than the 10,000 it gives. The search itself is written by the node "Questions". */
function hubspotSearch(w, name, which, x, y) {
  const n = w.http(name, "POST", "https://api.hubapi.com/crm/objects/2026-09/deals/search", HUBSPOT_CREDENTIAL, x, y, {
    body: `={{ JSON.stringify($('Questions').first().json.${which}) }}`,
  });
  n.parameters.options = { pagination: { pagination: { paginationMode: "updateAParameterInEachRequest", parameters: { parameters: [{ type: "body", name: "after", value: "={{ $pageCount ? $response.body.paging.next.after : 0 }}" }] }, paginationCompleteWhen: "other", completeExpression: "={{ !$response.body.paging || !$response.body.paging.next }}", limitPagesFetched: true, maxRequests: 50, requestInterval: 300 } } };
  return n;
}
const hubspotForecast = () => feedFlow({
  ...HUBSPOT_FORECAST, key: HUBSPOT_FORECAST.id, system: HUBSPOT_FORECAST.id, pagedReader: true,
  figures: fill(code("hubspot-forecast-figures"), { PERIODS: PERIODS_HELPER }),
  settings: crmSettings(WITH_CATEGORIES, HUBSPOT_FORECAST.own),
  extraNote: "Which figure a Metric is gets decided in Ziffr: its figure is \"closed\", \"pipeline\", \"commit\" or \"best-case\", or for one salesperson \"closed:owner=<HubSpot owner id>\" and so on. For a weekly Metric that counts since the quarter began, such as \"Closed this quarter\" in the Sales forecast Pack, add -qtd to closed, pipeline, commit or best-case (\"closed-qtd\"; the open deals are then those that close by the quarter's end). The old way still works: the Metric slugs in the Settings and the table \"Owners\" name the figure of a Metric that has none. The flow runs every day and fills only a period that has ended and still has no value, whatever the period of the Metric. Pipeline, commit and best case use what is open when the flow runs; after the closing days they are filed with a note that says so.",
}, (w, x, y) => {
  w.code("Owners", fill(code("crm-owners"), { OWNER: HUBSPOT_FORECAST.ownerHelp, EXAMPLE: HUBSPOT_FORECAST.ownerExample, MORE: ", commit: 'commit-ana', bestCase: 'best-case-ana'" }), x, y);
  pickNode(w, x + 220, y, { figures: HUBSPOT_FIGURES, fallbackCode: HUBSPOT_FALLBACK });
  w.code("Questions", code("crm-hubspot-questions"), x + 440, y);
  hubspotSearch(w, "Read won deals", "won", x + 660, y);
  hubspotSearch(w, "Read open deals", "open", x + 880, y).executeOnce = true; // asked once, not once a page of the read before
  // Which forecast categories this portal has; needed for commit and best case only, so a failure here stops nothing else.
  const options = w.http("Read forecast categories", "GET", "https://api.hubapi.com/crm/properties/2026-09/deals/hs_manual_forecast_category", HUBSPOT_CREDENTIAL, x + 1100, y);
  options.executeOnce = true;
  options.onError = "continueRegularOutput";
  return ["Owners", "Pick periods", "Questions", "Read won deals", "Read open deals", "Read forecast categories"];
});

// The Salesforce login is sent to the address of the Settings, so only a Salesforce one is taken: checked in the node
// "Week", which says what is wrong, and again in the address of each read, for a read run on its own or rewired.
const SALESFORCE_ADDRESS = String.raw`/^https:\/\/[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.salesforce\.com\/?$/`;
const SALESFORCE_INSTANCE = "$('Settings').first().json.instanceUrl.trim()";
const SALESFORCE_CHECK = `// The Salesforce login is sent to this address, so only a Salesforce one is taken.
if (!${SALESFORCE_ADDRESS}.test(String(s.instanceUrl ?? '').trim())) throw new Error('Settings: instanceUrl is your Salesforce address, such as https://yourcompany.my.salesforce.com.');
`;
const SALESFORCE_FORECAST = {
  id: "salesforce-forecast", system: "salesforce", crm: "Salesforce", label: "Salesforce forecast", file: "salesforce-forecast-feed.json", guide: "salesforce-forecast-feed.md", usesFeedSchedule: true,
  reads: "Opportunity totals, read only: opportunities won in a period (closed), the open pipeline (without those in the forecast category Omitted), and if you like commit and best case, for the team and per salesperson, for any ended period of a Metric: day, week, month, quarter or year.",
  needs: "A Salesforce user that may read all opportunities and change nothing, and an External Client App for n8n.",
  fillIn: "your Salesforce address, your time zone and which Metric each figure is for", credLabel: "Salesforce OAuth2", readNames: ["Read totals"],
  figures: WITH_CATEGORIES, ownerHelp: "the Salesforce User id of the opportunity owner, 15 or 18 characters starting with 005", ownerExample: "005000000000001AAA",
  own: [["instanceUrl", "https://REPLACE-WITH-YOUR-DOMAIN.my.salesforce.com"]], check: SALESFORCE_CHECK,
};
/** The figures this template reads (spec 0130): the table "Pick periods" checks a Metric's figure text against. The text is data: only these names, and an owner as 18 letters and digits (written in lower case, as every figure text is), get any further. */
const SALESFORCE_OWNER = "^[a-z0-9]{18}$";
const SALESFORCE_FIGURES = withToDate({
  closed: { kind: "range", keys: { owner: SALESFORCE_OWNER } }, pipeline: { kind: "snapshot", keys: { owner: SALESFORCE_OWNER } },
  commit: { kind: "snapshot", keys: { owner: SALESFORCE_OWNER } }, bestcase: { kind: "snapshot", keys: { owner: SALESFORCE_OWNER } },
}, ["closed", "pipeline", "commit", "bestcase"]);
/** The old way, kept as the fallback: Metric slugs in the Settings and the table "Owners" name the figure text of a Metric the Feed does not name itself. A slug that is not one stops the run with the setting's name. */
const SALESFORCE_FALLBACK = `(() => {
  const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;
  const out = {};
  const put = (value, where, text) => {
    const v = String(value ?? '').trim();
    if (v === '' || v.startsWith('REPLACE-WITH-')) return;
    if (!SLUG.test(v)) throw new Error(where + ' is not a Metric slug (lower case letters, digits and hyphens), or leave it empty.');
    out[v] = text;
  };
  const FIGURES = [['closed', 'closed-qtd'], ['pipeline', 'pipeline-qtd'], ['commit', 'commit-qtd'], ['bestCase', 'bestcase-qtd']];
  for (const [setting, name] of FIGURES) put(s[setting + 'Metric'], 'Settings: ' + setting + 'Metric', name);
  const table = $('Owners').first().json.owners;
  if (!Array.isArray(table)) throw new Error('Owners: OWNERS is not a list.');
  table.forEach((line, i) => {
    let owner = String(line?.owner ?? '').trim();
    if (FIGURES.every(([setting]) => String(line?.[setting] ?? '').trim() === '')) return;
    // Salesforce's 15-character id is case sensitive: it is made 18 characters long with the checksum of its case, then written in lower case, so two ids that differ only in case stay two.
    if (/^[A-Za-z0-9]{15}$/.test(owner)) {
      let sum = '';
      for (let c = 0; c < 3; c++) { let v = 0; for (let k = 0; k < 5; k++) if (/[A-Z]/.test(owner[c * 5 + k])) v += 1 << k; sum += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ012345'[v]; }
      owner += sum;
    }
    if (!/^[A-Za-z0-9]{18}$/.test(owner)) throw new Error('Owners, line ' + (i + 1) + ': owner is not a Salesforce user id (15 or 18 letters and digits).');
    owner = owner.toLowerCase();
    for (const [setting, name] of FIGURES) put(line?.[setting], 'Owners, line ' + (i + 1) + ': ' + setting, name + ':owner=' + owner);
  });
  return out;
})()`;
/** One grouped SOQL question asked as written by the node "Questions", once for each item it hands over. Only days the helper worked out and checked words go into it: nothing typed into the Settings or read from the CRM. Reads can be retried: nothing is changed by asking again. */
const salesforceRead = (w, x, y) => {
  const n = w.http("Read totals", "GET", `={{ ${SALESFORCE_ADDRESS}.test(${SALESFORCE_INSTANCE}) ? ${SALESFORCE_INSTANCE}.replace(/\\/+$/, '') : '' }}/services/data/v62.0/query`, ["predefined", "salesforceOAuth2Api", "Salesforce account"], x, y, { query: [["q", "={{ $json.query }}"]] });
  return Object.assign(n, { retryOnFail: true, maxTries: 4, waitBetweenTries: 5000 });
};
/** The note beside "Read totals": how to connect Salesforce (an External Client App; new Connected Apps can no longer be made). The same words as the steps in template-steps.json. */
const SALESFORCE_SETUP_NOTE = "## Set up Salesforce\n\n1. In Salesforce: **Setup**, **App Manager**, **New External Client App**. Give it a name and a contact email, and tick **Enable OAuth**.\n2. **Callback URL**: in n8n, open a new **Salesforce OAuth2 API** credential, copy its **OAuth Redirect URL** and paste it in Salesforce (it differs from one n8n to another).\n3. **OAuth scopes**: **Full access (full)** and **Perform requests at any time (refresh_token, offline_access)**.\n4. **Flow**: tick **Enable Authorization Code and Credentials Flow**. Keep ticked: **Require Secret for Web Server Flow**, **Require Secret for Refresh Token Flow** and **Require PKCE**.\n5. Press **Consumer Key and Secret**. It opens a new tab (allow pop-ups) and Salesforce emails you a verification code. In n8n, the Key is the **Client ID** and the Secret is the **Client Secret**.\n6. **Environment Type** in n8n: **Production** (also for a Developer Edition org). **Sandbox** only for a sandbox of a company org.\n7. Press **Connect my account** and sign in as a user of its own that may only read. A new app can take about 10 minutes to work. If pressing Connect only shows \"Credential saved\" and nothing else happens, an earlier sign-in window is probably still open (or pop-ups are blocked): close it, or quit the browser, and press Connect again.\n8. In the **Settings** node, `instanceUrl` is your My Domain address (`https://....my.salesforce.com`, see **Setup**, **My Domain**), not the `lightning.force.com` one.\n\nSalesforce ends a refresh token that is not used for 30 days: connect the credential again if n8n asks.";
const salesforceForecast = () => feedFlow({
  ...SALESFORCE_FORECAST, key: SALESFORCE_FORECAST.id, pagedReader: true,
  // Below "Read totals" and the row of notes, where no node is.
  setupNote: { text: SALESFORCE_SETUP_NOTE, x: 1180, y: 440, width: 660, height: 720 },
  figures: fill(code("salesforce-figures"), { PERIODS: PERIODS_HELPER }),
  settings: crmSettings(WITH_CATEGORIES, SALESFORCE_FORECAST.own),
  extraNote: "Which figure a Metric is gets decided in Ziffr: its figure is \"closed\", \"pipeline\", \"commit\" or \"bestcase\", or for one salesperson \"closed:owner=<Salesforce user id of 18 characters, in lower case>\" and so on. For a weekly Metric that counts since the quarter began, such as \"Closed this quarter\" in the Sales forecast Pack, add -qtd to closed, pipeline, commit or bestcase (\"closed-qtd\"; the open opportunities are then those that close by the quarter's end). The old way still works: the Metric slugs in the Settings and the table \"Owners\" name the figure of a Metric that has none. The flow runs every day and fills only a period that has ended and still has no value, whatever the period of the Metric. Open pipeline and the open part of commit and best case are what is open when the flow runs; after the closing days they are filed with a note that says so.",
}, (w, x, y) => {
  w.code("Owners", fill(code("crm-owners"), { OWNER: SALESFORCE_FORECAST.ownerHelp, EXAMPLE: SALESFORCE_FORECAST.ownerExample, MORE: ", commit: 'commit-ana', bestCase: 'best-case-ana'" }), x, y);
  pickNode(w, x + 220, y, { figures: SALESFORCE_FIGURES, fallbackCode: SALESFORCE_FALLBACK });
  w.code("Questions", fill(code("salesforce-questions"), { CHECK: SALESFORCE_FORECAST.check.trimEnd() }), x + 440, y);
  // "Read totals" runs once for each question "Questions" hands over; "Figures" matches answer and question by their order.
  salesforceRead(w, x + 660, y);
  return ["Owners", "Pick periods", "Questions", "Read totals"];
});

const PIPEDRIVE_FORECAST = {
  id: "pipedrive-forecast", system: "pipedrive", crm: "Pipedrive", label: "Pipedrive forecast", file: "pipedrive-forecast-feed.json", guide: "pipedrive-forecast-feed.md", usesFeedSchedule: true,
  reads: "Deal values, read only: deals won in a period (closed) and the open pipeline, for the team and per salesperson, for any ended period of a Metric: day, week, month, quarter or year. Pipedrive has no forecast category, so no commit or best case.",
  needs: "The API token of a Pipedrive user who sees all deals. Pipedrive cannot limit a token to reading; the workflow only reads.",
  fillIn: "the currency of your deals, your time zone and which Metric each figure is for", credLabel: "a Header Auth credential named \"Pipedrive API Token\" (name x-api-token, value your token)", readNames: ["Read won deals", "Read open deals"],
  figures: ["closed", "pipeline"], ownerHelp: "Pipedrive's user id of the deal owner (owner_id), a number", ownerExample: "1234567",
  own: [["currency", "REPLACE-WITH-THE-CURRENCY-CODE-SUCH-AS-EUR"]],
};
/** The figures this template reads (spec 0130): the table "Pick periods" checks a Metric's figure text against. The text is data: only these names, and an owner as a whole number without a leading zero, get any further. */
const PIPEDRIVE_OWNER = "^[1-9][0-9]{0,19}$";
const PIPEDRIVE_FIGURES = withToDate({ closed: { kind: "range", keys: { owner: PIPEDRIVE_OWNER } }, pipeline: { kind: "snapshot", keys: { owner: PIPEDRIVE_OWNER } } }, ["closed", "pipeline"]);
/** The old way, kept as the fallback: Metric slugs in the Settings and the table "Owners" name the figure text of a Metric the Feed does not name itself. A slug or owner that is not valid stops the run with the setting's name. */
const PIPEDRIVE_FALLBACK = `(() => {
  const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;
  const out = {};
  const put = (value, where, text) => {
    const v = String(value ?? '').trim();
    if (v === '' || v.startsWith('REPLACE-WITH-')) return;
    if (!SLUG.test(v)) throw new Error(where + ' is not a Metric slug (lower case letters, digits and hyphens), or leave it empty.');
    out[v] = text;
  };
  const FIGURES = ['closed', 'pipeline'];
  const NAMED = { closed: 'closed-qtd', pipeline: 'pipeline-qtd' };
  for (const f of FIGURES) put(s[f + 'Metric'], 'Settings: ' + f + 'Metric', NAMED[f]);
  const table = $('Owners').first().json.owners;
  if (!Array.isArray(table)) throw new Error('Owners: OWNERS is not a list.');
  table.forEach((line, i) => {
    if (FIGURES.every((f) => String(line?.[f] ?? '').trim() === '')) return;
    const owner = String(line?.owner ?? '').trim();
    if (!/^[1-9][0-9]{0,19}$/.test(owner)) throw new Error('Owners, line ' + (i + 1) + ': owner is not a Pipedrive user id (a number).');
    for (const f of FIGURES) put(line?.[f], 'Owners, line ' + (i + 1) + ': ' + f, NAMED[f] + ':owner=' + owner);
  });
  return out;
})()`;
/** Every page of one list of deals (up to 100 pages of 500). Reads can be retried: nothing is changed by asking again. */
function pipedriveList(w, name, query, x, y) {
  const n = w.http(name, "GET", "https://api.pipedrive.com/api/v2/deals", ["generic", "httpHeaderAuth", "Pipedrive API Token"], x, y, { query: [...query, ["limit", "500"]] });
  n.parameters.options = { pagination: { pagination: { paginationMode: "updateAParameterInEachRequest", parameters: { parameters: [{ type: "qs", name: "cursor", value: "={{ $pageCount ? $response.body.additional_data.next_cursor : undefined }}" }] }, paginationCompleteWhen: "other", completeExpression: "={{ !$response.body.additional_data || !$response.body.additional_data.next_cursor }}", limitPagesFetched: true, maxRequests: 100, requestInterval: 300 } } };
  return Object.assign(n, { retryOnFail: true, maxTries: 4, waitBetweenTries: 5000 });
}
const pipedriveForecast = () => feedFlow({
  ...PIPEDRIVE_FORECAST, key: PIPEDRIVE_FORECAST.id, pagedReader: true,
  figures: fill(code("pipedrive-figures"), { PERIODS: PERIODS_HELPER }),
  settings: crmSettings(["closed", "pipeline"], PIPEDRIVE_FORECAST.own),
  extraNote: "Which figure a Metric is gets decided in Ziffr: its figure is \"closed\" or \"pipeline\", or for one salesperson \"closed:owner=<Pipedrive user id>\" or \"pipeline:owner=<id>\". For a weekly Metric that counts since the quarter began, such as \"Closed this quarter\" in the Sales forecast Pack, add -qtd to closed or pipeline (\"closed-qtd\", \"pipeline-qtd\": the open deals that close by the quarter's end). The old way still works: the Metric slugs in the Settings and the table \"Owners\" name the figure of a Metric that has none. The flow runs every day and fills only a period that has ended and still has no value, whatever the period of the Metric. Open pipeline is what is open when the flow runs; after the closing days it is filed with a note that says so.",
}, (w, x, y) => {
  w.code("Owners", fill(code("crm-owners"), { OWNER: PIPEDRIVE_FORECAST.ownerHelp, EXAMPLE: PIPEDRIVE_FORECAST.ownerExample, MORE: "" }), x, y);
  pickNode(w, x + 220, y, { figures: PIPEDRIVE_FIGURES, fallbackCode: PIPEDRIVE_FALLBACK });
  w.code("Questions", fill(code("pipedrive-questions"), { PERIODS: PERIODS_HELPER }), x + 440, y);
  // A deal marked won was changed then or later, so only those changed since the earliest day a job needs are listed.
  pipedriveList(w, "Read won deals", [["status", "won"], ["updated_since", "={{ $('Questions').first().json.wonSince }}"]], x + 660, y);
  pipedriveList(w, "Read open deals", [["status", "open"], ["updated_since", "={{ $('Questions').first().json.openSince }}"]], x + 880, y).executeOnce = true; // asked once, not once a page of the read before
  return ["Owners", "Pick periods", "Questions", "Read won deals", "Read open deals"];
});

// The Zoho address the login is sent to is checked like the Salesforce one: the node "Week" says what is wrong, and the address of each read checks again.
const ZOHO_ADDRESS = String.raw`/^https:\/\/www\.zohoapis\.(com|eu|in|com\.au|jp|ca|com\.cn|sa)\/?$/`;
const ZOHO_DOMAIN = "$('Settings').first().json.zohoApiDomain.trim()";
const ZOHO_FORECAST = {
  id: "zoho-forecast", system: "zoho", crm: "Zoho CRM", label: "Zoho CRM forecast", file: "zoho-forecast-feed.json", guide: "zoho-forecast-feed.md", usesFeedSchedule: true,
  reads: "Deal totals, read only: deals won in a period (closed) and the open pipeline, for the team and per salesperson, for any ended period of a Metric: day, week, month, quarter or year. Zoho CRM has no forecast category that maps to commit or best case, so there are none.",
  needs: "A Zoho CRM user who may read all deals and a Zoho OAuth2 credential in n8n (scopes ZohoCRM.coql.READ and ZohoCRM.modules.deals.READ).",
  fillIn: "your Zoho data-centre address, your time zone, the names of your won and lost stages and which Metric each figure is for", credLabel: "Zoho OAuth2", readNames: ["Read won totals", "Read open totals"],
  figures: ["closed", "pipeline"], ownerHelp: "Zoho's user id of the deal owner (Owner), a long number", ownerExample: "5725767000000123456",
  own: [["zohoApiDomain", "https://REPLACE-WITH-YOUR-ZOHO-API-ADDRESS-SUCH-AS-www.zohoapis.eu"], ["currency", "REPLACE-WITH-THE-CURRENCY-CODE-OR-LEAVE-EMPTY-FOR-ONE-CURRENCY"], ["wonStages", "REPLACE-WITH-THE-WON-STAGES-OR-LEAVE-TO-USE-Closed Won"], ["lostStages", "REPLACE-WITH-THE-LOST-STAGES-OR-LEAVE-TO-USE-Closed Lost,Closed Lost to Competition"]],
  check: `// The Zoho login is sent to this address, so only a Zoho one is taken.
if (!${ZOHO_ADDRESS}.test(String(s.zohoApiDomain ?? '').trim())) throw new Error('Settings: zohoApiDomain is the address of your Zoho data centre, such as https://www.zohoapis.com, https://www.zohoapis.eu or https://www.zohoapis.in.');
`,
};
/** The figures this template reads (spec 0130): the table "Pick periods" checks a Metric's figure text against. The text is data: only these names, and an owner as digits, get any further. */
const ZOHO_FIGURES = withToDate({ closed: { kind: "range", keys: { owner: "^[0-9]{1,30}$" } }, pipeline: { kind: "snapshot", keys: { owner: "^[0-9]{1,30}$" } } }, ["closed", "pipeline"]);
/** The old way, kept as the fallback: Metric slugs in the Settings and the table "Owners" name the figure text of a Metric the Feed does not name itself. A slug that is not one stops the run with the setting's name. */
const ZOHO_FALLBACK = `(() => {
  const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;
  const out = {};
  const put = (value, where, text) => {
    const v = String(value ?? '').trim();
    if (v === '' || v.startsWith('REPLACE-WITH-')) return;
    if (!SLUG.test(v)) throw new Error(where + ' is not a Metric slug (lower case letters, digits and hyphens), or leave it empty.');
    out[v] = text;
  };
  put(s.closedMetric, 'Settings: closedMetric', 'closed-qtd');
  put(s.pipelineMetric, 'Settings: pipelineMetric', 'pipeline-qtd');
  const table = $('Owners').first().json.owners;
  if (!Array.isArray(table)) throw new Error('Owners: OWNERS is not a list.');
  table.forEach((line, i) => {
    const owner = String(line?.owner ?? '').trim().toLowerCase();
    for (const f of ['closed', 'pipeline']) put(line?.[f], 'Owners, line ' + (i + 1) + ': ' + f, f + '-qtd:owner=' + owner);
  });
  return out;
})()`;
/** One COQL question asked as written by the node "Questions", once for each item it hands over. Reads can be retried: nothing is changed by asking again. */
const zohoRead = (w, x, y) => {
  const n = w.http("Read totals", "POST", `={{ ${ZOHO_ADDRESS}.test(${ZOHO_DOMAIN}) ? ${ZOHO_DOMAIN}.replace(/\\/+$/, '') : '' }}/crm/v7/coql`, ["predefined", "zohoOAuth2Api", "Zoho account"], x, y, { body: "={{ JSON.stringify({ select_query: $json.query }) }}" });
  return Object.assign(n, { retryOnFail: true, maxTries: 4, waitBetweenTries: 5000 });
};
const zohoForecast = () => feedFlow({
  ...ZOHO_FORECAST, key: ZOHO_FORECAST.id, pagedReader: true,
  figures: fill(code("zoho-figures"), { PERIODS: PERIODS_HELPER }),
  settings: crmSettings(["closed", "pipeline"], ZOHO_FORECAST.own),
  extraNote: "Which figure a Metric is gets decided in Ziffr: its figure is \"closed\" or \"pipeline\", or for one salesperson \"closed:owner=<Zoho user id>\" or \"pipeline:owner=<id>\". For a weekly Metric that counts since the quarter began, such as \"Closed this quarter\" in the Sales forecast Pack, add -qtd to closed or pipeline (\"closed-qtd\", \"pipeline-qtd\": the open deals that close by the quarter's end). The old way still works: the Metric slugs in the Settings and the table \"Owners\" name the figure of a Metric that has none. The flow runs every day and fills only a period that has ended and still has no value, whatever the period of the Metric. Open pipeline is what is open when the flow runs; after the closing days it is filed with a note that says so.",
}, (w, x, y) => {
  w.code("Owners", fill(code("crm-owners"), { OWNER: ZOHO_FORECAST.ownerHelp, EXAMPLE: ZOHO_FORECAST.ownerExample, MORE: "" }), x, y);
  pickNode(w, x + 220, y, { figures: ZOHO_FIGURES, fallbackCode: ZOHO_FALLBACK });
  w.code("Questions", fill(code("crm-zoho-questions"), { CHECK: ZOHO_FORECAST.check.trimEnd() }), x + 440, y);
  // "Read totals" runs once for each question "Questions" hands over; "Figures" matches answer and question by their order.
  zohoRead(w, x + 660, y);
  return ["Owners", "Pick periods", "Questions", "Read totals"];
});

// ---- Google Forms (spec 0133): the answers of a form, as the response sheet holds them, added up for each period ----
const FORMS = {
  key: "google-forms", id: "google-forms", system: "forms", label: "Google Forms", file: "google-forms-feed.json", guide: "google-forms-feed.md", usesFeedSchedule: true,
  reads: "The answers of a Google Form, read from its response sheet (one row for each response): how many answered, the average, sum, smallest or largest of a number question, and the share who gave one answer, for any ended period of a Metric: day, week, month, quarter or year. The period of an answer is the time it was sent, or a period the person typed into one question.",
  needs: "A Google account that can read the form's response sheet, and a Google Sheets credential in n8n.",
  fillIn: "the sheet of your form, your time zone and which column holds the period", credLabel: "Google Sheets", readNames: ["Read the form answers"],
};
/** The figures of a form: a name, then (all but a plain count) the question as its header written in small letters with hyphens, and for share the answer after "=". Free words are why `rest` is a pattern of what follows the ":". */
const FORMS_FIGURES = {
  count: { kind: "range", rest: "^[a-z0-9][a-z0-9-]{0,59}$" },
  avg: { kind: "range", rest: "^[a-z0-9][a-z0-9-]{0,59}$", needsRest: true },
  sum: { kind: "range", rest: "^[a-z0-9][a-z0-9-]{0,59}$", needsRest: true },
  min: { kind: "range", rest: "^[a-z0-9][a-z0-9-]{0,59}$", needsRest: true },
  max: { kind: "range", rest: "^[a-z0-9][a-z0-9-]{0,59}$", needsRest: true },
  share: { kind: "range", rest: "^[a-z0-9][a-z0-9-]{0,59}=[a-z0-9._-]{1,40}$", needsRest: true },
};
const formsFeed = () => feedFlow({
  ...FORMS, pagedReader: true,
  figures: fill(code("forms-figures"), { PERIODS: PERIODS_HELPER }),
  settings: [["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ["spreadsheetId", "REPLACE-WITH-THE-SPREADSHEET-ID-OF-THE-RESPONSE-SHEET"], ["sheetName", "REPLACE-WITH-THE-TAB-NAME-OR-LEAVE-TO-USE-Form Responses 1"], ["periodColumn", "REPLACE-WITH-THE-PERIOD-QUESTION-OR-LEAVE-TO-USE-Timestamp"], ["numberFormat", "REPLACE-WITH-us-OR-european-OR-LEAVE-TO-USE-auto"], ["dateOrder", "REPLACE-WITH-day-first-OR-LEAVE-TO-USE-month-first"], ["timeZone", "REPLACE-WITH-YOUR-TIME-ZONE-SUCH-AS-Europe/Berlin"]],
  extraNote: "Which figure a Metric is gets decided in Ziffr: its figure is \"count\", \"count:<question>\", \"avg:<question>\", \"sum:<question>\", \"min:<question>\", \"max:<question>\" or \"share:<question>=<answer>\", with the question as its header written in small letters with hyphens (\"Satisfaction score\" is satisfaction-score). Each answer counts in the period of its Timestamp, or of the period column you name in the Settings.",
}, (w, x, y) => {
  pickNode(w, x, y, { figures: FORMS_FIGURES });
  // A sheet with no response yet answers with nothing: let the flow go on so that it ends quietly instead of stopping unseen.
  const read = w.add("Read the form answers", "n8n-nodes-base.googleSheets", {
    resource: "sheet", operation: "read",
    documentId: { __rl: true, value: "={{ $('Settings').first().json.spreadsheetId }}", mode: "id" },
    sheetName: { __rl: true, value: "={{ ($('Settings').first().json.sheetName || '').startsWith('REPLACE-WITH') || !$('Settings').first().json.sheetName ? 'Form Responses 1' : $('Settings').first().json.sheetName }}", mode: "name" },
    options: {},
  }, x + 220, y, 4.5, { credentials: { googleSheetsOAuth2Api: { name: "Google Sheets account" } } });
  read.alwaysOutputData = true;
  return ["Pick periods", "Read the form answers"];
});

// ---- Any system (spec 0043): the Ziffr half only, with yellow notes on the canvas that say what each part is for ----
const ANY = {
  key: "any", id: "any", usesFeedSchedule: true, system: "any", label: "Any system", file: "any-feed.json", guide: "any-feed.md",
  reads: "Whatever you put in: read your own system with its n8n node and hand over plain rows, a metric (the Metric's slug), a value and, if you like, the period's first day. Everything on the Ziffr side is done for you.",
  needs: "An n8n node or credential that can read your system, read only.",
};
const ANY_READ_ME = `Any system to Ziffr: values

What it does: on a schedule it asks Ziffr which periods already hold a value, takes the rows your system hands over, checks them, sends them to a Feed with a stable key, waits and tries again when Ziffr is down, and fails the run with the reason when a value is refused.

Four things to do:
1. Fill in the Settings node.
2. Put your system in: replace the node "Put your system here" with your own nodes, ending in plain rows.
3. The Feed Key, unless the file holds it already: add a Header Auth credential (name Authorization, value Bearer <your Feed Key>) on every step that calls Ziffr.
4. Press Execute workflow once, then turn on the schedule (newer n8n: Publish). Until your nodes hand over a row, the run fails and says so, and nothing is sent.

Only if you switch on Something changed: it needs a second login, Ziffr change call, that you make yourself. The note How it updates says what goes in it. On the schedule alone, leave it.

What it never does: hold your system's login for Ziffr, or send anything but rows (a metric, a value and a period).`;
const anyFeed = () => {
  const w = feedFlow({
    ...ANY, readMe: ANY_READ_ME, readNoteTitle: "Put your system here", readNoteText: "Put your system here\n\nReplace this node with your own nodes. Read only, and keep your system's login in an n8n credential, never in a node.\nThe node Figures after them must hand over plain rows: metric (the Metric's slug), value (a number) and, if you like, period (the period's first day, YYYY-MM-DD; without it the row is for the current period). At most 500 rows. Nothing else is sent.", fillIn: "the Metric slug",
    settings: [["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ["metric", "REPLACE-WITH-THE-METRIC-SLUG"]],
    figures: code("any-figures"),
  }, (w, x, y) => {
    w.add("Put your system here", "n8n-nodes-base.noOp", {}, x, y, 1);
    return ["Put your system here"];
  });
  return w;
};

/** The Attio template sends figures of the quarter that is running, as they stand now, to a Feed set to State (spec 0110): every run sends them again. */
const DAILY_AT_6 = { name: "Every day at 6", rule: { interval: [{ triggerAtHour: 6 }] }, when: "every day at 6 (change the hour in this node), and a minute or so after a change in Attio when you set up the webhook" };
const ATTIO_FIGURES = ["pipeline", "commit", "worst", "best", "closedWon", "closedLost", "nextPipeline", "nextCommit", "nextWorst", "nextBest", "yearWon", "yearLost",
  "closedWonCommit", "pipelineDeals", "commitDeals", "nextPipelineDeals", "nextCommitDeals", "closedWonDeals", "closedLostDeals", "yearWonDeals", "yearLostDeals",
  "closedWonCycleAvg", "closedWonCycleMedian", "closedLostCycleAvg", "closedLostCycleMedian", "yearWonCycleAvg", "yearWonCycleMedian", "yearLostCycleAvg", "yearLostCycleMedian"];
const ATTIO_SLUGS = {
  pipeline: "REPLACE-WITH-THE-PIPELINE-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  commit: "REPLACE-WITH-THE-COMMIT-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  worst: "REPLACE-WITH-THE-WORST-CASE-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  best: "REPLACE-WITH-THE-BEST-CASE-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  closedWon: "REPLACE-WITH-THE-CLOSED-WON-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  closedLost: "REPLACE-WITH-THE-CLOSED-LOST-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  nextPipeline: "REPLACE-WITH-THE-NEXT-QUARTER-PIPELINE-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  nextCommit: "REPLACE-WITH-THE-NEXT-QUARTER-COMMIT-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  nextWorst: "REPLACE-WITH-THE-NEXT-QUARTER-WORST-CASE-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  nextBest: "REPLACE-WITH-THE-NEXT-QUARTER-BEST-CASE-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  yearWon: "REPLACE-WITH-THE-YEARLY-WON-THIS-YEAR-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  yearLost: "REPLACE-WITH-THE-YEARLY-LOST-THIS-YEAR-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  closedWonCommit: "REPLACE-WITH-THE-WON-FROM-COMMIT-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  pipelineDeals: "REPLACE-WITH-THE-NUMBER-OF-PIPELINE-DEALS-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  commitDeals: "REPLACE-WITH-THE-NUMBER-OF-COMMITTED-DEALS-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  nextPipelineDeals: "REPLACE-WITH-THE-NUMBER-OF-NEXT-QUARTER-PIPELINE-DEALS-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  nextCommitDeals: "REPLACE-WITH-THE-NUMBER-OF-NEXT-QUARTER-COMMITTED-DEALS-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  closedWonDeals: "REPLACE-WITH-THE-NUMBER-OF-DEALS-WON-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  closedLostDeals: "REPLACE-WITH-THE-NUMBER-OF-DEALS-LOST-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  yearWonDeals: "REPLACE-WITH-THE-YEARLY-NUMBER-OF-DEALS-WON-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  yearLostDeals: "REPLACE-WITH-THE-YEARLY-NUMBER-OF-DEALS-LOST-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  closedWonCycleAvg: "REPLACE-WITH-THE-AVERAGE-SALES-CYCLE-DAYS-WON-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  closedWonCycleMedian: "REPLACE-WITH-THE-MEDIAN-SALES-CYCLE-DAYS-WON-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  closedLostCycleAvg: "REPLACE-WITH-THE-AVERAGE-SALES-CYCLE-DAYS-LOST-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  closedLostCycleMedian: "REPLACE-WITH-THE-MEDIAN-SALES-CYCLE-DAYS-LOST-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  yearWonCycleAvg: "REPLACE-WITH-THE-YEARLY-AVERAGE-SALES-CYCLE-DAYS-WON-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  yearWonCycleMedian: "REPLACE-WITH-THE-YEARLY-MEDIAN-SALES-CYCLE-DAYS-WON-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  yearLostCycleAvg: "REPLACE-WITH-THE-YEARLY-AVERAGE-SALES-CYCLE-DAYS-LOST-METRIC-SLUG-OR-LEAVE-TO-SKIP",
  yearLostCycleMedian: "REPLACE-WITH-THE-YEARLY-MEDIAN-SALES-CYCLE-DAYS-LOST-METRIC-SLUG-OR-LEAVE-TO-SKIP",
};
const ATTIO_FORECAST = {
  id: "attio-forecast", system: "attio-forecast", crm: "Attio", label: "Attio forecast", file: "attio-forecast-feed.json", guide: "attio-forecast-feed.md", usesFeedSchedule: true,
  reads: "Deal values, read only, as they stand now for the quarter that is running: closed won and lost, pipeline, and if you like commit, worst case and best case (from the deal's own commit flag and worst-case and best-case values), won and lost this year, and the same four for next quarter, for the team and per salesperson. Each figure is a Metric of its own, quarterly (the year's yearly), and a Feed set to State keeps the latest figures, so how a quarter developed shows in the history. Which stage means won, lost or open is set in a node; deals in other currencies are converted with the rates of the European Central Bank.",
  needs: "An Attio API key that can read records and the object configuration, and nothing else, and a Feed set to State in Ziffr.",
  fillIn: "your home currency, your time zone, the date attribute of your deals if you have one and which Metric each figure is for", credLabel: "a Header Auth credential named \"Attio API Key\" (name Authorization, value Bearer <your Attio key>)", readNames: ["Read stages", "Read won deals", "Read lost deals", "Read open deals", "Read rates"],
  ownerHelp: "Attio's id of the deal owner",
  own: [["homeCurrency", "REPLACE-WITH-THE-HOME-CURRENCY-SUCH-AS-EUR"], ["closeDateAttribute", "REPLACE-WITH-THE-CLOSE-DATE-ATTRIBUTE-OR-LEAVE-EMPTY"], ["valueAttribute", "REPLACE-WITH-THE-VALUE-ATTRIBUTE-OR-LEAVE-TO-USE-value"], ["commitAttribute", "REPLACE-WITH-THE-COMMIT-CHECKBOX-ATTRIBUTE-OR-LEAVE-TO-SKIP"], ["commitTrueValues", "REPLACE-WITH-THE-WORDS-FOR-YES-OR-LEAVE-TO-USE-Yes,True"], ["createdDateAttribute", "REPLACE-WITH-THE-CREATED-ON-DATE-ATTRIBUTE-OR-LEAVE-TO-USE-THE-TIME-ATTIO-CREATED-THE-DEAL"], ["worstAttribute", "REPLACE-WITH-THE-WORST-CASE-VALUE-ATTRIBUTE-OR-LEAVE-TO-SKIP"], ["bestAttribute", "REPLACE-WITH-THE-BEST-CASE-VALUE-ATTRIBUTE-OR-LEAVE-TO-SKIP"], ["attioWebhookSecret", "REPLACE-WITH-THE-ATTIO-WEBHOOK-SECRET-OR-LEAVE-TO-SKIP-NEAR-TIME-UPDATES"], ["updateDelaySeconds", "REPLACE-WITH-SECONDS-TO-WAIT-AFTER-A-CHANGE-OR-LEAVE-TO-USE-60"]],
  extraNote: "Which figure a Metric is can be decided in Ziffr: its figure is the name of a figure below (for example pipeline, or closedWon:owner=<Attio member id> for one salesperson), and this template fills it; the slugs in Settings and the lines of Owners still work and win. The schedule comes from the Feed when you download this file from Ziffr; the daily run at 6 is only the one in the file you import by hand. The Feed must be set to State (Settings, Feeds in Ziffr): every run sends the figures as they stand now and replaces the earlier ones. Salespeople with Metrics of their own go in the node \"Owners\". The webhook \"Attio update\" runs the same work a minute or so after a change to a deal in Attio (see the guide); the daily run is the safety net.",
  check: `const home = String(s.homeCurrency ?? '').trim();
if (!/^[A-Za-z]{3}$/.test(home)) throw new Error('Settings: homeCurrency is the three letters of the currency your Metrics are in, such as EUR.');
const closeAttr = String(s.closeDateAttribute ?? '').trim().replace(/^REPLACE-WITH-[\s\S]*/, '');
if (closeAttr !== '' && !/^[a-z0-9_]{1,60}$/.test(closeAttr)) throw new Error('Settings: closeDateAttribute is the slug of a date attribute of your deals (lower case letters, digits and underscores), or empty.');
`,
};
const ATTIO_CREDENTIAL = ["generic", "httpHeaderAuth", "Attio API Key"];
/** Reads can be retried: Attio answers 429 with Retry-After when more than 100 reads a second are asked, and nothing is changed by asking again. */
const attioRetry = (n) => Object.assign(n, { retryOnFail: true, maxTries: 4, waitBetweenTries: 5000 });
/** Every page of the deals in some stages: 500 a page, up to 100 pages; the Figures node fails if the last page is still full. */
function attioDeals(w, name, stages, x, y) {
  // The question holds the dates too: Attio only returns deals closing in the span the figures need (this Fiscal Year up to today for won and lost,
  // this and next quarter for open ones), a day wider each side because the Figures node checks every deal against the exact span (an instant attribute, a time zone).
  // Without a close date attribute in the Settings, every deal of the stages is read. A deal with no close date is not asked for, so it never counts as before only by its stage time.
  const span = stages === "open" ? ["quarterFirst", "nextLast"] : ["yearFirst", "today"];
  const n = w.http(name, "POST", "https://api.attio.com/v2/objects/deals/records/query", ATTIO_CREDENTIAL, x, y, {
    // An empty list of stages (no lost stage named) asks for one deal that the Figures ignore: an empty $or is not a question Attio answers.
    body: `={{ (() => { const st = $('Stages').first().json.stages.${stages}; if (!st.length) return JSON.stringify({ limit: 1, offset: 0 }); const c = String($('Settings').first().json.closeDateAttribute ?? '').trim(); const p = $('Period').first().json; const day = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); const f = [{ $or: st.map((t) => ({ stage: t })) }]; if (/^[a-z0-9_]{1,60}$/.test(c)) f.push({ [c]: { $gte: day(p.${span[0]}, -1) } }, { [c]: { $lte: day(p.${span[1]}, 1) } }); return JSON.stringify({ filter: f.length > 1 ? { $and: f } : f[0], limit: 500, offset: 0 }); })() }}`,
  });
  n.parameters.options = { pagination: { pagination: { paginationMode: "updateAParameterInEachRequest", parameters: { parameters: [{ type: "body", name: "offset", value: "={{ $pageCount * 500 }}" }] }, paginationCompleteWhen: "other", completeExpression: "={{ $response.body.data.length < 500 }}", limitPagesFetched: true, maxRequests: 100, requestInterval: 100 } } };
  return attioRetry(n);
}
/** The second way in: Attio's webhook. It answers 200 at once (Attio waits 5 seconds), checks the signature, waits, then joins the regular path. */
function attioWebhook(w) {
  w.add("Attio update", "n8n-nodes-base.webhook", { httpMethod: "POST", path: "attio-REPLACE-WITH-A-LONG-RANDOM-STRING", responseMode: "onReceived", options: { rawBody: true } }, 0, 560, 2, { webhookId: nid(w.key, "webhookId") });
  w.add("Is scheduled run", "n8n-nodes-base.if", { conditions: { options: { caseSensitive: true, leftValue: "", typeValidation: "strict" }, conditions: [{ id: nid(w.key, "isScheduled"), leftValue: "={{ $json.headers === undefined }}", rightValue: "", operator: { type: "boolean", operation: "true", singleValue: true } }], combinator: "and" }, options: {} }, 440, 300, 2.2);
  w.code("Verify Attio event", code("attio-verify"), 440, 560);
  attioRetry(w.http("Read Deals object", "GET", "https://api.attio.com/v2/objects/deals", ATTIO_CREDENTIAL, 660, 560));
  w.code("Pick Deals events", code("attio-pick"), 880, 560);
  w.add("Wait for more changes", "n8n-nodes-base.wait", { resume: "timeInterval", amount: "={{ $json.waitSeconds }}", unit: "seconds" }, 1100, 560, 1.1, { webhookId: nid(w.key, "waitId") });
  w.code("Release the lock", code("attio-release"), 0, 0);
  w.conn.Settings = { main: [] };
  w.link("Attio update", "Settings");
  w.link("Settings", "Is scheduled run");
  w.link("Is scheduled run", "What is filled", 0);
  w.link("Is scheduled run", "Verify Attio event", 1);
  for (const [a, b] of [["Verify Attio event", "Read Deals object"], ["Read Deals object", "Pick Deals events"], ["Pick Deals events", "Wait for more changes"], ["Wait for more changes", "What is filled"]]) w.link(a, b);
  const last = w.nodes.find((n) => n.name === "Check the answers");
  const release = w.nodes.find((n) => n.name === "Release the lock");
  release.position = [last.position[0] + 220, last.position[1]];
  w.link("Check the answers", "Release the lock");
}
/** "Check stages" starts the three deal reads at once; each ends in its own input of "Deals read" (the chain of feedFlow ran Check stages into it directly). */
function attioFanOut(w) {
  const reads = ["Read won deals", "Read lost deals", "Read open deals"];
  w.conn["Check stages"] = { main: [reads.map((node) => ({ node, type: "main", index: 0 }))] };
  reads.forEach((r, i) => { w.conn[r] = { main: [[{ node: "Deals read", type: "main", index: i }]] }; });
}
const attioForecast = () => {
  const s = ATTIO_FORECAST;
  const figures = fill(code("attio-figures"), { READ: code("attio-read").trimEnd() });
  return feedFlow({ ...s, key: s.id, pagedReader: true, figures, schedule: DAILY_AT_6, sendPast: true, extend: (w) => { attioFanOut(w); attioWebhook(w); sayTrigger(w, "Attio update"); },
    settings: [["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ...s.own, ["timeZone", "REPLACE-WITH-YOUR-TIME-ZONE-SUCH-AS-Europe/Berlin"], ...ATTIO_FIGURES.map((f) => [`${f}Metric`, ATTIO_SLUGS[f]])],
  }, (w, x, y) => {
    w.code("Owners", code("attio-owners"), x, y);
    w.code("Period", fill(code("attio-period"), { CHECK: s.check }), x + 220, y);
    w.code("Stages", code("attio-stages"), x + 440, y);
    attioRetry(w.http("Read stages", "GET", "https://api.attio.com/v2/objects/deals/attributes/stage/statuses", ATTIO_CREDENTIAL, x + 660, y, { query: [["show_archived", "true"]] }));
    w.code("Check stages", code("attio-check-stages"), x + 880, y);
    // The three reads of the deals run side by side (fanOut below), each paging on its own, and "Deals read" waits for all three: the time of the slowest, not of the three added up.
    attioDeals(w, "Read won deals", "won", x + 1100, y - 200);
    attioDeals(w, "Read lost deals", "lost", x + 1100, y);
    attioDeals(w, "Read open deals", "open", x + 1100, y + 200);
    w.add("Deals read", "n8n-nodes-base.merge", { numberInputs: 3 }, x + 1320, y, 3);
    w.code("Currencies", fill(code("attio-currencies"), { READ: code("attio-read").trimEnd() }), x + 1540, y);
    // The rates of the day, from the European Central Bank through Frankfurter: free, no key; only currency codes are sent.
    const rates = w.http("Read rates", "GET", "https://api.frankfurter.dev/v1/latest", ["none"], x + 1980, y, { query: [["base", "={{ $('Currencies').first().json.base }}"], ["symbols", "={{ $('Currencies').first().json.symbols }}"]] });
    attioRetry(rates).onError = "continueRegularOutput"; // not needed when every deal is in the home currency; the sums say what is missing when it is
    return ["Owners", "Period", "Stages", "Read stages", "Check stages", "Deals read", "Currencies", "Read rates"];
  });
};


/** The shared period helper (helpers/periods.js), the text every period-aware Code node starts with. */
const PERIODS_HELPER = helpers("periods");
/** The Settings every flow on the period helper carries (spec 0130): the time zone "ended" is counted in, the closing window and how many earlier empty periods to take. */
const PERIOD_SETTINGS = [["timeZone", "UTC"], ["closingDays", "2"], ["lookback", "1"]];
/** The paged reader of the Feed's Metrics: `GET /api/v1/feed`, every page of 100, each with its slug, period, current, filled and figure. Returns the node's name. */
function feedReader(w, x, y) {
  const read = w.http("What is filled", "GET", FEED_BASE, FEED_CRED, x, y, { query: [["limit", "100"]] });
  // The Feed answers a cursor in metrics.next; the next request sends it back, and the last page has none.
  // The last page has no cursor, and a refused key has no `metrics` at all: that ends the paging instead of failing it (askFeed keeps the refusal as an item).
  read.parameters.options = { pagination: { pagination: { paginationMode: "updateAParameterInEachRequest", parameters: { parameters: [{ type: "qs", name: "cursor", value: "={{ $response.body.metrics.next }}" }] }, paginationCompleteWhen: "other", completeExpression: "={{ !($response.body.metrics && $response.body.metrics.next) }}", limitPagesFetched: true, maxRequests: 50 } } };
  askFeed(read);
  return read.name;
}
/** The "Pick periods" node alone (jobs for the ended, still empty periods, and the skips with their reasons). `figures` is the template's table; `fallback` the old slug settings as data, or `fallbackCode` as an expression of the node (it may read the Settings: `s`). */
function pickNode(w, x, y, { figures = {}, fallback = {}, fallbackCode = null } = {}) {
  w.code("Pick periods", fill(code("feed-pick"), { REFUSAL, PERIODS: PERIODS_HELPER, FIGURES: JSON.stringify(figures), FALLBACK: fallbackCode ?? JSON.stringify(fallback) }), x, y);
  return "Pick periods";
}
/** The nodes every flow on the period helper starts with: the paged reader and "Pick periods". */
function periodNodes(w, x, y, opts = {}) {
  const reader = feedReader(w, x, y);
  return [reader, pickNode(w, x + 220, y, opts)];
}
/** The closing node: the run's report, which fails a run that sent nothing and skipped nothing with a reason. */
function reportNode(w, x, y) { return w.code("Run report", fill(code("feed-report"), { PERIODS: PERIODS_HELPER }), x, y).name; }
/** A small workflow made only to test the helper (never written to docs/automations): the settings, the paged reader, "Pick periods" and the report. */
export function periodTestFlow() {
  const w = new WF("period-test", "Period helper test");
  w.add("Every day at 6", "n8n-nodes-base.scheduleTrigger", { rule: DAILY_AT_6_RULE }, 0, 300, 1.2);
  w.timezone = "UTC";
  w.settings([["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ...PERIOD_SETTINGS], 220, 300);
  const [reader, pick] = periodNodes(w, 440, 300, { figures: { closed: { kind: "range", keys: { owner: "^[0-9]+$" } }, pipeline: { kind: "snapshot" } } });
  const report = reportNode(w, 880, 300);
  const chain = ["Every day at 6", "Settings", reader, pick, report];
  for (let i = 0; i + 1 < chain.length; i++) w.link(chain[i], chain[i + 1]);
  return w;
}
const DAILY_AT_6_RULE = { interval: [{ triggerAtHour: 6 }] };
/** The files kept next to the generator (never in docs/automations): the fixture flow the period test builds on. */
export function generateFixtures() { return { "fixtures/period-test-flow.json": JSON.stringify(periodTestFlow().file(), null, 2) + "\n" }; }

// ---- ServiceNow (service desk numbers): counts and ServiceNow's own average from the Aggregate API, read only ----

// The ServiceNow login is sent to the address of the Settings, so only a service-now.com one is taken: checked in the node
// "Questions", which says what is wrong, and again in the address of the read, for a read run on its own or rewired.
const SERVICENOW_ADDRESS = String.raw`/^https:\/\/[A-Za-z0-9-]+\.service-now\.com\/?$/`;
const SERVICENOW_INSTANCE = "$('Settings').first().json.instanceUrl.trim()";
const SERVICENOW_CHECK = `// The ServiceNow login is sent to this address, so only a service-now.com one is taken.
if (!${SERVICENOW_ADDRESS}.test(String(s.instanceUrl ?? '').trim())) throw new Error('Settings: instanceUrl is your ServiceNow address, such as https://yourcompany.service-now.com.');
`;
const SERVICENOW = {
  id: "servicenow", system: "servicenow", label: "ServiceNow", file: "servicenow-feed.json", guide: "servicenow-feed.md", usesFeedSchedule: true,
  reads: "Service desk counts, read only: incidents opened, resolved and open now, high-priority ones, resolution SLAs met and breached, average resolution time, requested items opened and closed and changes closed, for everyone or one assignment group, for any ended period of a Metric: day, week, month, quarter or year.",
  needs: "A ServiceNow user of its own that may read incidents, requested items, changes and task SLAs and change nothing, with its time zone set to GMT, and an OAuth client credentials registration for it.",
  fillIn: "your ServiceNow address and your time zone", credLabel: "an OAuth2 API credential with the grant type Client Credentials, named \"ServiceNow OAuth2\"", readNames: ["Read totals"],
};
/** The figures this template reads: the table "Pick periods" checks a Metric's figure text against. The text is data: only these names, and an assignment group as the 32 characters of a sys_id, get any further. */
const SERVICENOW_GROUP = "^[0-9a-f]{32}$";
const SERVICENOW_FIGURES = Object.fromEntries([
  "incidents-opened", "incidents-resolved", "incidents-open", "incidents-open-high", "resolve-hours", "sla-met", "sla-breached", "requests-opened", "requests-closed", "changes-closed",
].map((name) => [name, { kind: name.startsWith("incidents-open") && name !== "incidents-opened" ? "snapshot" : "range", keys: { group: SERVICENOW_GROUP } }]));
// The sign-in is OAuth client credentials (n8n's general OAuth2 credential; its ServiceNow credential knows only the grant a person has to
// renew by hand): n8n asks for a new access token by itself, so a flow that runs unattended keeps signing in.
/** One Aggregate API question for each item "Questions" hands over. Redirects are not followed, so the login stays on the address checked. Reads can be retried: nothing is changed by asking again. */
const servicenowRead = (w, x, y) => {
  const n = w.http("Read totals", "GET", `={{ ${SERVICENOW_ADDRESS}.test(${SERVICENOW_INSTANCE}) ? ${SERVICENOW_INSTANCE}.replace(/\\/+$/, '') : '' }}/api/now/stats/{{ $json.path }}`, ["generic", "oAuth2Api", "ServiceNow OAuth2"], x, y, { headers: [["Accept", "application/json"]] });
  n.parameters.options = { redirect: { redirect: { followRedirects: false } }, timeout: 60000 };
  return Object.assign(n, { retryOnFail: true, maxTries: 4, waitBetweenTries: 5000 });
};
const servicenowFeed = () => feedFlow({
  ...SERVICENOW, key: SERVICENOW.id, pagedReader: true,
  figures: fill(code("servicenow-figures"), { PERIODS: PERIODS_HELPER }),
  settings: [["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ["instanceUrl", "https://REPLACE-WITH-YOUR-INSTANCE.service-now.com"], ["timeZone", "REPLACE-WITH-YOUR-TIME-ZONE-SUCH-AS-Europe/Berlin"], ...PERIOD_SETTINGS.filter(([name]) => name !== "timeZone")],
  extraNote: "Not tried against a real ServiceNow instance yet. Set the time zone of the ServiceNow user to GMT. Which figure a Metric is gets decided in Ziffr, in the Metric's figure: \"incidents-opened\", \"incidents-resolved\", \"incidents-open\", \"incidents-open-high\", \"resolve-hours\", \"sla-met\", \"sla-breached\", \"requests-opened\", \"requests-closed\" or \"changes-closed\", for one assignment group with \":group=<sys_id>\" behind it. The flow runs every day and fills only a period that has ended and still has no value. Open incidents are what is open when the flow runs; after the closing days they are filed with a note that says so.",
}, (w, x, y) => {
  pickNode(w, x, y, { figures: SERVICENOW_FIGURES });
  w.code("Questions", fill(code("servicenow-questions"), { CHECK: SERVICENOW_CHECK.trimEnd() }), x + 220, y);
  // "Read totals" runs once for each question "Questions" hands over; "Figures" matches answer and question by their order.
  servicenowRead(w, x + 440, y);
  return ["Pick periods", "Questions", "Read totals"];
});

// ---- Zendesk (support numbers): Zendesk's own ticket counts from GET /api/v2/search/count, and for the hours to the first reply
// the tickets with their metric sets from GET /api/v2/search, read only ----

// The Zendesk access token is sent to the address of the Settings, so only a zendesk.com one is taken: checked in the node "Questions",
// which says what is wrong, and again in the address of the read, for a read run on its own or rewired.
const ZENDESK_ADDRESS = String.raw`/^https:\/\/[A-Za-z0-9-]+\.zendesk\.com\/?$/`;
const ZENDESK_INSTANCE = "$('Settings').first().json.instanceUrl.trim()";
const ZENDESK_CHECK = `// The Zendesk access token is sent to this address, so only a zendesk.com one is taken.
if (!${ZENDESK_ADDRESS}.test(String(s.instanceUrl ?? '').trim())) throw new Error('Settings: instanceUrl is your Zendesk address, such as https://yourcompany.zendesk.com.');
`;
const ZENDESK = {
  id: "zendesk", system: "zendesk", label: "Zendesk", file: "zendesk-feed.json", guide: "zendesk-feed.md", usesFeedSchedule: true,
  reads: "Support numbers, read only: tickets opened and solved, open now, high or urgent ones open now, tickets rated good and bad, and the average hours to the first reply, for everyone or one group, for any ended period of a Metric: day, week, month, quarter or year.",
  needs: "A Zendesk admin account used for this, and an OAuth client (confidential) made by it, with the scope read.",
  fillIn: "your Zendesk address and your time zone", credLabel: "an OAuth2 API credential with the grant type Client Credentials and the scope read, named \"Zendesk OAuth2\"", readNames: ["Read totals", "Read first replies"],
};
/** The figures this template reads: the table "Pick periods" checks a Metric's figure text against. The text is data: only these names, and a group as an id of digits, get any further. */
const ZENDESK_FIGURES = Object.fromEntries([
  "tickets-opened", "tickets-solved", "tickets-open", "tickets-open-high", "satisfaction-good", "satisfaction-bad", "first-reply-hours",
].map((name) => [name, { kind: name === "tickets-open" || name === "tickets-open-high" ? "snapshot" : "range", keys: { group: "^[0-9]{1,18}$" } }]));
/** One search count for each item "Questions" hands over, a few at a time (search has a rate limit of its own). Redirects are not followed, so the token stays on the address checked. */
const zendeskRead = (w, x, y) => {
  const n = w.http("Read totals", "GET", `={{ ${ZENDESK_ADDRESS}.test(${ZENDESK_INSTANCE}) ? ${ZENDESK_INSTANCE}.replace(/\\/+$/, '') + '/api/v2/search/count' : '' }}`, ["generic", "oAuth2Api", "Zendesk OAuth2"], x, y, { query: [["query", "={{ $json.query }}"]], headers: [["Accept", "application/json"]] });
  n.parameters.options = { redirect: { redirect: { followRedirects: false } }, timeout: 60000, batching: { batch: { batchSize: 5, batchInterval: 3000 } } };
  return Object.assign(n, { retryOnFail: true, maxTries: 5, waitBetweenTries: 5000 });
};
/** One page of 100 found tickets, with their metric sets, for each item "Reply pages" hands over. The address is built here, never taken from an answer. */
const zendeskReplies = (w, x, y) => {
  const n = w.http("Read first replies", "GET", `={{ ${ZENDESK_ADDRESS}.test(${ZENDESK_INSTANCE}) ? ${ZENDESK_INSTANCE}.replace(/\\/+$/, '') + '/api/v2/search' : '' }}`, ["generic", "oAuth2Api", "Zendesk OAuth2"], x, y, { query: [["query", "={{ $json.query }}"], ["include", "tickets(metric_sets)"], ["sort_by", "created_at"], ["sort_order", "asc"], ["per_page", "100"], ["page", "={{ $json.page }}"]], headers: [["Accept", "application/json"]] });
  n.parameters.options = { redirect: { redirect: { followRedirects: false } }, timeout: 60000, batching: { batch: { batchSize: 5, batchInterval: 3000 } } };
  return Object.assign(n, { retryOnFail: true, maxTries: 5, waitBetweenTries: 5000 });
};
const zendeskFeed = () => feedFlow({
  ...ZENDESK, key: ZENDESK.id, pagedReader: true,
  figures: fill(code("zendesk-figures"), { PERIODS: PERIODS_HELPER }),
  settings: [["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ["instanceUrl", "https://REPLACE-WITH-YOUR-SUBDOMAIN.zendesk.com"], ["timeZone", "REPLACE-WITH-YOUR-TIME-ZONE-SUCH-AS-Europe/Berlin"], ...PERIOD_SETTINGS.filter(([name]) => name !== "timeZone")],
  extraNote: "Not tried against a real Zendesk account yet. Which figure a Metric is gets decided in Ziffr, in the Metric's figure: \"tickets-opened\", \"tickets-solved\", \"tickets-open\", \"tickets-open-high\", \"satisfaction-good\", \"satisfaction-bad\" or \"first-reply-hours\", for one group with \":group=<id>\" behind it. \"first-reply-hours\" needs a Feed that updates as state and a Metric whose value is the average of all values. The flow runs every day and fills only a period that has ended and still has no value. Open tickets are what is open when the flow runs; after the closing days they are filed with a note that says so.",
}, (w, x, y) => {
  pickNode(w, x, y, { figures: ZENDESK_FIGURES });
  w.code("Questions", fill(code("zendesk-questions"), { CHECK: ZENDESK_CHECK.trimEnd() }), x + 220, y);
  // "Read totals" runs once for each question "Questions" hands over; "Figures" matches answer and question by their order.
  zendeskRead(w, x + 440, y);
  w.code("Reply pages", code("zendesk-reply-pages"), x + 660, y);
  zendeskReplies(w, x + 880, y);
  return ["Pick periods", "Questions", "Read totals", "Reply pages", "Read first replies"];
});

// ---- NetSuite (finance numbers): NetSuite's own sums and counts from SuiteQL over REST, read only ----

// The NetSuite login is sent to the address of the Settings, so only a netsuite.com one is taken: checked in the node "Sign-in claims",
// which says what is wrong, and again in the addresses of the two requests, for a node run on its own or rewired.
const NETSUITE_ADDRESS = String.raw`/^https:\/\/[A-Za-z0-9-]+\.suitetalk\.api\.netsuite\.com\/?$/`;
const NETSUITE_INSTANCE = "$('Settings').first().json.instanceUrl.trim()";
const netsuiteUrl = (path) => `={{ ${NETSUITE_ADDRESS}.test(${NETSUITE_INSTANCE}) ? ${NETSUITE_INSTANCE}.replace(/\\/+$/, '') + '${path}' : '' }}`;
const NETSUITE = {
  id: "netsuite", system: "netsuite", label: "NetSuite", file: "netsuite-feed.json", guide: "netsuite-feed.md", usesFeedSchedule: true,
  reads: "Finance numbers, read only: revenue, expenses, sales orders and their value, open and overdue receivables, open payables, cash in bank and new customers, for the whole account or one subsidiary, for any ended period of a Metric: day, week, month, quarter or year.",
  needs: "A NetSuite integration record with the client credentials grant, mapped with a certificate to a user and a role that may only view these records.",
};
/** The figures this template reads: the table "Pick periods" checks a Metric's figure text against. The text is data: only these names, and a subsidiary as an internal id of digits, get any further. */
const NETSUITE_FIGURES = Object.fromEntries([
  "revenue", "expenses", "sales-orders", "sales-orders-value", "receivables-open", "receivables-overdue", "payables-open", "cash-in-bank", "new-customers",
].map((name) => [name, { kind: name === "receivables-overdue" ? "snapshot" : "range", keys: { subsidiary: "^[1-9][0-9]{0,9}$" } }]));
// The sign-in is OAuth 2.0 client credentials: a request signed with a certificate key, no refresh token to run out. n8n's general JWT
// credential holds the private key and the JWT node signs with it, so the key is never in the workflow. (Token-based authentication
// would need a realm n8n's OAuth1 credential does not have, and Oracle ends new integrations with it in 2027.1.)
/** The request options of both NetSuite requests: no redirect, so the sign-in stays on the address checked, and a time limit. */
const netsuiteOptions = () => ({ redirect: { redirect: { followRedirects: false } }, timeout: 120000 });
/** Both requests only read (a token, a query), so asking again is safe. */
const netsuiteRetry = { retryOnFail: true, maxTries: 4, waitBetweenTries: 5000 };
const netsuiteReads = (w, x, y) => {
  pickNode(w, x, y, { figures: NETSUITE_FIGURES });
  w.code("Sign-in claims", fill(code("netsuite-claims"), { ADDRESS: NETSUITE_ADDRESS }), x + 220, y);
  w.add("Sign the claims", "n8n-nodes-base.jwt", { operation: "sign", useJson: true, claimsJson: "={{ JSON.stringify($json.claims) }}", headerClaims: "={{ JSON.stringify({ typ: 'JWT', kid: $json.certificateId }) }}", options: { algorithm: "PS256" } }, x + 440, y, 1, { credentials: { jwtAuth: { name: "NetSuite certificate key" } } });
  const token = w.http("Get access token", "POST", netsuiteUrl("/services/rest/auth/oauth2/v1/token"), ["none"], x + 660, y);
  Object.assign(token.parameters, { sendBody: true, contentType: "form-urlencoded", bodyParameters: { parameters: [{ name: "grant_type", value: "client_credentials" }, { name: "client_assertion_type", value: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer" }, { name: "client_assertion", value: "={{ $json.token }}" }] }, options: netsuiteOptions() });
  Object.assign(token, netsuiteRetry);
  // For "oneWorld: no" only, "Figures" reads these two: nothing may show a second subsidiary. A "no such record" answer is not a failure.
  const count = (name, q, nx) => {
    const n = w.http(name, "POST", netsuiteUrl("/services/rest/query/v1/suiteql"), ["none"], nx, y, { headers: [["Authorization", "={{ 'Bearer ' + $('Get access token').first().json.access_token }}"], ["Prefer", "transient"]], body: JSON.stringify({ q }) });
    n.parameters.options = { ...netsuiteOptions(), response: { response: { fullResponse: true, neverError: true } } };
    Object.assign(n, netsuiteRetry);
  };
  count("Count subsidiaries", "SELECT COUNT(*) AS n FROM Subsidiary", x + 880);
  count("Count line subsidiaries", "SELECT COUNT(DISTINCT subsidiary) AS n FROM TransactionLine", x + 1100);
  w.code("Questions", code("netsuite-questions"), x + 1320, y);
  // "Read totals" runs once for each question "Questions" hands over; "Figures" matches answer and question by their order.
  const read = w.http("Read totals", "POST", netsuiteUrl("/services/rest/query/v1/suiteql"), ["none"], x + 1540, y, { headers: [["Authorization", "={{ 'Bearer ' + $('Get access token').first().json.access_token }}"], ["Prefer", "transient"]], body: "={{ JSON.stringify({ q: $json.q }) }}" });
  read.parameters.options = netsuiteOptions();
  Object.assign(read, netsuiteRetry);
  return ["Pick periods", "Sign-in claims", "Sign the claims", "Get access token", "Count subsidiaries", "Count line subsidiaries", "Questions", "Read totals"];
};
const netsuiteFeed = () => feedFlow({
  ...NETSUITE, key: NETSUITE.id, pagedReader: true,
  figures: fill(code("netsuite-figures"), { PERIODS: PERIODS_HELPER }),
  settings: [["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ["instanceUrl", "https://REPLACE-WITH-YOUR-ACCOUNT-ID.suitetalk.api.netsuite.com"], ["clientId", "REPLACE-WITH-THE-CLIENT-ID"], ["certificateId", "REPLACE-WITH-THE-CERTIFICATE-ID"], ["oneWorld", "yes"], ["accountingBook", "1"], ["timeZone", "REPLACE-WITH-YOUR-TIME-ZONE-SUCH-AS-Europe/Berlin"], ...PERIOD_SETTINGS.filter(([name]) => name !== "timeZone")],
  readMe: "NetSuite to Ziffr: values\n\nNot tried against a real NetSuite account yet.\n\n1. Fill in the Settings node: your Ziffr address, your NetSuite REST address, the client ID, the certificate ID, oneWorld (yes if the account has subsidiaries) and your time zone.\n2. Add the credentials: a JWT Auth credential named \"NetSuite certificate key\" (Key Type PEM Key, your private key) on Sign the claims, and, unless the file holds your Feed Key already, a Header Auth credential named \"Ziffr Feed Key\" (name Authorization, value Bearer <your Feed Key>) on every step that calls Ziffr. For a file downloaded in Ziffr, its note Start here says what is left.\n3. In Ziffr, set each Metric's figure to one of: revenue, expenses, sales-orders, sales-orders-value, receivables-open, receivables-overdue, payables-open, cash-in-bank, new-customers, with \":subsidiary=<id>\" behind it for one subsidiary.\n4. Press Execute workflow once, then activate: it runs every day at 9 (UTC) and fills only an ended period that has no value.\n\nRenew the certificate before it ends (at most 2 years). Details: docs/automations/netsuite-feed.md",
  readNoteText: "What it reads\n\nSigns in with the certificate, then asks NetSuite for sums and counts only (SuiteQL, read only). No transaction, name or customer is read.",
  extraNote: "Not tried against a real NetSuite account yet.",
}, netsuiteReads);

// ---- Zuora (subscription numbers): Zuora's own counts and sums from Data Query, read only ----

// The Zuora login is sent to the address of the Settings, so only one of Zuora's REST hosts is taken: checked in the node "Questions",
// which says what is wrong, and again in the addresses of the two requests, for a node run on its own or rewired.
const ZUORA_ADDRESS = String.raw`/^https:\/\/rest(\.test|\.sandbox\.na|\.apisandbox|\.na|\.test\.eu|\.sandbox\.eu|\.eu|\.test\.ap|\.ap)?\.zuora\.com\/?$/`;
const ZUORA_HOST = "$('Settings').first().json.baseUrl.trim()";
const zuoraUrl = (path, tail = "") => `={{ ${ZUORA_ADDRESS}.test(${ZUORA_HOST}) ? ${ZUORA_HOST}.replace(/\\/+$/, '') + '${path}'${tail} : '' }}`;
const ZUORA_CHECK = `// The Zuora login is sent to this address, so only one of Zuora's REST hosts is taken.
if (!${ZUORA_ADDRESS}.test(String(s.baseUrl ?? '').trim())) throw new Error('Settings: baseUrl is the REST address of your Zuora environment, such as https://rest.eu.zuora.com.');`;
const ZUORA = {
  id: "zuora", system: "zuora", label: "Zuora", file: "zuora-feed.json", guide: "zuora-feed.md", usesFeedSchedule: true,
  reads: "Subscription numbers, read only: MRR, active, new and cancelled subscriptions, amount invoiced, payments collected and overdue receivables, for all currencies or one, for any ended period of a Metric: day, week, month, quarter or year.",
  needs: "A Zuora user of its own that may run Data Query and change nothing, and an OAuth client for it.",
};
/** The figures this template reads: the table "Pick periods" checks a Metric's figure text against. The text is data: only these names, and a currency as three letters, get any further. */
const ZUORA_FIGURES = Object.fromEntries([
  "mrr", "active-subscriptions", "new-subscriptions", "cancelled-subscriptions", "amount-invoiced", "payments-collected", "receivables-overdue",
].map((name) => [name, { kind: ["mrr", "active-subscriptions", "receivables-overdue"].includes(name) ? "snapshot" : "range", keys: { currency: "^[a-z]{3}$" } }]));
// The sign-in is OAuth client credentials (n8n's general OAuth2 credential): n8n asks for a new access token by itself, and the client
// secret stays in the credential.
/** One request to Zuora with the login. Redirects are not followed, so the login stays on the address checked. Reads can be retried: a query changes nothing. */
const zuoraRequest = (w, name, method, url, x, y, extra) => {
  const n = w.http(name, method, url, ["generic", "oAuth2Api", "Zuora OAuth2"], x, y, extra);
  n.parameters.options = { redirect: { redirect: { followRedirects: false } }, timeout: 60000 };
  return Object.assign(n, { retryOnFail: true, maxTries: 4, waitBetweenTries: 5000 });
};
const zuoraReads = (w, x, y) => {
  pickNode(w, x, y, { figures: ZUORA_FIGURES });
  w.code("Questions", fill(code("zuora-questions"), { CHECK: ZUORA_CHECK }), x + 220, y);
  zuoraRequest(w, "Submit query", "POST", zuoraUrl("/query/jobs"), x + 440, y, { body: "={{ JSON.stringify({ query: $json.q, compression: 'NONE', output: { target: 'S3' }, outputFormat: 'JSON', sourceData: 'LIVE' }) }}" });
  w.add("Wait for Zuora", "n8n-nodes-base.wait", { resume: "timeInterval", amount: 15, unit: "seconds" }, x + 660, y, 1.1, { webhookId: nid(w.key, "queryWaitId") });
  zuoraRequest(w, "Check jobs", "GET", zuoraUrl("/query/jobs/", " + encodeURIComponent($json.data.id)"), x + 880, y);
  w.code("Job status", code("zuora-status"), x + 1100, y);
  w.add("All jobs done?", "n8n-nodes-base.if", { conditions: { options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 2 }, conditions: [{ id: nid(w.key, "doneId"), leftValue: "={{ $json.done }}", rightValue: "", operator: { type: "boolean", operation: "true", singleValue: true } }], combinator: "and" }, options: {} }, x + 1320, y, 2.2);
  // The signed address of the answer file, on Amazon S3: no login goes there.
  const read = w.http("Read totals", "GET", "={{ /^https:\\/\\/[a-z0-9.-]+\\.amazonaws\\.com\\//i.test($json.url) ? $json.url : '' }}", ["none"], x + 1540, y);
  read.parameters.options = { redirect: { redirect: { followRedirects: false } }, response: { response: { responseFormat: "text" } }, timeout: 120000 };
  Object.assign(read, { retryOnFail: true, maxTries: 4, waitBetweenTries: 5000 });
  w.link("All jobs done?", "Wait for Zuora", 1);
  return ["Pick periods", "Questions", "Submit query", "Wait for Zuora", "Check jobs", "Job status", "All jobs done?", "Read totals"];
};
const zuoraFeed = () => feedFlow({
  ...ZUORA, key: ZUORA.id, pagedReader: true,
  figures: fill(code("zuora-figures"), { PERIODS: PERIODS_HELPER }),
  settings: [["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ["baseUrl", "https://REPLACE-WITH-YOUR-ZUORA-REST-HOST"], ["currencyFrom", "account"], ["creditMemos", "yes"], ["timeZone", "REPLACE-WITH-YOUR-TIME-ZONE-SUCH-AS-Europe/Berlin"], ...PERIOD_SETTINGS.filter(([name]) => name !== "timeZone")],
  figureNote: "What the money figures mean\n\n- MRR is after discounts (as in the SaaS metrics Pack).\n- Amount invoiced is posted invoices less posted credit memos.\n- Refunds are not taken off payments collected.\n- Tax is included in amounts invoiced, collected and overdue.\n\nPut the same words in the Metric's description, so everyone reads the number the same way.\n\nWithout Invoice Settlement set creditMemos to no.",
  readMe: "Zuora to Ziffr: values\n\nNot tried against a real Zuora tenant yet.\n\n1. Fill in the Settings node: your Ziffr address, your Zuora REST address and your time zone.\n2. Add the credentials: an OAuth2 API credential named \"Zuora OAuth2\" (grant type Client Credentials, Authentication Body, access token URL <your Zuora REST address>/oauth/token) on Submit query and Check jobs, and, unless the file holds your Feed Key already, a Header Auth credential named \"Ziffr Feed Key\" (name Authorization, value Bearer <your Feed Key>) on every step that calls Ziffr. For a file downloaded in Ziffr, its note Start here says what is left.\n3. In Ziffr, set each Metric's figure to one of: mrr, active-subscriptions, new-subscriptions, cancelled-subscriptions, amount-invoiced, payments-collected, receivables-overdue, with \":currency=eur\" behind it for one currency.\n4. Press Execute workflow once, then activate: it runs every day at 9 (UTC) and fills only an ended period that has no value.\n\nDetails: docs/automations/zuora-feed.md",
  readNoteText: "What it reads\n\nAsks Zuora Data Query for counts and sums only (read only). A query runs as a job: the flow waits and looks again until it is done. No record, name or customer is read.",
  extraNote: "Not tried against a real Zuora tenant yet.",
}, zuoraReads);

const FEED_TEMPLATES = [SHEETS, EXCEL, NOTION, STRIPE, SHOPIFY, HUBSPOT, BIGQUERY, SNOWFLAKE, AIRTABLE, HUBSPOT_FORECAST, SALESFORCE_FORECAST, PIPEDRIVE_FORECAST, ATTIO_FORECAST, ZOHO_FORECAST, SERVICENOW, ZENDESK, NETSUITE, ZUORA, FORMS, ANY];

/** The group a person finds each template under in the picker (apps/web `components/template-picker.tsx` lists the groups). */
const GROUPS = {
  "google-sheets": "Spreadsheets and tables", excel: "Spreadsheets and tables", airtable: "Spreadsheets and tables", notion: "Spreadsheets and tables", "google-forms": "Spreadsheets and tables",
  hubspot: "CRM", "hubspot-forecast": "CRM", "salesforce-forecast": "CRM", "pipedrive-forecast": "CRM", "attio-forecast": "CRM", "zoho-forecast": "CRM",
  stripe: "Shop and billing", shopify: "Shop and billing", zuora: "Shop and billing",
  servicenow: "Service desk", zendesk: "Service desk",
  netsuite: "Accounting and ERP",
  bigquery: "Data warehouse", snowflake: "Data warehouse",
  any: "Anything else",
};

/** Fetching a Scheduled Export when it is ready (spec 0132): verify, list the runs with an `exports:read` key, fetch and check each file. */
function exportsFrom() {
  const w = new WF("exports-from", "Fetch a Ziffr Scheduled Export");
  w.note("Fetch a Ziffr Scheduled Export\n\n1. Fill in the Settings node: your Ziffr address, the Webhook's signing secret and the id of the Scheduled Export (in Ziffr, open the export; the id is under Fetching with a program).\n2. Make an Access Key that may only fetch this Scheduled Export and add it to the two HTTP Request nodes as a Header Auth credential (name Authorization; the value is the word Bearer, a space and the key).\n3. Replace the Webhook path with a long random string, activate the workflow and put its production URL into the Webhook in Ziffr (events: export.ready, export.failed). Choose that Webhook on the Scheduled Export.\n4. Put your own step after Your step.\n\n" + BY_KEY + " Details: docs/automations/exports.md", 380);
  w.copy(BASE.hook, 0, 360);
  w.settings([["ziffrUrl", "https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS"], ["secret", "REPLACE-WITH-THE-WEBHOOK-SECRET"], ["exportId", "REPLACE-WITH-THE-SCHEDULED-EXPORT-ID"], START_FIELD], 220, 360);
  w.code("Verify and filter", fill(code("export-verify"), { HMAC }), 440, 360);
  w.copy(BASE.answer, 660, 360);
  const is = (name, value, x, y) => w.add(name, "n8n-nodes-base.if", { conditions: { options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 2 }, conditions: [{ id: nid(w.key, "is" + value), leftValue: "={{ $('Verify and filter').first().json.action }}", rightValue: value, operator: { type: "string", operation: "equals" } }], combinator: "and" }, options: {} }, x, y, 2.2);
  is("A run is ready?", "fetch", 880, 360);
  const key = ["generic", "httpHeaderAuth", "Ziffr export key"];
  w.http("List runs", "GET", "={{ String($('Settings').first().json.ziffrUrl).replace(/\\/+$/, '') }}/api/v1/exports/{{ encodeURIComponent($json.exportId) }}/runs", key, 1100, 260, { query: [["after", "={{ $json.after }}"]] });
  w.code("Files to fetch", code("export-files"), 1320, 260);
  w.http("Fetch file", "GET", "={{ $json.url }}", key, 1540, 260).parameters.options = { response: { response: { responseFormat: "file" } }, batching: { batch: { batchSize: 1, batchInterval: 500 } } };
  w.code("Check files", fill(code("export-check"), { HMAC }), 1760, 260);
  w.add("Your step: load the files", "n8n-nodes-base.noOp", {}, 1980, 260);
  is("A run failed?", "failed", 1100, 480);
  w.add("Your step: a run failed", "n8n-nodes-base.noOp", {}, 1320, 480);
  for (const [a, b, o] of [["Ziffr event", "Settings"], ["Settings", "Verify and filter"], ["Verify and filter", "Answer Ziffr"], ["Answer Ziffr", "A run is ready?"], ["A run is ready?", "List runs"], ["List runs", "Files to fetch"], ["Files to fetch", "Fetch file"], ["Fetch file", "Check files"], ["Check files", "Your step: load the files"], ["A run is ready?", "A run failed?", 1], ["A run failed?", "Your step: a run failed"]]) w.link(a, b, o ?? 0);
  return w;
}

export function generate() {
  const [todo, google, asana] = SYSTEMS_LIST;
  const all = {
    "microsoft-todo-from-ziffr.json": listFrom(todo), "microsoft-todo-to-ziffr.json": listTo(todo),
    "google-tasks-from-ziffr.json": listFrom(google), "google-tasks-to-ziffr.json": listTo(google),
    "asana-from-ziffr.json": asanaFrom(asana), "asana-to-ziffr.json": listTo(asana),
    "run-feed-again-from-ziffr.json": { file: runFeedAgain },
    "todoist-from-ziffr.json": todoistFrom(), "todoist-to-ziffr.json": todoistTo(),
    "planner-from-ziffr.json": plannerFrom(), "planner-to-ziffr.json": plannerTo(),
    "exports-from-ziffr.json": exportsFrom(),
  };
  const feeds = { "google-sheets-feed.json": sheetsFeed(), "excel-feed.json": excelFeed(), "notion-feed.json": notionFeed(), "stripe-feed.json": stripeFeed(), "shopify-feed.json": shopifyFeed(), "hubspot-feed.json": hubspotFeed(), "bigquery-feed.json": bigqueryFeed(), "snowflake-feed.json": snowflakeFeed(), "airtable-feed.json": airtableFeed(), "hubspot-forecast-feed.json": hubspotForecast(), "salesforce-forecast-feed.json": salesforceForecast(), "pipedrive-forecast-feed.json": pipedriveForecast(), "attio-forecast-feed.json": attioForecast(), "zoho-forecast-feed.json": zohoForecast(), "servicenow-feed.json": servicenowFeed(), "zendesk-feed.json": zendeskFeed(), "netsuite-feed.json": netsuiteFeed(), "zuora-feed.json": zuoraFeed(), "google-forms-feed.json": formsFeed(), "any-feed.json": anyFeed() };
  // "When something changes", for the Feed templates whose source can push (change.mjs).
  for (const t of FEED_TEMPLATES) addChangePath(feeds[t.file], t.id, nid);
  const folders = folderFlows((key, name) => new WF(key, name), nid);
  // Every flow can be started by a call (start.mjs); the "from Ziffr" ones already are, by their own webhook.
  for (const [file, w] of Object.entries({ ...all, ...feeds, ...folders })) if (!file.endsWith("-from-ziffr.json")) addStartTrigger(w, nid);
  const texts = Object.fromEntries(Object.entries({ ...all, ...feeds, ...folders }).map(([f, w]) => [f, JSON.stringify(w.file(), null, 2) + "\n"]));
  // First-run honesty (spec 0130, decision 6): each template carries the hash of its file as shipped and what it was tried
  // against for real (scripts/automation-templates/trials.json, the one place a trial is written).
  const { trials } = JSON.parse(readFileSync(new URL("trials.json", here), "utf8"));
  const hashOf = (text) => createHash("sha256").update(text).digest("hex").slice(0, 12);
  const index = {
    templates: FEED_TEMPLATES.map(({ id, label, file, guide, reads, needs, rows, usesFeedSchedule }) => ({ id, label, group: GROUPS[id], file, guide, reads, needs, ...(rows ? { rows } : {}), ...(usesFeedSchedule ? { usesFeedSchedule } : {}), hash: hashOf(texts[file]), tried: trials[`n8n/${id}`] ?? null })),
    // The templates that are no file in this folder: the Make blueprint a download starts from, and the Zapier copy blocks (no file, so no trial can be recorded for them yet).
    others: {
      "make/send-values": { hash: hashOf(JSON.stringify(makeFeedBlueprint({ siteUrl: "https://your-ziffr.example", metricSlugs: ["metric-slug"] }))), tried: trials["make/send-values"] ?? null },
      "zapier/custom-request": { hash: null, tried: null },
    },
  };
  return { ...texts, "feed-templates.json": JSON.stringify(index, null, 2) + "\n" };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = new URL("../../docs/automations/", import.meta.url);
  const check = process.argv.includes("--check");
  let bad = 0;
  for (const [file, text] of Object.entries(generate())) {
    let have = "";
    try { have = readFileSync(new URL(file, dir), "utf8"); } catch { /* missing */ }
    if (have === text) continue;
    if (check) { console.error(`docs/automations/${file} differs from the generator's output`); bad++; } else writeFileSync(new URL(file, dir), text);
  }
  for (const [file, text] of Object.entries(generateFixtures())) {
    let have = "";
    try { have = readFileSync(new URL(file, here), "utf8"); } catch { /* missing */ }
    if (have === text) continue;
    if (check) { console.error(`scripts/automation-templates/${file} differs from the generator's output`); bad++; } else writeFileSync(new URL(file, here), text);
  }
  if (bad) { console.error("Run: node scripts/automation-templates/generate.mjs"); process.exit(1); }
}
