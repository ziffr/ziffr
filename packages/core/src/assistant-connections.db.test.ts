// Assistants connected by OAuth (spec 0023, ticket #140), end to end against the database: registration, the
// consent, the code traded once with the right PKCE verifier, refresh tokens that rotate, revocation, and every
// refusal the spec names. A connection is an Access Key, so the rules of keys are proven to hold for it unchanged.
import { createHash, randomBytes, randomInt } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { actorForSecret, listAccessKeys, revokeAccessKey } from "./access-keys";
import {
  actorForAssistantToken, addWorkspaceToConnection, approveConnection, disconnectEverywhere, MAX_CONNECTION_WORKSPACES, setConnectionDefault, setConnectionWorkspaceScopes, upgradeLegacyConnection, checkAuthorizationRequest, disconnectMine, listMyConnections, mcpResource, OAuthError, registerClient,
  REGISTRATIONS_PER_NETWORK, revokeToken, tokenRequest, type TokenAnswer,
} from "./assistant-connections";
import { removeMember } from "./handover";
import { admitCall } from "./access-log";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspace, opened } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const somewhere = () => `198.51.${randomInt(0, 255)}.${randomInt(1, 254)}`;
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";

/** A PKCE pair as a client makes one. */
function pkce() {
  const verifier = randomBytes(48).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

async function refused(p: Promise<unknown>, error: string) {
  const e = await p.then(() => null, (x) => x);
  expect(e, `expected ${error}`).toBeInstanceOf(OAuthError);
  expect((e as OAuthError).error).toBe(error);
  return e as OAuthError & { redirect?: boolean };
}

async function setup(role: "owner" | "member" | "guest" = "member") {
  const w = await workspace(); cleanups.push(w.cleanup);
  const sara = await w.person("owner");
  const ben = role === "owner" ? sara : await w.person(role);
  const client = await registerClient({ client_name: "Claude", redirect_uris: [REDIRECT, "http://localhost:33418/callback"] }, somewhere());
  const { verifier, challenge } = pkce();
  const params = { response_type: "code", client_id: client.id, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: "S256", state: "s-1", scope: "metrics:read values:submit offline_access", resource: mcpResource() };
  return { w, sara, ben, client, verifier, params, actor: w.actor(ben, role) };
}

/** Approves on the consent screen and returns the code from the redirect. */
async function consent(s: Awaited<ReturnType<typeof setup>>, scopes = ["metrics:read"], params: Record<string, string> = s.params) {
  const { redirect, keyId } = await approveConnection(s.actor, params, { scopes, endsOn: inDays(90) });
  const url = new URL(redirect);
  return { code: url.searchParams.get("code")!, url, keyId };
}

const exchange = (s: Awaited<ReturnType<typeof setup>>, code: string, over: Record<string, string> = {}) =>
  tokenRequest({ grant_type: "authorization_code", code, code_verifier: s.verifier, client_id: s.client.id, redirect_uri: REDIRECT, resource: mcpResource(), ...over });
const refresh = (s: Awaited<ReturnType<typeof setup>>, t: TokenAnswer) => tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: s.client.id });

