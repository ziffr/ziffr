// The developer stack's small jobs (ticket #3821; GLOSSARY: Automation), run by docker/dev-stack.sh inside the stack's own
// containers with `node -e "$(this file)" <job> …`, so it imports nothing and exports nothing. Nothing is logged: secrets
// come in on standard input and go out on standard output only to the script that asked.
//
//   key <n8n address> <owner email> <days|never>
//                                            standard input: the owner's password. Prints a new n8n API key.
//   own <name> <n8n url> <folder> <mark>     standard input: the helper's settings file. Prints that target's key, only when
//                                            the target is this stack's (below).
//   mark                                     standard input: a key. Prints its hash, which the stack keeps in its folder.
//   check <n8n address>                      standard input: a key. Prints "dead" when n8n turns it away (ended or
//                                            deleted), and nothing otherwise.
//   merge <name> <n8n url> <ziffr url> <workspace id> <folder> <mark>
//                                            standard input: a line with the key (may be empty), then the helper's
//                                            settings file (may be empty). Prints the new settings file.
//   drop <name> <n8n url> <folder> <mark>    standard input: the helper's settings file. Prints it without that target,
//                                            only when the target is this stack's; nothing otherwise.
//   flows <folder> <id start> <origin>       in the Automation container: imports the folder's flows, switched off and
//                                            open to MCP unless the file says not. A flow whose id is there already is
//                                            left as it is. The origin (the folder on this machine, empty for Ziffr's
//                                            own) keeps the ids made from file names apart.
//
// A target is this stack's when it is for its n8n and its key has the stack's mark. Ports, and so addresses, are reused
// by other stacks. A stack without a mark (set up by 0.55) is known by the settings' work folder.
(async () => {
  // Creating a key is n8n's own editor API, not its public one, so it holds for one version only. Moving compose.yml to
  // another n8n must try this against it first; docker/dev-stack.test.mjs keeps the two numbers the same.
  const N8N_VERSION = "3.7.6";
  const [job, ...args] = process.argv.slice(1);
  const input = () => new Promise((done) => { let text = ""; process.stdin.on("data", (d) => (text += d)).on("end", () => done(text)); });
  const fail = (words) => { process.stderr.write(words + "\n"); process.exit(1); };
  const hash = (text) => require("node:crypto").createHash("sha256").update(text).digest("hex");
  const mine = (settings, target, folder, mark) => (mark && target.n8nApiKey ? hash(target.n8nApiKey) === mark : settings.folder === folder);

  if (job === "key") {
    const [base, email, days] = args;
    if (!["30", "90", "365", "never"].includes(days)) fail("Choose 30, 90, 365 or never.");
    const password = (await input()).replace(/\r?\n$/, "");
    const version = process.env.ZIFFR_N8N_VERSION || require("/usr/local/lib/node_modules/n8n/package.json").version;
    if (version !== N8N_VERSION) fail(`This installer creates keys for n8n ${N8N_VERSION} only; this is ${version}.`);
    const call = async (path, cookie, body) => {
      const res = await fetch(`${base}/rest${path}`, { method: body ? "POST" : "GET", redirect: "error", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
      // n8n's answer may quote what was sent: only the status is told.
      if (!res.ok) fail(path === "/login" && res.status === 401 ? "n8n did not accept that password." : `n8n refused ${path} (${res.status}).`);
      return { res, data: (await res.json()).data };
    };
    const login = await call("/login", "", { emailOrLdapLoginId: email, password });
    const cookie = login.res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    // Workflows and credentials are all the stack helper touches. They are still full control of this n8n.
    const scopes = (await call("/api-keys/scopes", cookie)).data.filter((s) => /^(workflow|credential):/.test(s));
    const now = Math.floor(Date.now() / 1000);
    const made = await call("/api-keys", cookie, { label: `Ziffr stack helper ${new Date().toISOString().slice(0, 19)}`, expiresAt: days === "never" ? null : now + Number(days) * 86400, scopes });
    if (!/^[A-Za-z0-9._-]{20,}$/.test(made.data?.rawApiKey ?? "")) fail("n8n answered without a key.");
    process.stdout.write(made.data.rawApiKey);
    return;
  }

  if (job === "own") {
    const [name, n8nUrl, folder, mark] = args;
    let settings, target;
    try { settings = JSON.parse(await input()); target = settings.targets?.[name]; } catch { return; }
    if (target?.n8nUrl === n8nUrl && typeof target.n8nApiKey === "string" && mine(settings, target, folder, mark)) process.stdout.write(target.n8nApiKey);
    return;
  }

  if (job === "mark") return void process.stdout.write(hash((await input()).trim()));

  if (job === "check") {
    const [base] = args;
    const key = (await input()).trim();
    if (!key) return;
    // Only a plain "not allowed" counts: n8n being away or busy must never make a second key.
    const res = await fetch(`${base}/api/v1/workflows?limit=1`, { redirect: "error", headers: { "x-n8n-api-key": key } });
    if (res.status === 401) process.stdout.write("dead");
    return;
  }

  if (job === "merge") {
    const [name, n8nUrl, ziffrUrl, workspaceId, folder, mark] = args;
    const text = await input();
    const cut = text.indexOf("\n");
    const key = text.slice(0, cut).trim();
    let settings = {};
    const old = text.slice(cut + 1).trim();
    if (old) {
      try { settings = JSON.parse(old); } catch { fail("The stack helper's settings file is not JSON."); }
    }
    const before = settings.targets?.[name];
    // A target of this name for another n8n is somebody's own: it is never overwritten.
    if (before && before.n8nUrl !== n8nUrl) fail(`The settings already have a target "${name}" for ${before.n8nUrl}.`);
    if (before && !mine(settings, before, folder, mark)) fail(`The settings already have a target "${name}" of another stack.`);
    const next = { ...before, n8nUrl, ziffrUrl, ...(key ? { n8nApiKey: key } : {}), ...(workspaceId ? { workspaceId } : {}) };
    if (!next.n8nApiKey) fail("There is no n8n API key for this target yet.");
    process.stdout.write(JSON.stringify({ folder, ...settings, targets: { ...settings.targets, [name]: next } }, null, 2) + "\n");
    return;
  }

  if (job === "drop") {
    const [name, n8nUrl, folder, mark] = args;
    let settings;
    try { settings = JSON.parse(await input()); } catch { fail("The stack helper's settings file is not JSON."); }
    // A target of this name that is not this stack's stays.
    const there = settings.targets?.[name];
    if (there?.n8nUrl !== n8nUrl || !mine(settings, there, folder, mark)) return;
    delete settings.targets[name];
    if (!Object.keys(settings.targets).length && settings.folder === folder) delete settings.folder;
    process.stdout.write(JSON.stringify(settings, null, 2) + "\n");
    return;
  }

  if (job === "flows") {
    const [folder, start, origin = "", address = ""] = args;
    // Ziffr's own address in the Settings node, so that nobody types it: only a plain web address goes into a flow.
    const ours = /^https?:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?$/.test(address) ? address : "";
    const needs = new Set();
    const fs = require("node:fs");
    const file = require("node:path").join;
    const n8n = (...a) => require("node:child_process").execFileSync("n8n", a, { encoding: "utf8", maxBuffer: 1 << 26 });
    const there = new Set(n8n("list:workflow").split("\n").map((line) => line.split("|")[0]));
    const add = [];
    let kept = 0;
    for (const name of fs.readdirSync(folder).sort()) {
      // Regular files only: a link in a folder must not make this read what lies elsewhere.
      if (name.startsWith(".") || !name.endsWith(".json") || !fs.lstatSync(file(folder, name)).isFile()) continue;
      let flow;
      try { flow = JSON.parse(fs.readFileSync(file(folder, name), "utf8")); } catch { fail(`${name} is not JSON.`); }
      // Other JSON lies beside the templates (the list of Feed templates): a flow has nodes and their connections.
      if (!Array.isArray(flow?.nodes) || !flow.connections) continue;
      const short = name.slice(0, -5);
      // An id of the file's own only in the shape n8n's column takes. Else one from the file name, with a hash so that
      // two folders, or two long names, never make the same.
      const made = `${`${start}-${short}`.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 27)}-${hash(`${origin}/${name}`).slice(0, 8)}`;
      const id = typeof flow.id === "string" && /^[A-Za-z0-9_-]{1,36}$/.test(flow.id) ? flow.id : made;
      // Never a second time: what the person changed in Automation stays theirs.
      if (there.has(id)) { kept++; continue; }
      there.add(id);
      // Only what makes the flow: no owner, project, tags or version of where it came from, and no stored sign-in's id,
      // which could name one of this n8n's.
      for (const node of flow.nodes) for (const c of Object.values(node?.credentials ?? {})) if (c?.name) needs.add(c.name);
      const bare = flow.nodes.map((node) => (node?.credentials
        ? { ...node, credentials: Object.fromEntries(Object.entries(node.credentials).map(([type, c]) => [type, { name: c?.name ?? "" }])) }
        : node));
      const nodes = ours ? JSON.parse(JSON.stringify(bare).split("https://REPLACE-WITH-YOUR-ZIFFR-ADDRESS").join(ours)) : bare;
      const settings = { ...flow.settings, availableInMCP: flow.settings?.availableInMCP !== false };
      // Ziffr's own are tagged, to find them among your own. The tag has a fixed id, so a later import finds it again.
      const tags = start === "ziffr" ? { tags: [{ id: "ziffrReadyMade", name: "Ziffr ready-made" }] } : {};
      add.push({ id, ...tags, name: flow.name || short, nodes, connections: flow.connections, settings, pinData: flow.pinData ?? {} });
    }
    if (add.length) {
      // A folder of its own, outside the loaded one: nothing that lay there can receive the write.
      const own = fs.mkdtempSync(file(require("node:os").tmpdir(), "ziffr-import-"));
      const bundle = file(own, "flows.json");
      try {
        fs.writeFileSync(bundle, JSON.stringify(add), { flag: "wx" });
        n8n("import:workflow", `--input=${bundle}`);
      } finally {
        fs.rmSync(own, { recursive: true, force: true });
      }
    }
    // What no start can do for the person. The last line stays the counts: dev-stack.sh reads it.
    const missing = add.length ? `None of the new ones runs yet. Each still needs your sign-ins (${[...needs].sort().join(", ") || "none"}), the fields its notes name, and Publish.\n` : "";
    return void process.stdout.write(`${missing}Ready-made automations: ${add.length} added (switched off), ${kept} already there.\n`);
  }

  fail("Unknown job.");
})().catch((e) => { process.stderr.write(`${e.message}\n`); process.exit(1); });
