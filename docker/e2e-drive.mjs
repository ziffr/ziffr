// The browser's part of the fresh-install test (docker/e2e-test.sh, ticket #1748; GLOSSARY: Installation). It does what a
// browser does and nothing lower where a person has a screen for it: it posts the same server actions the pages post
// (with the Next-Action header, found in the page's own scripts, and the cookies a browser keeps), follows the sign-in
// link from the mail, and reads pages as text. Only node's built-in fetch is used.
//
// Where it goes lower, it is a path that people and programs really use: a Metric and a Workflow are made with an Access
// Key through /api/v1 (as a program or an assistant makes them), a value is given through the form link in the email.
// Run by docker/e2e-test.sh, never by hand:  node docker/e2e-drive.mjs <command>  (settings in ZIFFR_E2E_* variables).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import net from "node:net";
import tls from "node:tls";

const SITE = (process.env.ZIFFR_E2E_SITE ?? "http://localhost").replace(/\/$/, "");
const MAIL = (process.env.ZIFFR_E2E_MAILPIT ?? "http://127.0.0.1:8025").replace(/\/$/, "");
const MAIL2 = (process.env.ZIFFR_E2E_MAILPIT2 ?? "http://127.0.0.1:8026").replace(/\/$/, "");
// The IMAP server of the test (GreenMail, docker/e2e-test.sh, spec 0083): the test puts mail into it over SMTP and looks into
// it over IMAP from the host (ports published on 127.0.0.1); the app reaches it as imap.e2e.test inside the compose network.
const IMAP_PORT = Number(process.env.ZIFFR_E2E_IMAP_PORT ?? 3993);
const SMTP_PORT = Number(process.env.ZIFFR_E2E_IMAP_SMTP_PORT ?? 3025);
const IMAP_CA = process.env.ZIFFR_E2E_IMAP_CA ?? "";
const IMAP_HOST = "imap.e2e.test";
const BOX_ADDRESS = "ziffr@e2e.test";
const BOX_USER = "ziffr";
const BOX_PASSWORD = "e2e-mailbox-password"; // gitleaks:allow (a made-up value of the test's own IMAP server)
const VOUCHING_SERVER = "mx.e2e.test";
const STATE_FILE = process.env.ZIFFR_E2E_STATE ?? "e2e-state.json";
const state = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, "utf8")) : {};
const save = () => writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), { mode: 0o600 });
/** A step that broke: the command exits 1 and the shell script prints the container logs. */
class Broke extends Error {}
const must = (ok, what) => { if (!ok) throw new Broke(what); };
const say = (s) => console.log(`     ${s}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- A browser's cookies ---------------------------------------------------------------------------------------------
const jar = new Map(Object.entries(state.cookies ?? {}));
const cookieHeader = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
function keepCookies(res) {
  for (const line of res.headers.getSetCookie?.() ?? []) {
    const [pair, ...attrs] = line.split(";");
    const i = pair.indexOf("=");
    const name = pair.slice(0, i).trim();
    const value = pair.slice(i + 1).trim();
    const gone = value === "" || attrs.some((a) => /^\s*max-age=0\s*$/i.test(a));
    if (gone) jar.delete(name); else jar.set(name, value);
  }
  state.cookies = Object.fromEntries(jar);
}
/** A request as the browser sends it, redirects followed by hand so every cookie on the way is kept. */
async function browse(path, init = {}, hops = 8) {
  const url = path.startsWith("http") ? path : `${SITE}${path}`;
  const res = await fetch(url, { ...init, redirect: "manual", headers: { cookie: cookieHeader(), "user-agent": "ziffr-e2e", ...(init.headers ?? {}) } });
  keepCookies(res);
  const to = res.headers.get("location");
  if (to && res.status >= 300 && res.status < 400 && hops > 0 && init.follow !== false) return browse(new URL(to, url).href, { method: "GET" }, hops - 1);
  return res;
}
const text = (html) => html.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ");
async function page(path) {
  const res = await browse(path);
  const html = await res.text();
  return { status: res.status, url: res.url, html, text: text(html) };
}

// --- Server actions, as a page posts them -----------------------------------------------------------------------------
const ids = new Map(); // action name -> id, read from the scripts the pages load
async function learnActions(path) {
  const { html } = await page(path);
  const chunks = new Set([...html.matchAll(/\/_next\/static\/[^"'\\\s]+\.js/g)].map((m) => m[0]));
  for (const c of chunks) {
    const js = await (await fetch(`${SITE}${c}`)).text();
    for (const m of js.matchAll(/createServerReference\)?\(\s*"([0-9a-f]{40,})"[^)]*?"([A-Za-z0-9_$]+)"\s*\)/g)) ids.set(m[2], m[1]);
  }
}
/** Posts the server action `name`, as imported by the page `from`, with `args`; answers what the page would get back. */
async function action(from, name, args, { multipart = false } = {}) {
  if (!ids.has(name)) await learnActions(from);
  must(ids.has(name), `the page ${from} does not load the action ${name} (the app's scripts changed shape?)`);
  const headers = { "next-action": ids.get(name), accept: "text/x-component", origin: SITE };
  let body;
  if (multipart) {
    // How React sends [code, previousState, FormData]: the arguments as JSON, the form's fields as "_1_<name>" (React 19: "_", the form's id, "_", the name).
    body = new FormData();
    // The fields first, the root last, as React does: the server builds the form from the parts that came before the root.
    for (const [k, v] of Object.entries(args[1])) body.append(`_1_${k}`, v);
    body.append("0", JSON.stringify([args[0], null, "$K1"]));
  } else {
    body = JSON.stringify(args);
    headers["content-type"] = "text/plain;charset=UTF-8";
  }
  const res = await browse(from, { method: "POST", headers, body, follow: false });
  const raw = await res.text();
  must(res.status < 500, `the action ${name} answered ${res.status}: ${raw.slice(0, 300)}`);
  const redirect = res.headers.get("x-action-redirect");
  // The flight answer: lines "<n>:<json>"; the result is line 1 (line 0 is the page tree).
  const line = raw.split("\n").find((l) => /^1:/.test(l));
  let value;
  try { value = line ? JSON.parse(line.slice(2)) : undefined; } catch { value = line?.slice(2); }
  return { status: res.status, value, redirect, raw };
}

// --- The mail ---------------------------------------------------------------------------------------------------------
async function mailTo(box, address, { subject, wait = 60 } = {}) {
  for (let i = 0; i < wait; i++) {
    const found = await (await fetch(`${box}/api/v1/search?query=${encodeURIComponent(`to:${address}${subject ? ` subject:"${subject}"` : ""}`)}`)).json();
    const first = found.messages?.[0];
    if (first) {
      const m = await (await fetch(`${box}/api/v1/message/${first.ID}`)).json();
      return { subject: m.Subject, replyTo: (m.ReplyTo ?? []).map((r) => r.Address), text: `${m.Text ?? ""}\n${m.HTML ?? ""}`.replace(/&amp;/g, "&") };
    }
    await sleep(1000);
  }
  return null;
}
const wipe = (box) => fetch(`${box}/api/v1/messages`, { method: "DELETE" });

/** Signs in as `address` the way a person does: asks for the link on the login page, opens it from the mail, lands in a session. */
async function signIn(address) {
  jar.clear();
  await wipe(MAIL);
  const sent = await action("/login", "sendSignInLink", [address, "/"]);
  must(sent.value === undefined || sent.value === null || !sent.value.error, `the login page refused the address: ${JSON.stringify(sent.value)}`);
  const mail = await mailTo(MAIL, address);
  must(mail, `no sign-in email for ${address} reached Mailpit within a minute`);
  const link = mail.text.match(new RegExp(`${SITE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/auth/v1/verify[^\\s"'<>]*`))?.[0];
  must(link, "the sign-in email holds no link to this Installation");
  const landed = await page(link);
  must(landed.status === 200 && !landed.url.includes("/login"), `the sign-in link did not end in a session (ended at ${landed.url}, ${landed.status})`);
  const home = await page("/");
  must(home.status === 200 && !home.url.includes("/login"), `signed in, but the app still sends this browser to ${home.url}`);
  return home;
}

const api = async (method, path, body, key = state.key) => {
  const res = await fetch(`${SITE}/api/v1${path}`, { method, headers: { authorization: `Bearer ${key}`, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const raw = await res.text();
  let json; try { json = JSON.parse(raw); } catch { json = raw; }
  return { status: res.status, json };
};
const today = () => new Date().toISOString().slice(0, 10);
const inAYear = () => new Date(Date.now() + 300 * 86400_000).toISOString().slice(0, 10);

// --- Steps ------------------------------------------------------------------------------------------------------------
/** The Workspace, an Access Key and the Metric with its Workflow, as far as both the upgrade step and step 4 need. */
async function makeWorkspaceAndKey({ previousRelease = false } = {}) {
  const answers = { name: "E2E Test Company", timeZone: "UTC" };
  let made = await action("/first-steps", "makeWorkspace", [answers]);
  // Releases up to 0.31.0 also ask who will use Ziffr; later ones refuse the field (spec 0093). Only the previous release
  // may ask: this image asking for it is a failure.
  if (previousRelease && made.value?.error === "Say who will use Ziffr.") made = await action("/first-steps", "makeWorkspace", [{ ...answers, who: "team" }]);
  must(made.value && !made.value.error, `making the Workspace was refused: ${JSON.stringify(made.value)}`);
  const key = await action("/settings/keys", "createKey", [{ name: "e2e", scopes: ["metrics:read", "metrics:write", "metrics:edit", "values:submit", "workflows:write", "people:write"], expiresOn: inAYear() }]);
  const secret = typeof key.value === "string" ? key.value : key.value?.secret ?? key.value?.value;
  must(typeof secret === "string" && secret.length > 20, `making an Access Key failed: ${JSON.stringify(key.value)}`);
  state.key = secret;
  save();
}

async function claimAndSignIn() {
  state.admin = `admin-${Date.now()}@example.test`;
  say(`signing in as ${state.admin}`);
  await signIn(state.admin);
  const claim = await action("/installation", "claimInstallation", [process.env.ZIFFR_E2E_SETUP_CODE ?? ""]);
  must(claim.value && !claim.value.error, `the setup code from the server log was refused: ${JSON.stringify(claim.value)}`);
  const health = await page("/installation/health");
  must(health.status === 200 && /Background jobs/.test(health.text), `after claiming, the Health page does not open for the Installation Admin (${health.status} at ${health.url}; claim answered ${JSON.stringify(claim.value)} ${claim.raw.slice(0, 200)}; page says: ${health.text.slice(0, 200)})`);
  say("claimed with the setup code; Health opens");
  save();
}

async function mailSettings() {
  const save2 = (url) => action("/installation/connections", "saveInstallationSettings", ["mail", { ZIFFR_SMTP_URL: url, ZIFFR_MAIL_FROM: "Ziffr E2E <ziffr-e2e@example.test>" }]);
  const good = "smtp://ziffr:right-password@mail2:1025";
  let r = await save2(good);
  must(r.value && !r.value.error, `saving the mail server on the settings page was refused: ${JSON.stringify(r.value)}`);
  await wipe(MAIL); await wipe(MAIL2);
  r = await action("/installation/connections", "sendTestEmail", []);
  must(r.value && !r.value.error, `the settings page's test email failed with a good mail server: ${JSON.stringify(r.value)}`);
  const arrived = await mailTo(MAIL2, state.admin, { subject: "Ziffr: test email" });
  must(arrived, "the test email did not arrive at the mail server set on the settings page (mail2)");
  const stray = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent("subject:\"Ziffr: test email\"")}`)).json();
  must((stray.messages ?? []).length === 0, "the test email also went to the default Mailpit: the saved mail server was not the one used");
  say("test email arrived at the mail server saved on the page, not at the default");
  // Broken the two ways an operator breaks it. A wrong password is accepted on save and named by the test email; a host
  // that does not exist is refused on save itself, in plain words (the settings page checks the name before keeping it).
  r = await save2("smtp://ziffr:wrong-password@mail2:1025");
  must(r.value && !r.value.error, `saving the mail server with a wrong password was refused: ${JSON.stringify(r.value)}`);
  r = await action("/installation/connections", "sendTestEmail", []);
  must(typeof r.value?.error === "string" && r.value.error.startsWith("The mail server refused the login."), `with a wrong password, the settings page should say "The mail server refused the login." but said ${JSON.stringify(r.value)}`);
  say('wrong password: the settings page says "The mail server refused the login."');
  r = await save2("smtp://ziffr:right-password@mail-that-is-not-there:1025");
  must(r.value?.error === "That mail server's name could not be found. Check its spelling.", `a wrong host should be refused on save with "That mail server's name could not be found. Check its spelling." but gave ${JSON.stringify(r.value)}`);
  say('wrong host: saving is refused with "That mail server\'s name could not be found. Check its spelling."');
  r = await save2(good);
  must(r.value && !r.value.error, "putting the good mail server back was refused");
}

async function firstUse() {
  await makeWorkspaceAndKey();
  // The person who will be asked for a value: a Contact with an address (Mailpit only; never a real one).
  state.submitter = `submitter-${Date.now()}@example.test`;
  let r = await api("POST", "/people", { name: "Sam Submitter", email: state.submitter });
  must(r.status === 201, `adding the Contact failed: ${r.status} ${JSON.stringify(r.json)}`);
  const contact = r.json.id;
  // Due without waiting for the hour: a person sets "Workflows run at" on the Workspace settings page (the Workspace's
  // clock); hour 0 has always come. The Workflow has no Asking Schedule of its own, so the Workspace's daily run asks.
  const clock = await action("/settings/workspace", "setWorkspaceClock", [{ timeZone: "UTC", runHour: 0, weekStart: 1 }]);
  must(clock.value && !clock.value.error, `setting the Workspace's run hour on the settings page failed: ${JSON.stringify(clock.value)}`);
  r = await api("POST", "/workflows", { name: "Daily ask", steps: [{ type: "remind", days_before: 1 }] });
  must(r.status === 201, `making the Workflow failed: ${r.status} ${JSON.stringify(r.json)}`);
  await wipe(MAIL2);
  // Values only through the form link, and only from the Contact.
  r = await api("POST", "/metrics", { name: "E2E Orders", period: "day", sources: ["web_form"], submitters: [contact], workflow: "Daily ask", unit: "orders" });
  must(r.status === 201, `making the Metric failed: ${r.status} ${JSON.stringify(r.json)}`);
  state.slug = r.json.slug;
  // What creating the Metric did about its first Prompt (who was asked, by which way, with what result), kept for the dump
  // that step 4 prints when no Prompt email arrives.
  state.firstAsk = { submitters: r.json.submitters, asked: r.json.asked };
  say(`creating the Metric asked: ${JSON.stringify(state.firstAsk)}`);
  // A second Metric that takes values through the API only, and whose Submitters are not the key's creator.
  r = await api("POST", "/metrics", { name: "E2E Api Only", period: "day", sources: ["api"] });
  must(r.status === 201, `making the second Metric failed: ${r.status} ${JSON.stringify(r.json)}`);
  state.slugApi = r.json.slug;
  // A third Metric for the replies by email (step 4b): its own Contact, so its Prompt email is its own, and "mail" among its
  // Sources, so a reply by email may record a value.
  state.replier = `replier-${Date.now()}@example.test`;
  r = await api("POST", "/people", { name: "Riley Replier", email: state.replier });
  must(r.status === 201, `adding the second Contact failed: ${r.status} ${JSON.stringify(r.json)}`);
  r = await api("POST", "/metrics", { name: "E2E Mail Replies", period: "day", sources: ["web_form", "mail"], submitters: [r.json.id], workflow: "Daily ask", unit: "orders" });
  must(r.status === 201, `making the Metric for replies failed: ${r.status} ${JSON.stringify(r.json)}`);
  state.slugMail = r.json.slug;
  save();
  say("made the Workspace, a Workflow and three Metrics");
}

/** Whether the Prompt email is at the mail server yet, within a few seconds: exit 0 if so, 3 if not (the shell then runs the
 * deliveries job again and asks again, instead of one long wait on a single send). */
async function promptArrived() {
  const mail = await mailTo(MAIL2, state.submitter, { wait: 8 });
  if (!mail) process.exit(3);
}

/** When no Prompt email came: what the mail servers hold, what creating the Metric answered, and what the app says of the
 * Metric, the Workflow and the jobs, so the next failure explains itself. Only the test's own made-up data; no keys. */
async function dumpPromptState() {
  const out = (s) => console.error(`     [dump] ${s}`);
  const safe = async (name, f) => { try { await f(); } catch (e) { out(`${name}: could not be read (${e instanceof Error ? e.message : e})`); } };
  out(`submitter ${state.submitter}; Metric ${state.slug}; the clock now ${new Date().toISOString()}`);
  out(`creating the Metric answered: ${JSON.stringify(state.firstAsk)}`);
  for (const [name, box] of [["default mail server", MAIL], ["mail server saved on the settings page", MAIL2]]) {
    await safe(name, async () => {
      const all = await (await fetch(`${box}/api/v1/messages?limit=50`)).json();
      out(`${name}: ${all.total ?? all.messages?.length ?? 0} messages`);
      for (const m of all.messages ?? []) out(`  ${m.Created} to ${(m.To ?? []).map((t) => t.Address).join(",")} subject "${m.Subject}"`);
    });
  }
  await safe("Metric", async () => { const r = await api("GET", `/metrics/${state.slug}`); out(`Metric ${r.status}: ${JSON.stringify(r.json).slice(0, 600)}`); });
  await safe("Workflows", async () => { const r = await api("GET", "/workflows"); out(`Workflows ${r.status}: ${JSON.stringify(r.json).slice(0, 600)}`); });
  await safe("Schedule", async () => { const r = await api("GET", "/schedule"); out(`Schedule ${r.status}: ${JSON.stringify(r.json).slice(0, 600)}`); });
  await safe("Workspace", async () => { const r = await api("GET", "/workspace"); out(`Workspace ${r.status}: ${JSON.stringify(r.json).slice(0, 400)}`); });
  await safe("Health", async () => {
    const h = await page("/installation/health");
    out(`Health ${h.status}: ${h.text.replace(/\s+/g, " ").slice(0, 1500)}`);
  });
  await safe("Outbox", async () => {
    const o = await page("/settings/outbox");
    out(`Outbox page ${o.status}: ${o.text.replace(/\s+/g, " ").slice(0, 800)}`);
  });
}

/** Called after the jobs ran (step 5): the Prompt, its link, the form, the value, and that the rules held. */
async function promptAndValue() {
  const mail = await mailTo(MAIL2, state.submitter, { wait: 90 });
  if (!mail) await dumpPromptState();
  must(mail, `no Prompt email for ${state.submitter} reached the mail server (after the jobs ran)`);
  say(`Prompt email arrived: "${mail.subject}"`);
  const code = mail.text.match(/\/submit\/(tk-[A-Za-z0-9_-]+)/)?.[1];
  must(code, "the Prompt email holds no form link");
  const form = await page(`/submit/${code}`);
  must(form.status === 200 && /E2E Orders/.test(form.text), `the form link does not open the form for the Metric (${form.status})`);
  say("the link opens the form");
  const sent = await action(`/submit/${code}`, "submitWebForm", [code, { value: "42" }], { multipart: true });
  must(sent.value?.ok === true, `submitting on the form was refused: ${JSON.stringify(sent.value)}`);
  const values = await api("GET", `/metrics/${state.slug}/observations`);
  must(values.status === 200 && values.json.items?.some((o) => o.value === 42), `the value 42 is not in the Metric after submitting: ${JSON.stringify(values.json)}`);
  say("submitting recorded 42");
  // Rules. The Source rule: the Metric takes web form values only, so a program may not send one.
  let r = await api("POST", `/metrics/${state.slug}/observations`, { value: 7 });
  must(r.status >= 400 && r.status < 500, `the Source rule did not hold: an API value for a web-form-only Metric was taken (${r.status})`);
  // The Submitter rule: the key's creator is not a Submitter of the API-only Metric.
  r = await api("POST", `/metrics/${state.slugApi}/observations`, { value: 7 });
  must(r.status >= 400 && r.status < 500, `the Submitter rule did not hold: a value from someone who is no Submitter was taken (${r.status})`);
  const after = await api("GET", `/metrics/${state.slug}/observations`);
  must(after.json.items?.length === 1, "a refused value was recorded anyway");
  say("Source and Submitter rules held (both refused with 4xx, nothing recorded)");
}

async function healthJobs() {
  const health = await page("/installation/health");
  must(health.status === 200, `Health did not open (${health.status})`);
  for (const job of ["Workflows: requests for values and reminders", "Sending messages", "Encrypting with Workspace Keys"]) {
    const i = health.text.indexOf(job);
    must(i >= 0, `Health does not list the job "${job}"`);
    const line = health.text.slice(i, i + 160);
    must(/Last recorded/.test(line) && !/Nothing recorded yet/.test(line), `Health says the job "${job}" never ran: ${line}`);
    say(`${job}: recorded`);
  }
}

/** After a restore or an upgrade: the session still signs in, the key still works, the Metric and its value are there. */
async function verify() {
  const home = await page("/");
  must(home.status === 200 && !home.url.includes("/login"), `the browser's session no longer works (it is sent to ${home.url})`);
  const metric = await api("GET", `/metrics/${state.slug}`);
  must(metric.status === 200, `the Metric ${state.slug} is gone or the key no longer works: ${metric.status}`);
  const values = await api("GET", `/metrics/${state.slug}/observations`);
  must(values.status === 200 && values.json.items?.some((o) => o.value === 42), "the value 42 is gone");
  say("session, key, Metric and its value are all there");
}

/** A person for the upgrade step: signed in, a Workspace, a key, a Metric with a value; as little as an old release can do. */
async function seedLight() {
  state.admin = `old-${Date.now()}@example.test`;
  await signIn(state.admin);
  await makeWorkspaceAndKey({ previousRelease: true });
  const r = await api("POST", "/metrics", { name: "E2E Orders", period: "day", submit: true });
  must(r.status === 201, `the previous release did not make a Metric: ${r.status} ${JSON.stringify(r.json)}`);
  state.slug = r.json.slug;
  const v = await api("POST", `/metrics/${state.slug}/observations`, { value: 42 });
  must(v.status === 201, `the previous release did not take a value: ${v.status} ${JSON.stringify(v.json)}`);
  save();
}

// --- The mailbox (spec 0083, ticket #1755) ---------------------------------------------------------------------------
const settingOk = (r, what) => must(r.value && !r.value.error, `${what}: ${JSON.stringify(r.value)}`);
const saveSmtp = (url) => action("/installation/connections", "saveInstallationSettings", ["mail", { ZIFFR_SMTP_URL: url, ZIFFR_MAIL_FROM: "Ziffr E2E <ziffr-e2e@example.test>" }]);

/** Step 3, after the mail: the mailbox on the settings page, a wrong password named in plain words, then the right one. No inbound
 * domain or secret is saved: a mailbox alone must put reply addresses on emails (#2193). GreenMail writes no Authentication-Results of its own, so the test's vouched-for message carries
 * one by VOUCHING_SERVER (as a real mail server's would); that name is confirmed to the app by ZIFFR_MAILBOX_AUTHSERV_ID in the
 * app container's environment (docker/e2e-test.sh), the only way a mailbox reply is vouched for without a confirmation on the page. */
async function mailboxSettings() {
  let r = await action("/installation/connections", "saveInstallationSettings", ["mailbox", { ZIFFR_MAILBOX_ADDRESS: BOX_ADDRESS, ZIFFR_MAILBOX_HOST: IMAP_HOST, ZIFFR_MAILBOX_PORT: "3993", ZIFFR_MAILBOX_USER: BOX_USER, ZIFFR_MAILBOX_PASSWORD: "wrong-password" }]);
  settingOk(r, "saving the mailbox on the settings page was refused");
  r = await action("/installation/connections", "receiveTestEmail", []);
  must(r.value?.error === "The mailbox did not accept the user or password.", `with a wrong mailbox password, Receive a test email should say "The mailbox did not accept the user or password." but said ${JSON.stringify(r.value)}`);
  say('wrong mailbox password: Receive a test email says "The mailbox did not accept the user or password."');
  r = await action("/installation/connections", "saveInstallationSettings", ["mailbox", { ZIFFR_MAILBOX_PASSWORD: BOX_PASSWORD }]);
  settingOk(r, "putting the right mailbox password back was refused");
}

/** Step 4b, first: Receive a test email, sent through the test's own SMTP port into the mailbox; its message is deleted again. */
async function receiveTest() {
  let r = await saveSmtp(`smtp://${IMAP_HOST}:3025`);
  settingOk(r, "pointing the mail server at the test's IMAP server was refused");
  r = await action("/installation/connections", "receiveTestEmail", []);
  const had = await boxState();
  const back = await saveSmtp("smtp://ziffr:right-password@mail2:1025");
  settingOk(back, "putting the good mail server back was refused");
  const said = typeof r.value === "string" ? r.value : r.value?.ok === true ? String(r.value.message ?? "") : "";
  must(said.startsWith("The test email arrived and was deleted."), `Receive a test email with a good mailbox failed: ${JSON.stringify(r.value)}; the mailbox then held ${JSON.stringify(had)}`);
  must(had.count === 0, `Receive a test email said it deleted its message, but the mailbox holds ${JSON.stringify(had)}`);
  say(`Receive a test email worked and left the mailbox empty (it said: ${said.slice(0, 160)})`);
}

/** A tiny IMAP client for looking: the number of messages in the INBOX and each one's flags. Read-only (EXAMINE). */
async function boxState() {
  const sock = tls.connect({ host: "127.0.0.1", port: IMAP_PORT, servername: IMAP_HOST, ca: IMAP_CA ? readFileSync(IMAP_CA) : undefined });
  let buf = "";
  sock.on("data", (d) => { buf += d.toString("utf8"); });
  sock.on("error", () => {});
  await new Promise((res, rej) => { sock.once("secureConnect", res); sock.once("error", rej); });
  let n = 0;
  const send = async (cmd) => {
    const tag = `a${++n}`;
    sock.write(`${tag} ${cmd}\r\n`);
    const done = new RegExp(`^${tag} (OK|NO|BAD)`, "m");
    for (let i = 0; i < 200 && !done.test(buf); i++) await sleep(50);
    const out = buf;
    buf = "";
    must(new RegExp(`^${tag} OK`, "m").test(out), `the test's IMAP server answered "${cmd.split(" ")[0]}" with: ${out.replace(/\s+/g, " ").slice(0, 200)}`);
    return out;
  };
  try {
    await send(`LOGIN ${BOX_USER} ${BOX_PASSWORD}`);
    const sel = await send("EXAMINE INBOX");
    const count = Number(/\* (\d+) EXISTS/.exec(sel)?.[1] ?? 0);
    const flags = [];
    if (count > 0) {
      const f = await send("FETCH 1:* (FLAGS)");
      for (const m of f.matchAll(/\* \d+ FETCH \(FLAGS \(([^)]*)\)/g)) flags.push(m[1]);
    }
    return { count, flags };
  } finally {
    sock.destroy();
  }
}

/** Puts a message into the test's IMAP server the way a mail server delivers one: SMTP to its port. */
async function smtpPut(rcpt, raw) {
  const sock = net.connect(SMTP_PORT, "127.0.0.1");
  let buf = "";
  sock.on("data", (d) => { buf += d.toString("utf8"); });
  sock.on("error", () => {});
  await new Promise((res, rej) => { sock.once("connect", res); sock.once("error", rej); });
  const want = async (code) => {
    for (let i = 0; i < 200; i++) {
      const lines = buf.split("\r\n").filter(Boolean);
      const last = lines[lines.length - 1];
      if (last && /^\d{3} /.test(last)) { buf = ""; must(last.startsWith(String(code)), `the test's SMTP server answered ${last} where ${code} was expected`); return; }
      await sleep(50);
    }
    must(false, `the test's SMTP server did not answer (waiting for ${code}; heard: ${buf.slice(0, 200)})`);
  };
  try {
    await want(220);
    sock.write("EHLO e2e.test\r\n"); await want(250);
    sock.write(`MAIL FROM:<${state.replier}>\r\n`); await want(250);
    sock.write(`RCPT TO:<${rcpt}>\r\n`); await want(250);
    sock.write("DATA\r\n"); await want(354);
    sock.write(`${raw.replace(/\r?\n/g, "\r\n")}\r\n.\r\n`); await want(250);
    sock.write("QUIT\r\n");
  } finally {
    sock.destroy();
  }
}

/** Step 4b, second: the Prompt email's reply address, kept for the messages that follow. */
async function replyAddress() {
  const mail = await mailTo(MAIL2, state.replier, { wait: 90 });
  must(mail, `no Prompt email for ${state.replier} (the Metric for replies) reached the mail server`);
  const to = mail.replyTo.find((a) => a && a.toLowerCase().endsWith("@e2e.test") && a.includes("+"));
  must(to, `the Prompt email for the Metric for replies has no reply address at the mailbox (Reply-To: ${JSON.stringify(mail.replyTo)}; subject "${mail.subject}")`);
  state.replyTo = to;
  save();
  say("the Prompt email's reply address is at the mailbox (name+token@e2e.test)");
}

const KINDS = {
  // A reply the mailbox's own server vouches for (it wrote the Authentication-Results above, as a real mail server does).
  vouched: () => ({ to: state.replyTo, body: "17", vouch: true }),
  // A message with no token: left alone.
  notoken: () => ({ to: BOX_ADDRESS, body: "Hello, this is not a reply.", vouch: false, subject: "Not a reply" }),
  // A reply nobody vouches for: held until the person confirms it.
  held: () => ({ to: state.replyTo, body: "18", vouch: false }),
};
async function repliesPut() {
  const k = KINDS[process.argv[3]];
  must(k, `unknown message kind ${process.argv[3]}`);
  const m = k();
  const id = `<e2e-${process.argv[3]}-${Date.now()}@example.test>`;
  const raw = [
    ...(m.vouch ? [`Authentication-Results: ${VOUCHING_SERVER}; dmarc=pass header.from=example.test`] : []),
    `From: Riley Replier <${state.replier}>`, `To: ${m.to}`, `Subject: ${m.subject ?? "Re: Your numbers"}`, `Message-ID: ${id}`, `Date: ${new Date().toUTCString()}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "", m.body,
  ].join("\n");
  await smtpPut(m.to, raw);
  say(`put a "${process.argv[3]}" message into the mailbox`);
}

async function mailValues() {
  const r = await api("GET", `/metrics/${state.slugMail}/observations`);
  return (r.json.items ?? []).map((o) => o.value);
}
async function dumpReplies(why) {
  const out = (s) => console.error(`     [dump] ${s}`);
  out(why);
  try { out(`mailbox: ${JSON.stringify(await boxState())}`); } catch (e) { out(`mailbox could not be read: ${e instanceof Error ? e.message : e}`); }
  try { out(`values of the Metric for replies: ${JSON.stringify(await mailValues())}`); } catch (e) { out(`values: ${e instanceof Error ? e.message : e}`); }
  try { const t = (await page("/installation/health")).text; const i = Math.max(t.search(/mailbox/i), 0); out(`Health (from "mailbox"): ${t.slice(i, i + 700)}`); } catch (e) { out(`Health: ${e instanceof Error ? e.message : e}`); }
}
/** Whether the mailbox and the Metric are as the kind says after the replies job ran: exit 3 (not yet), or with "final" 1 and a dump. */
async function repliesExpect() {
  const kind = process.argv[3];
  const box = await boxState();
  const values = await mailValues();
  const flagged = box.flags.filter((f) => /\\Flagged/i.test(f)).length;
  const problems = [];
  if (kind === "vouched") {
    if (box.count !== 0) problems.push(`the mailbox still holds ${box.count} message(s) (the vouched-for reply should be deleted once recorded)`);
    if (!values.includes(17)) problems.push(`the reply's value 17 is not recorded (the Metric has ${JSON.stringify(values)})`);
  } else if (kind === "notoken") {
    if (box.count !== 1) problems.push(`expected the message without a token to be left in the mailbox (1 message), found ${box.count}`);
    if (box.flags.some((f) => /\\(Flagged|Deleted)/i.test(f))) problems.push(`the message without a token was touched (flags ${JSON.stringify(box.flags)})`);
    if (values.length !== 1) problems.push(`something was recorded from a message without a token (${JSON.stringify(values)})`);
  } else if (kind === "held") {
    if (box.count !== 2) problems.push(`expected 2 messages (the one without a token, and the held reply), found ${box.count}`);
    if (flagged !== 1) problems.push(`expected the held reply to be flagged in the mailbox, flags are ${JSON.stringify(box.flags)}`);
    if (values.length !== 1 || values.includes(18)) problems.push(`the unconfirmed reply was recorded (${JSON.stringify(values)}); it should wait for the person to confirm`);
  }
  if (problems.length) {
    console.error(`     ${kind}: ${problems.join("; ")}`);
    if (process.argv[4] === "final") { await dumpReplies(`after the replies job, for "${kind}"`); process.exit(1); }
    process.exit(3);
  }
  say(`${kind}: ${kind === "vouched" ? "recorded, and the mailbox is empty afterwards" : kind === "notoken" ? "left alone in the mailbox" : "kept flagged in the mailbox and not recorded"}`);
}

const commands = { claim: claimAndSignIn, mail: mailSettings, "mailbox-settings": mailboxSettings, "receive-test": receiveTest, "reply-address": replyAddress, "replies-put": repliesPut, "replies-expect": repliesExpect, "first-use": firstUse, "prompt-and-value": promptAndValue, "prompt-arrived": promptArrived, "health-jobs": healthJobs, verify, "seed-light": seedLight, "sign-in-again": async () => { await signIn(state.admin); save(); } };
const run = commands[process.argv[2]];
if (!run) { console.error(`unknown command ${process.argv[2]}`); process.exit(2); }
try {
  await run();
  save();
} catch (e) {
  console.error(`     ${e instanceof Broke ? "" : "unexpected: "}${e instanceof Error ? e.message : e}`);
  process.exit(1);
}