describe("registration", () => {
  it("registers a public client with its name as untrusted text and its addresses as given", async () => {
    const c = await registerClient({ client_name: "  Claude\u0000‮ evil\n ", redirect_uris: [REDIRECT], token_endpoint_auth_method: "client_secret_basic" }, somewhere());
    expect(c.id).toMatch(/^zc_[A-Za-z0-9_-]{22}$/);
    expect(c.name).toBe("Claude evil");
    expect(c.redirectUris).toEqual([REDIRECT]);
    expect((await registerClient({ redirect_uris: [REDIRECT] }, null)).name).toBe("An unnamed assistant");
  });
  it("refuses addresses that are not https or this computer, and odd metadata", async () => {
    for (const uris of [[], ["http://example.com/cb"], ["javascript:alert(1)"], ["https://a.example/cb#x"], ["https://user:pw@a.example/cb"], ["cursor://cb"], ["x".repeat(501)], Array(6).fill(REDIRECT), "https://a.example"]) {
      await refused(registerClient({ client_name: "X", redirect_uris: uris }, somewhere()), "invalid_redirect_uri");
    }
    await refused(registerClient({ redirect_uris: [REDIRECT], grant_types: ["client_credentials"] }, somewhere()), "invalid_client_metadata");
    await refused(registerClient({ redirect_uris: [REDIRECT], response_types: ["token"] }, somewhere()), "invalid_client_metadata");
    await refused(registerClient([REDIRECT], somewhere()), "invalid_client_metadata");
    expect((await registerClient({ redirect_uris: ["http://127.0.0.1:9/cb", "http://[::1]/cb"] }, somewhere())).redirectUris).toHaveLength(2);
  });
  it("limits registrations per network address", async () => {
    const here = somewhere();
    for (let i = 0; i < REGISTRATIONS_PER_NETWORK; i++) await registerClient({ redirect_uris: [REDIRECT] }, here);
    const e = await refused(registerClient({ redirect_uris: [REDIRECT] }, here), "slow_down");
    expect(e.status).toBe(429);
    await registerClient({ redirect_uris: [REDIRECT] }, somewhere());
  });
  it("forgets registrations never used, but never one a connection refers to", async () => {
    const s = await setup();
    const { code } = await consent(s);
    const tokens = await exchange(s, code);
    const unused = await registerClient({ redirect_uris: [REDIRECT] }, somewhere());
    // Both look a day old and unused: only the one no key refers to may go, and tidying must not fail registration.
    const old = new Date(Date.now() - 2 * 86400000).toISOString();
    await db().from("oauth_clients").update({ created_at: old, used_at: null }).in("id", [s.client.id, unused.id]);
    await registerClient({ redirect_uris: [REDIRECT] }, somewhere());
    const { data } = await db().from("oauth_clients").select("id").in("id", [s.client.id, unused.id]);
    expect(data?.map((c) => c.id)).toEqual([s.client.id]);
    expect(await actorForAssistantToken(tokens.access_token)).not.toBeNull();
  });
});

