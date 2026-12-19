#!/usr/bin/env node
// Break-glass reset of an Installation Admin's second factor, run on the server by whoever runs the Installation (spec 0084
// ticket B4; docs/guides/self-hosting.md, "Resetting a lost second factor"). It uses the Installation's own server key, so it
// proves nothing but access to the server. It removes the person's authenticator apps at the sign-in service and their
// recovery codes, and writes the audit line `second_factor.reset` (actor: the server, subject: the person's id).
// Needs Node 18 or newer and no packages. It never prints a key or a code.
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/admin-reset-second-factor.mjs person@example.com
const url = String(process.env.SUPABASE_URL ?? "").replace(/\/+$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const address = String(process.argv[2] ?? "").trim().toLowerCase();

function stop(message) {
  console.error(message);
  process.exit(1);
}
if (!url || !key) stop("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, the same values the app runs with.");
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) stop("Usage: node scripts/admin-reset-second-factor.mjs person@example.com");

const headers = { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" };
async function call(method, path, body) {
  const res = await fetch(`${url}${path}`, { method, headers: { ...headers, prefer: "return=minimal" }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!res.ok) stop(`The server answered ${res.status} for ${method} ${path.split("?")[0]}. Nothing more was changed.`);
  return res.status === 204 || method !== "GET" ? null : res.json();
}

const [person] = await call("GET", `/rest/v1/profiles?select=id,name,auth_user_id&email=eq.${encodeURIComponent(address)}&limit=1`);
if (!person) stop("Nobody here has that address.");
if (person.auth_user_id) {
  const listed = await call("GET", `/auth/v1/admin/users/${encodeURIComponent(person.auth_user_id)}/factors`);
  for (const f of Array.isArray(listed) ? listed : listed?.factors ?? []) {
    await call("DELETE", `/auth/v1/admin/users/${encodeURIComponent(person.auth_user_id)}/factors/${encodeURIComponent(f.id)}`);
  }
  // End every session of the account (both addresses), so no session signed in before the reset survives it; stops on failure.
  await call("POST", "/rest/v1/rpc/admin_sign_out_everywhere", { p_user: person.auth_user_id });
}
await call("DELETE", `/rest/v1/second_factor_recovery_codes?person_id=eq.${encodeURIComponent(person.id)}`);
await call("POST", "/rest/v1/installation_audit_events", { actor_id: null, actor_name: "Server", kind: "second_factor.reset", subject: String(person.id).slice(0, 120) });
console.log(`The second factor of ${person.name} is reset. They are signed out everywhere; at their next sign-in they set up a new authenticator app and get new recovery codes.`);