describe("the authorization request", () => {
  it("is checked before the consent screen, and a wrong client or address is never sent back to", async () => {
    const s = await setup();
    const req = await checkAuthorizationRequest(s.params);
    expect(req).toMatchObject({ client: { id: s.client.id, name: "Claude" }, redirectUri: REDIRECT, state: "s-1", scopes: ["metrics:read", "values:submit"] });
    expect((await refused(checkAuthorizationRequest({ ...s.params, client_id: "zc_" + "a".repeat(22) }), "invalid_client")).redirect).toBe(false);
    expect((await refused(checkAuthorizationRequest({ ...s.params, redirect_uri: "https://claude.ai/other" }), "invalid_request")).redirect).toBe(false);
    expect((await refused(checkAuthorizationRequest({ ...s.params, redirect_uri: `${REDIRECT}?x=1` }), "invalid_request")).redirect).toBe(false);
    // On the person's own computer the port may differ (RFC 8252), nothing else.
    expect((await checkAuthorizationRequest({ ...s.params, redirect_uri: "http://localhost:51234/callback" })).redirectUri).toBe("http://localhost:51234/callback");
    await refused(checkAuthorizationRequest({ ...s.params, redirect_uri: "http://localhost:51234/other" }), "invalid_request");
    await refused(checkAuthorizationRequest({ ...s.params, redirect_uri: "http://127.0.0.1:51234/callback" }), "invalid_request");
    expect((await refused(checkAuthorizationRequest({ ...s.params, code_challenge_method: "plain" }), "invalid_request")).redirect).toBe(true);
    await refused(checkAuthorizationRequest({ ...s.params, code_challenge_method: undefined }), "invalid_request");
    await refused(checkAuthorizationRequest({ ...s.params, code_challenge: "short" }), "invalid_request");
    await refused(checkAuthorizationRequest({ ...s.params, response_type: "token" }), "unsupported_response_type");
    await refused(checkAuthorizationRequest({ ...s.params, resource: "https://other.example/mcp" }), "invalid_target");
    await refused(checkAuthorizationRequest({ ...s.params, state: "x".repeat(501) }), "invalid_request");
  });
  it("gives no more than a key of the person's could have, and never in the demo", async () => {
    const guest = await setup("guest");
    await expect(approveConnection(guest.actor, guest.params, { scopes: ["metrics:read", "metrics:write"], endsOn: inDays(30) })).rejects.toThrow(/role cannot create/);
    await expect(approveConnection(guest.actor, guest.params, { scopes: ["everything"], endsOn: inDays(30) })).rejects.toThrow(/Pick what/);
    await expect(approveConnection(guest.actor, guest.params, { scopes: ["metrics:read"], endsOn: inDays(400) })).rejects.toThrow(/within a year/);
    await expect(approveConnection({ ...guest.actor, workspaceId: DEMO_WORKSPACE_ID }, guest.params, { scopes: ["metrics:read"], endsOn: inDays(30) })).rejects.toThrow(/demo/);
    await expect(approveConnection({ ...guest.actor, key: { id: "1", scopes: [] } } as never, guest.params, { scopes: ["metrics:read"], endsOn: inDays(30) })).rejects.toThrow();
  });
  it("makes an Access Key of the kind assistant, audited, whose own secret never works", async () => {
    const s = await setup();
    const { url, keyId } = await consent(s, ["metrics:read", "values:submit"]);
    expect(url.origin + url.pathname).toBe(REDIRECT);
    expect(url.searchParams.get("state")).toBe("s-1");
    expect(url.searchParams.get("iss")).toBe(mcpResource().replace(/\/mcp$/, ""));
    const { data: key } = await db().from("access_keys").select("kind, name, scopes, created_by, workspace_id, oauth_client_id").eq("id", keyId).single();
    expect(key).toEqual({ kind: "assistant", name: "Claude", scopes: ["metrics:read", "values:submit"], created_by: s.ben, workspace_id: s.w.id, oauth_client_id: s.client.id });
    const events = await opened("audit_events", s.w.id, (await db().from("audit_events").select("id, kind, object_id, details").eq("workspace_id", s.w.id)).data, { dropId: true });
    expect(events).toContainEqual({ kind: "assistant.connected", object_id: String(keyId), details: expect.objectContaining({ redirect_host: "claude.ai" }) });
    expect(JSON.stringify(events)).not.toContain(url.searchParams.get("code"));
    const { data: row } = await db().from("access_keys").select("prefix").eq("id", keyId).single();
    expect(await actorForSecret(`zk_${row!.prefix}_${"a".repeat(43)}`)).toBeNull();
  });
});

describe("the token endpoint", () => {
  it("trades the code once, with the right verifier, client and address, for tokens that act as the person", async () => {
    const s = await setup();
    const { code, keyId } = await consent(s, ["metrics:read", "values:submit"]);
    await refused(exchange(s, code, { code_verifier: pkce().verifier }), "invalid_grant");
    await refused(exchange(s, code, { client_id: (await registerClient({ redirect_uris: [REDIRECT] }, somewhere())).id }), "invalid_grant");
    await refused(exchange(s, code, { redirect_uri: "http://localhost:1/callback" }), "invalid_grant");
    await refused(exchange(s, code, { resource: "https://other.example/mcp" }), "invalid_target");
    await refused(exchange(s, "x".repeat(43)), "invalid_grant");
    await refused(exchange(s, code, { code_verifier: "short" }), "invalid_request");
    const t = await exchange(s, code);
    expect(t).toMatchObject({ token_type: "Bearer", expires_in: 3600, scope: "metrics:read values:submit" });
    expect(t.access_token).toMatch(/^zat_[A-Za-z0-9_-]{43}$/);
    expect(t.refresh_token).toMatch(/^zrt_[A-Za-z0-9_-]{43}$/);
    expect(await actorForAssistantToken(t.access_token)).toEqual({ personId: s.ben, workspaceId: s.w.id, role: "member", key: { id: String(keyId), scopes: ["metrics:read", "values:submit"] } });
    // Only hashes are kept.
    const { data: stored } = await db().from("assistant_tokens").select("token_hash").eq("access_key_id", keyId);
    expect(JSON.stringify(stored)).not.toContain(t.access_token.slice(4));
    expect(await actorForAssistantToken(t.refresh_token)).toBeNull();
    expect(await actorForSecret(t.access_token)).toBeNull();
  });
  it("ends the connection when a code is used twice", async () => {
    const s = await setup();
    const { code } = await consent(s);
    const t = await exchange(s, code);
    await refused(exchange(s, code), "invalid_grant");
    expect(await actorForAssistantToken(t.access_token)).toBeNull();
    await refused(refresh(s, t), "invalid_grant");
  });
  it("refuses an expired code", async () => {
    const s = await setup();
    const { code } = await consent(s);
    await db().from("oauth_codes").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("code_hash", createHash("sha256").update(code).digest("hex"));
    await refused(exchange(s, code), "invalid_grant");
  });
  it("rotates refresh tokens, and a refresh token used twice ends the connection", async () => {
    const s = await setup();
    const first = await exchange(s, (await consent(s)).code);
    const second = await refresh(s, first);
    expect(second.refresh_token).not.toBe(first.refresh_token);
    expect(await actorForAssistantToken(second.access_token)).not.toBeNull();
    // Another client cannot use it, and that does not use it up.
    await refused(tokenRequest({ grant_type: "refresh_token", refresh_token: second.refresh_token, client_id: (await registerClient({ redirect_uris: [REDIRECT] }, somewhere())).id }), "invalid_grant");
    const third = await refresh(s, second);
    // The first one again: someone else has it. Everything of the connection stops.
    await refused(refresh(s, first), "invalid_grant");
    expect(await actorForAssistantToken(third.access_token)).toBeNull();
    await refused(refresh(s, third), "invalid_grant");
    await refused(tokenRequest({ grant_type: "password", client_id: s.client.id }), "unsupported_grant_type");
    await refused(tokenRequest({ grant_type: "refresh_token" }), "invalid_client");
  });
  it("lets an access token expire after an hour", async () => {
    const s = await setup();
    const t = await exchange(s, (await consent(s)).code);
    await db().from("assistant_tokens").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("token_hash", createHash("sha256").update(t.access_token).digest("hex"));
    expect(await actorForAssistantToken(t.access_token)).toBeNull();
    expect(await actorForAssistantToken((await refresh(s, t)).access_token)).not.toBeNull();
  });
});

describe("tidying a connection's tokens (ticket #142)", () => {
  it("forgets expired access tokens and used refresh tokens after a week, keeping recent ones for replay detection", async () => {
    const s = await setup();
    const one = await exchange(s, (await consent(s)).code);
    const two = await refresh(s, one);
    const sha = (t: string) => createHash("sha256").update(t).digest("hex");
    await db().from("assistant_tokens").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("token_hash", sha(one.access_token));
    await db().from("assistant_tokens").update({ used_at: new Date(Date.now() - 8 * 86400000).toISOString() }).eq("token_hash", sha(one.refresh_token));
    const three = await refresh(s, two);
    const { data } = await db().from("assistant_tokens").select("token_hash").in("token_hash", [one.access_token, one.refresh_token, two.refresh_token, three.access_token].map(sha));
    // The expired access token and the old used refresh token are gone; the refresh token used just now stays.
    expect(new Set(data?.map((r) => r.token_hash))).toEqual(new Set([sha(two.refresh_token), sha(three.access_token)]));
    await refused(refresh(s, two), "invalid_grant");
    expect(await actorForAssistantToken(three.access_token)).toBeNull();
  });
});

describe("a connection is an Access Key", () => {
  it("ends with revocation, by either token, and ignores another client's request", async () => {
    const s = await setup();
    const t = await exchange(s, (await consent(s)).code);
    await revokeToken({ token: t.access_token, client_id: "zc_" + "b".repeat(22) });
    expect(await actorForAssistantToken(t.access_token)).not.toBeNull();
    await revokeToken({ token: "nonsense" });
    await revokeToken({ token: t.refresh_token, client_id: s.client.id });
    expect(await actorForAssistantToken(t.access_token)).toBeNull();
    await refused(refresh(s, t), "invalid_grant");
  });
  it("stops when an Owner revokes it or the person leaves, and refreshing does not bring it back", async () => {
    const s = await setup();
    const one = await exchange(s, (await consent(s)).code);
    const { data: key } = await db().from("access_keys").select("id").eq("workspace_id", s.w.id).eq("kind", "assistant").single();
    await revokeAccessKey(s.w.actor(s.sara, "owner"), key!.id);
    expect(await actorForAssistantToken(one.access_token)).toBeNull();
    await refused(refresh(s, one), "invalid_grant");

    const two = await exchange(s, (await consent(s)).code);
    await removeMember(s.w.actor(s.sara, "owner"), s.ben, s.sara);
    expect(await actorForAssistantToken(two.access_token)).toBeNull();
    await refused(refresh(s, two), "invalid_grant");
  });
  it("acts with the person's current role, within the key's own limit", async () => {
    const s = await setup();
    const t = await exchange(s, (await consent(s)).code);
    await s.w.setRole(s.ben, "guest");
    expect((await actorForAssistantToken(t.access_token))?.role).toBe("guest");
    const actor = (await actorForAssistantToken(t.access_token))!;
    expect((await admitCall(actor)).ok).toBe(true);
  });
  it("is at most one working assistant in a Trial Workspace, ending with the trial", async () => {
    const s = await setup("owner");
    const ends = new Date(Date.now() + 5 * 86400000);
    await db().from("workspaces").update({ trial_ends_at: ends.toISOString() }).eq("id", s.w.id);
    const { keyId } = await consent(s);
    const { data } = await db().from("access_keys").select("expires_on").eq("id", keyId).single();
    expect(data!.expires_on).toBe(ends.toISOString().slice(0, 10));
    await expect(consent(s)).rejects.toThrow(/one assistant/);
  });
});

describe("Connected assistants (ticket #141)", () => {
  it("lists a person's own connections in each of their workspaces, and they disconnect them there", async () => {
    const s = await setup();
    const { keyId } = await consent(s, ["metrics:read", "values:submit"]);
    const t = await exchange(s, (await consent(s)).code);
    const other = await workspace("Elsewhere"); cleanups.push(other.cleanup);
    // Ben in another workspace too: his connections from both are his to see.
    const { data: m } = await db().from("memberships").insert({ workspace_id: other.id, user_id: s.ben, role: "member" }).select("user_id");
    expect(m).toHaveLength(1);
    const mine = await listMyConnections(other.actor(s.ben, "member"));
    expect(mine.map((c) => c.id).sort()).toEqual([keyId, (await actorForAssistantToken(t.access_token))!.key.id].map(Number).sort());
    expect(mine[0]).toMatchObject({ name: "Claude", workspaceId: s.w.id, workspaceName: "Test", lastUsedAt: expect.anything() });
    // Nobody else's: Sara, an Owner, sees none of them here (she has the Access Keys page).
    expect(await listMyConnections(s.w.actor(s.sara, "owner"))).toEqual([]);
    await expect(disconnectMine(s.w.actor(s.sara, "owner"), keyId)).rejects.toThrow();
    // Ben disconnects from his other workspace's settings: the key is revoked where it lives, audited there.
    await disconnectMine(other.actor(s.ben, "member"), keyId);
    expect((await listMyConnections(other.actor(s.ben, "member"))).map((c) => c.id)).not.toContain(keyId);
    const events = await opened("audit_events", s.w.id, (await db().from("audit_events").select("id, kind, object_id, actor_id").eq("workspace_id", s.w.id).eq("kind", "assistant.disconnected")).data, { dropId: true });
    expect(events).toEqual([{ kind: "assistant.disconnected", object_id: String(keyId), actor_id: s.ben }]);
  });
  it("shows connections to Owners and Admins next to keys; an Owner ends one, its tokens forgotten", async () => {
    const s = await setup();
    const admin = await s.w.person("admin");
    const t = await exchange(s, (await consent(s)).code);
    const keyId = Number((await actorForAssistantToken(t.access_token))!.key.id);
    const seen = await listAccessKeys(s.w.actor(admin, "admin"));
    expect(seen.find((k) => k.id === keyId)).toMatchObject({ kind: "assistant", name: "Claude", created_by: s.ben });
    await expect(revokeAccessKey(s.w.actor(admin, "admin"), keyId)).rejects.toThrow();
    await revokeAccessKey(s.w.actor(s.sara, "owner"), keyId);
    const { data: left } = await db().from("assistant_tokens").select("token_hash").eq("access_key_id", keyId);
    expect(left).toEqual([]);
    expect(await actorForAssistantToken(t.access_token)).toBeNull();
  });
});

// One connection for several Workspaces (spec 0089, ticket 1).
describe("one connection for several Workspaces", () => {
  /** The person of `setup()` also in a second Workspace, as `role`. */
  async function two(role: "owner" | "member" | "guest" = "owner") {
    const s = await setup("member");
    const w2 = await workspace(); cleanups.push(w2.cleanup);
    await db().from("memberships").insert({ workspace_id: w2.id, user_id: s.ben, role });
    return { s, w2 };
  }
  const both = (s: Awaited<ReturnType<typeof setup>>, w2: { id: string }, scopes2 = ["metrics:read", "values:submit"]) =>
    approveConnection(s.actor, s.params, { workspaces: [{ id: s.w.id, scopes: ["metrics:read"] }, { id: w2.id, scopes: scopes2 }], defaultId: s.w.id, endsOn: inDays(30) });

  it("makes one key per Workspace under one connection, with scopes checked per Workspace and audit lines in each", async () => {
    const { s, w2 } = await two("owner");
    const made = await both(s, w2);
    expect(Object.keys(made.keyIds).sort()).toEqual([s.w.id, w2.id].sort());
    const { data: keys } = await db().from("access_keys").select("workspace_id, scopes, connection_id, kind").in("id", Object.values(made.keyIds));
    expect(keys!.every((k) => k.connection_id === made.connectionId && k.kind === "assistant")).toBe(true);
    expect(keys!.find((k) => k.workspace_id === w2.id)!.scopes).toEqual(["metrics:read", "values:submit"]);
    for (const w of [s.w.id, w2.id]) {
      const { data: ev } = await db().from("audit_events").select("kind").eq("workspace_id", w).eq("kind", "assistant.connected");
      expect(ev).toHaveLength(1);
    }
  });
  it("refuses a Workspace the person is not in, a default outside the ticked, too many, and a scope the role there cannot hold", async () => {
    const { s, w2 } = await two("guest");
    const stranger = await workspace(); cleanups.push(stranger.cleanup);
    const base = { endsOn: inDays(30) };
    await expect(approveConnection(s.actor, s.params, { ...base, workspaces: [{ id: s.w.id, scopes: ["metrics:read"] }, { id: stranger.id, scopes: ["metrics:read"] }], defaultId: s.w.id })).rejects.toThrow(/your own/);
    await expect(approveConnection(s.actor, s.params, { ...base, workspaces: [{ id: s.w.id, scopes: ["metrics:read"] }], defaultId: w2.id })).rejects.toThrow(/default/);
    const many = Array.from({ length: MAX_CONNECTION_WORKSPACES + 1 }, () => ({ id: crypto.randomUUID(), scopes: ["metrics:read"] }));
    await expect(approveConnection(s.actor, s.params, { ...base, workspaces: many, defaultId: many[0].id })).rejects.toThrow();
    // A guest there may not create; a member in the first may submit.
    await expect(both(s, w2, ["metrics:read", "metrics:write"])).rejects.toThrow();
    expect((await db().from("assistant_connections").select("id").eq("person_id", s.ben)).data).toHaveLength(0);
  });
  it("answers the default Workspace's scopes, acts only there until the choice per call exists, and ends whole on a reused code", async () => {
    const { s, w2 } = await two("owner");
    const made = await both(s, w2);
    const code = new URL(made.redirect).searchParams.get("code")!;
    const t = await exchange(s, code);
    expect(t.scope).toContain("metrics:read");
    const actor = (await actorForAssistantToken(t.access_token))!;
    expect(actor.workspaceId).toBe(s.w.id);
    const r = await refresh(s, t);
    expect((await actorForAssistantToken(r.access_token))!.workspaceId).toBe(s.w.id);
    await refused(refresh(s, t), "invalid_grant");
    expect(await actorForAssistantToken(r.access_token)).toBeNull();
    const { data: keys } = await db().from("access_keys").select("revoked_at").eq("connection_id", made.connectionId);
    expect(keys!.every((k) => k.revoked_at)).toBe(true);
  });
  it("leaves the other Workspaces working when one key is revoked, and empties the default", async () => {
    const { s, w2 } = await two("owner");
    const made = await both(s, w2);
    const t = await exchange(s, new URL(made.redirect).searchParams.get("code")!);
    await setConnectionDefault(s.actor, made.connectionId, w2.id);
    expect(t.access_token).toBeTruthy();
    const ownerOfW2 = w2.actor(s.ben, "owner");
    await revokeAccessKey(ownerOfW2, made.keyIds[w2.id]);
    const { data: c } = await db().from("assistant_connections").select("default_workspace_id").eq("id", made.connectionId).single();
    expect(c!.default_workspace_id).toBeNull();
    // The other Workspace's key still works as a key.
    expect((await db().from("access_keys").select("revoked_at").eq("id", made.keyIds[s.w.id]).single()).data!.revoked_at).toBeNull();
  });
  it("keeps the connection and the other key working when one of two Workspaces is revoked", async () => {
    const { s, w2 } = await two("owner");
    const made = await both(s, w2);
    await revokeAccessKey(w2.actor(s.ben, "owner"), made.keyIds[w2.id]);
    expect((await db().from("assistant_connections").select("revoked_at").eq("id", made.connectionId).single()).data!.revoked_at).toBeNull();
    expect((await db().from("access_keys").select("revoked_at").eq("id", made.keyIds[s.w.id]).single()).data!.revoked_at).toBeNull();
  });
  it("ends the connection and forgets its tokens when its only key is disconnected, and refuses adding a Workspace", async () => {
    const { s, w2 } = await two("member");
    const first = await approveConnection(s.actor, s.params, { workspaces: [{ id: s.w.id, scopes: ["metrics:read"] }], defaultId: s.w.id, endsOn: inDays(30) });
    await exchange(s, new URL(first.redirect).searchParams.get("code")!);
    expect((await db().from("assistant_tokens").select("token_hash").eq("connection_id", first.connectionId)).data!.length).toBeGreaterThan(0);
    await disconnectMine(s.actor, first.keyIds[s.w.id]);
    expect((await db().from("assistant_connections").select("revoked_at").eq("id", first.connectionId).single()).data!.revoked_at).not.toBeNull();
    expect((await db().from("assistant_tokens").select("token_hash").eq("connection_id", first.connectionId)).data).toHaveLength(0);
    await expect(addWorkspaceToConnection(s.actor, { connectionId: first.connectionId }, w2.id, ["metrics:read"])).rejects.toThrow();
  });
  it("stops the default Workspace when the person leaves it", async () => {
    const { s, w2 } = await two("owner");
    const made = await both(s, w2);
    const t = await exchange(s, new URL(made.redirect).searchParams.get("code")!);
    await db().from("memberships").delete().eq("workspace_id", s.w.id).eq("user_id", s.ben);
    expect(await actorForAssistantToken(t.access_token)).toBeNull();
  });
  it("shows an Owner only that Workspace's key and never the connection id", async () => {
    const { s, w2 } = await two("owner");
    const made = await both(s, w2);
    const list = await listAccessKeys(w2.actor(s.ben, "owner"));
    expect(list.map((k) => k.id)).toContain(made.keyIds[w2.id]);
    expect(list.map((k) => k.id)).not.toContain(made.keyIds[s.w.id]);
    expect(JSON.stringify(list)).not.toContain(made.connectionId);
    expect(JSON.stringify(list)).not.toContain("connection_id");
  });
  it("adds a Workspace later, checks its scopes, audits only there, and refuses a key", async () => {
    const { s, w2 } = await two("member");
    const first = await approveConnection(s.actor, s.params, { workspaces: [{ id: s.w.id, scopes: ["metrics:read"] }], defaultId: s.w.id, endsOn: inDays(30) });
    await expect(addWorkspaceToConnection(s.actor, { connectionId: first.connectionId }, w2.id, ["metrics:read", "people:write"])).rejects.toThrow();
    const id = await addWorkspaceToConnection(s.actor, { connectionId: first.connectionId }, w2.id, ["metrics:read"]);
    expect(id).toBeGreaterThan(0);
    expect((await db().from("audit_events").select("kind").eq("workspace_id", w2.id).eq("kind", "assistant.connected")).data).toHaveLength(1);
    expect((await db().from("audit_events").select("kind").eq("workspace_id", s.w.id).eq("kind", "assistant.connected")).data).toHaveLength(1);
    await expect(addWorkspaceToConnection(s.actor, { connectionId: first.connectionId }, w2.id, ["metrics:read"])).rejects.toThrow(/already/);
    const asKey = { ...s.actor, key: { id: "1", scopes: ["metrics:read"] } } as never;
    await expect(addWorkspaceToConnection(asKey, { connectionId: first.connectionId }, w2.id, ["metrics:read"])).rejects.toThrow();
    await expect(setConnectionWorkspaceScopes(asKey, id, ["metrics:read"])).rejects.toThrow();
    await expect(setConnectionDefault(asKey, first.connectionId, w2.id)).rejects.toThrow();
    await expect(disconnectEverywhere(asKey, first.connectionId)).rejects.toThrow();
    await expect(upgradeLegacyConnection(asKey, id)).rejects.toThrow();
  });
  it("changes scopes and the default only for the person's own connection, and disconnects everywhere with a line in each Workspace", async () => {
    const { s, w2 } = await two("owner");
    const made = await both(s, w2);
    await setConnectionWorkspaceScopes(s.actor, made.keyIds[w2.id], ["metrics:read"]);
    expect((await db().from("audit_events").select("kind").eq("workspace_id", w2.id).eq("kind", "assistant.scopes_changed")).data).toHaveLength(1);
    await setConnectionDefault(s.actor, made.connectionId, w2.id);
    expect((await db().from("assistant_connections").select("default_workspace_id").eq("id", made.connectionId).single()).data!.default_workspace_id).toBe(w2.id);
    const other = await setup("member");
    await expect(disconnectEverywhere(other.actor, made.connectionId)).rejects.toThrow();
    await disconnectEverywhere(s.actor, made.connectionId);
    for (const w of [s.w.id, w2.id]) expect((await db().from("audit_events").select("kind").eq("workspace_id", w).eq("kind", "assistant.disconnected")).data).toHaveLength(1);
    expect((await db().from("access_keys").select("revoked_at").eq("connection_id", made.connectionId)).data!.every((k) => k.revoked_at)).toBe(true);
  });
  it("wraps a key made before connections in one, keeping its tokens working", async () => {
    const s = await setup("owner");
    const { code, keyId } = await consent(s, ["metrics:read"]);
    const t = await exchange(s, code);
    const conn = await upgradeLegacyConnection(s.actor, keyId);
    expect(await upgradeLegacyConnection(s.actor, keyId)).toBe(conn);
    const { data: tokens } = await db().from("assistant_tokens").select("access_key_id, connection_id");
    expect(tokens!.filter((x) => x.connection_id === conn).length).toBeGreaterThan(0);
    expect((await actorForAssistantToken(t.access_token))!.workspaceId).toBe(s.w.id);
    const r = await refresh(s, t);
    expect((await actorForAssistantToken(r.access_token))!.workspaceId).toBe(s.w.id);
  });
  it("still lets the embed of memberships with their workspaces through", async () => {
    const { s } = await two("owner");
    const { data, error } = await db().from("memberships").select("role, workspaces!inner(name)").eq("user_id", s.ben);
    expect(error).toBeNull();
    expect(data!.length).toBe(2);
  });
});
