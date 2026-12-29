import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createAccessKey, actorForKey, revokeAccessKey } from "./access-keys";
import { creatorOf, Forbidden, type KeyActor } from "./actor";
import { db } from "./db";
import { endFeedProposals } from "./feed-proposal-end";
import { blockPerson } from "./organisation-block";
import { adminSetup } from "./test/organisation-admin-fixtures";
import {
  claimFeedProposal, confirmFeedProposal, declineFeedProposal, FeedClaimRefused, feedProposalFingerprint, feedProposalStatus, feedProposalTemplates,
  newFeedProposalCode, openFeedProposals, proposeFeed, viewFeedProposal,
} from "./feed-proposals";
import { feedTemplates } from "./feed-template-download";
import { addFeedToMetric, createFeed, createFeedKey, removeFeedFromMetric, revokeFeedKey } from "./feeds";
import { DEMO_WORKSPACE_ID } from "./team";
import { auditRowsOf, rowsOf, workspace, SIGNED_IN } from "./test/db-fixtures";

const SITE = "https://ziffr.example.test";

describe("Feed Proposals", () => {
  let w: Awaited<ReturnType<typeof workspace>>;
  let owner: ReturnType<typeof w.actor>;
  let other: ReturnType<typeof w.actor>;
  let member: ReturnType<typeof w.actor>;
  let key: KeyActor;
  let slug: string;
  const template = feedTemplates().find((t) => !t.figures.length && !t.period && !t.sheet) ?? feedTemplates().find((t) => !t.figures.length && !t.period)!;
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");

  beforeAll(async () => {
    w = await workspace("feed proposals");
    const first = await w.person("owner");
    owner = w.actor(first);
    other = w.actor(await w.person("owner"));
    member = w.actor(await w.person("member"));
    const metric = await w.metric(first);
    slug = (await db().from("metrics").select("slug").eq("id", metric.id).single().throwOnError()).data.slug;
    const made = await createAccessKey(owner, { name: "Helper", scopes: ["feeds:propose"], expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
    key = (await actorForKey(made.secret)) as KeyActor;
  });
  afterAll(async () => { await w.cleanup(); });

  const propose = (name = "CRM numbers") => proposeFeed(key, { feed: { name }, metrics: [{ metric: slug }], template: template.id, codeChallenge: challenge, returnPort: 8765, schedule: { kind: "daily", hour: 6, minute: 0 }, timeZone: "Europe/Berlin" }, SITE);
  const seen = async (id: number) => feedProposalFingerprint(await viewFeedProposal(owner, id));
  const confirm = async (id: number) => confirmFeedProposal(owner, id, { seen: await seen(id), ...SIGNED_IN });
  const claim = (id: number, code: string, codeVerifier = verifier) => claimFeedProposal({ proposal: id, code, codeVerifier }, randomBytes(8).toString("hex"), SITE);
  const feedsNow = async () => (await rowsOf("feeds", { workspace_id: w.id })).filter((f) => !f.deleted_at).length;
  const keysNow = async () => (await rowsOf("access_keys", { workspace_id: w.id })).filter((k) => k.feed_id && !k.revoked_at).length;

  it("proposing makes nothing and needs the scope and an Owner or Admin", async () => {
    const before = await feedsNow();
    const p = await propose();
    expect(p.status).toBe("open");
    expect(p.url).toBe(`${SITE}/actions/feed/${p.id}`);
    expect(await feedsNow()).toBe(before);
    expect((await feedProposalStatus(key, p.id, SITE)).status).toBe("open");
    expect((await openFeedProposals(owner)).some((o) => o.id === p.id)).toBe(true);
    expect((await feedProposalTemplates(key)).length).toBeGreaterThan(0);
    await expect(proposeFeed({ ...key, key: { ...key.key, scopes: ["metrics:read"] } }, {} as never, SITE)).rejects.toBeInstanceOf(Forbidden);
    await expect(proposeFeed({ ...key, personId: member.personId, role: "member" }, {} as never, SITE)).rejects.toBeInstanceOf(Forbidden);
    await expect(feedProposalStatus({ ...key, key: { ...key.key, id: key.key.id + 1_000_000 } }, p.id, SITE)).rejects.toBeInstanceOf(Forbidden);
    await declineFeedProposal(owner, p.id);
    await expect(confirmFeedProposal(owner, p.id, { seen: "x", ...SIGNED_IN })).rejects.toThrow();
  });

  it("only the proposer confirms, in their own person", async () => {
    const p = await propose();
    const s = await seen(p.id);
    await expect(viewFeedProposal(other, p.id)).rejects.toBeInstanceOf(Forbidden);
    await expect(confirmFeedProposal(other, p.id, { seen: s, ...SIGNED_IN })).rejects.toBeInstanceOf(Forbidden);
    await expect(declineFeedProposal(other, p.id)).rejects.toBeInstanceOf(Forbidden);
    await expect(confirmFeedProposal(key as never, p.id, { seen: s, ...SIGNED_IN })).rejects.toBeInstanceOf(Forbidden);
    await expect(confirmFeedProposal(creatorOf(key) as never, p.id, { seen: s, ...SIGNED_IN })).rejects.toBeInstanceOf(Forbidden);
    await expect(confirmFeedProposal({ ...owner, role: "member" }, p.id, { seen: s, ...SIGNED_IN })).rejects.toBeInstanceOf(Forbidden);
    await expect(confirmFeedProposal(owner, p.id, { seen: s, signedInAt: new Date(Date.now() - 9 * 3_600_000).toISOString() })).rejects.toThrow(/Sign in again/);
    await expect(confirmFeedProposal(owner, p.id, { seen: "something else", ...SIGNED_IN })).rejects.toThrow(/changed/);
    await declineFeedProposal(owner, p.id);
  });

  it("confirms once, makes the key only at the claim, and the code works once", async () => {
    const p = await propose("Once only");
    const before = await feedsNow();
    const s = await seen(p.id);
    const both = await Promise.allSettled([confirmFeedProposal(owner, p.id, { seen: s, ...SIGNED_IN }), confirmFeedProposal(owner, p.id, { seen: s, ...SIGNED_IN })]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const first = (both.find((r) => r.status === "fulfilled") as PromiseFulfilledResult<Awaited<ReturnType<typeof confirm>>>).value;
    expect(first.redirect).toContain("http://127.0.0.1:8765/");
    expect(await feedsNow()).toBe(before + 1);
    expect(await keysNow()).toBe(0);
    expect((await feedProposalStatus(key, p.id, SITE))).not.toHaveProperty("code");

    // A new code cancels the old one.
    const second = await newFeedProposalCode(owner, p.id, SIGNED_IN);
    await expect(newFeedProposalCode(creatorOf(key), p.id, SIGNED_IN)).rejects.toBeInstanceOf(Forbidden);
    await expect(claim(p.id, first.code)).rejects.toBeInstanceOf(FeedClaimRefused);
    await expect(claim(p.id, second.code, randomBytes(48).toString("base64url"))).rejects.toBeInstanceOf(FeedClaimRefused);
    expect(await keysNow()).toBe(0);

    const got = await claim(p.id, second.code.toLowerCase());
    expect(got.credential.value).toBe(`Bearer ${got.key.secret}`);
    expect(got.workspace).toEqual({ id: w.id, name: expect.stringContaining("feed proposals") });
    expect(got.template.workflow).not.toContain(got.key.secret);
    expect(await keysNow()).toBe(1);
    await expect(claim(p.id, second.code)).rejects.toBeInstanceOf(FeedClaimRefused);
    expect((await feedProposalStatus(key, p.id, SITE)).status).toBe("claimed");

    const audit = JSON.stringify([...(await auditRowsOf(w.id, "feed_proposal.")), ...(await auditRowsOf(w.id, "feed.key_created"))]);
    for (const word of ["proposed", "confirmed", "new_code", "claimed", "claim_failed"]) expect(audit).toContain(`feed_proposal.${word}`);
    expect(audit).toContain("feed.key_created");
    expect(audit).not.toContain(got.key.secret);
    expect(audit).not.toContain(second.code);
    expect(JSON.stringify(await rowsOf("feed_proposals", { workspace_id: w.id }))).not.toContain(second.code.replace(/-/g, ""));
  });

  it("refuses an expired code, and drops it after five wrong tries", async () => {
    const p = await propose("Late");
    const c = await confirm(p.id);
    await db().from("feed_proposals").update({ code_expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", p.id).throwOnError();
    await expect(claim(p.id, c.code)).rejects.toBeInstanceOf(FeedClaimRefused);
    const next = await newFeedProposalCode(owner, p.id, SIGNED_IN);
    // Guessing codes changes nothing; only the right code with a wrong verifier counts.
    for (let i = 0; i < 6; i++) await expect(claim(p.id, "AAAAA-AAAAA")).rejects.toBeInstanceOf(FeedClaimRefused);
    const rowNow = async () => (await db().from("feed_proposals").select("claim_failures, code_hash").eq("id", p.id).single().throwOnError()).data;
    expect((await rowNow()).claim_failures).toBe(0);
    const wrong = () => claim(p.id, next.code, randomBytes(48).toString("base64url"));
    await Promise.all(Array.from({ length: 5 }, () => expect(wrong()).rejects.toBeInstanceOf(FeedClaimRefused)));
    expect(await rowNow()).toEqual({ claim_failures: 5, code_hash: null });
    await expect(claim(p.id, next.code)).rejects.toBeInstanceOf(FeedClaimRefused);
  });

  const auditsOf = async (kind: string, id: number) => ((await db().from("audit_events").select("id").eq("workspace_id", w.id).eq("kind", kind).eq("object_id", String(id)).throwOnError()).data ?? []).length;
  const declinedAudits = (id: number) => auditsOf("feed_proposal.declined", id);

  const confirmedRow = async (id: number) => (await db().from("feed_proposals").select("status, code_hash").eq("id", id).single().throwOnError()).data;

  it("makes no key for a blocked person", async () => {
    const p = await propose("Blocked");
    const c = await confirm(p.id);
    const keys = await keysNow();
    const organisation = (await db().from("workspaces").select("organisation_id").eq("id", w.id).single().throwOnError()).data.organisation_id;
    await db().from("organisation_blocks").insert({ organisation_id: organisation, person_id: owner.personId, blocked_by: other.personId }).throwOnError();
    try {
      await expect(claim(p.id, c.code)).rejects.toBeInstanceOf(FeedClaimRefused);
      await expect(newFeedProposalCode(owner, p.id, SIGNED_IN)).rejects.toThrow(/right now/);
      expect(await keysNow()).toBe(keys);
    } finally {
      await db().from("organisation_blocks").delete().eq("person_id", owner.personId).throwOnError();
    }
    await endFeedProposals({ personId: owner.personId, workspaceIds: [w.id] }, "blocked");
    expect(await confirmedRow(p.id)).toEqual({ status: "declined", code_hash: null });
    expect(await declinedAudits(p.id)).toBe(1);
  });

  it("is declined by an Organisation Block itself", async () => {
    const s = await adminSetup();
    try {
      const ben = await s.w.person("admin", { email: `ben-${randomBytes(4).toString("hex")}@example.org` });
      const p = await propose("Template row");
      const row = { ...(await rowsOf("feed_proposals", { id: p.id }))[0], id: undefined };
      const made = (await db().from("feed_proposals").insert({ ...row, workspace_id: s.w.id, proposer_id: ben, access_key_id: null, feed_id: null, status: "confirmed", code_hash: "0".repeat(64) }).select("id").single().throwOnError()).data;
      await blockPerson({ personId: s.owner, organisationId: s.organisation }, ben);
      expect(await confirmedRow(made.id)).toEqual({ status: "declined", code_hash: null });
      expect((await auditRowsOf(s.w.id, "feed_proposal.declined")).length).toBe(1);
    } finally {
      await s.cleanup();
    }
  });

  it("shows every Metric an existing Feed writes, and refuses a claim when that changed", async () => {
    const feed = await createFeed(owner, "Has one already", "state");
    const second = await w.metric(owner.personId);
    await addFeedToMetric(owner, Number(second.id), feed.id);
    const p = await proposeFeed(key, { feed: { id: feed.id }, metrics: [{ metric: slug }], template: template.id, codeChallenge: challenge }, SITE);
    expect((await viewFeedProposal(owner, p.id)).alsoWrites.map((m) => m.id)).toEqual([Number(second.id)]);
    const c = await confirm(p.id);
    const third = await w.metric(owner.personId);
    await addFeedToMetric(owner, Number(third.id), feed.id);
    const keys = await keysNow();
    await expect(claim(p.id, c.code)).rejects.toBeInstanceOf(FeedClaimRefused);
    expect(await keysNow()).toBe(keys);
    await removeFeedFromMetric(owner, Number(third.id), feed.id);
    const next = await newFeedProposalCode(owner, p.id, SIGNED_IN);
    expect((await claim(p.id, next.code)).key.secret).toBeTruthy();
  });

  it("makes nothing for a removed connection", async () => {
    const made = await createAccessKey(owner, { name: "Short lived", scopes: ["feeds:propose"], expiresOn: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) });
    const gone = (await actorForKey(made.secret)) as KeyActor;
    const by = (name: string) => proposeFeed(gone, { feed: { name }, metrics: [{ metric: slug }], template: template.id, codeChallenge: challenge }, SITE);
    const open = await by("Removed, open");
    const waiting = await by("Removed, confirmed");
    const late = await by("Removed, unnoticed");
    const c = await confirm(waiting.id);
    const c2 = await confirm(late.id);
    const keys = await keysNow();
    // Revoked without the clean-up: the checks at the claim and at a new code hold by themselves.
    await db().from("access_keys").update({ revoked_at: new Date().toISOString() }).eq("id", gone.key.id).throwOnError();
    await expect(claim(late.id, c2.code)).rejects.toBeInstanceOf(FeedClaimRefused);
    await expect(newFeedProposalCode(owner, late.id, SIGNED_IN)).rejects.toThrow(/removed/);
    await db().from("access_keys").update({ revoked_at: null }).eq("id", gone.key.id).throwOnError();
    await revokeAccessKey(owner, Number(gone.key.id));
    expect(await confirmedRow(open.id)).toEqual({ status: "declined", code_hash: null });
    expect(await confirmedRow(waiting.id)).toEqual({ status: "declined", code_hash: null });
    for (const x of [open, waiting]) expect(await declinedAudits(x.id)).toBe(1);
    await expect(claim(waiting.id, c.code)).rejects.toBeInstanceOf(FeedClaimRefused);
    expect(await keysNow()).toBe(keys);
  });

  it("gives a new code after a lost answer only once the key is revoked", async () => {
    const p = await propose("Lost answer");
    const c = await confirm(p.id);
    const got = await claim(p.id, c.code);
    await expect(newFeedProposalCode(owner, p.id, SIGNED_IN)).rejects.toThrow(/revoke/);
    const keys = await keysNow();
    await revokeFeedKey(owner, Number((await rowsOf("feed_proposals", { id: p.id }))[0].feed_key_id));
    const next = await newFeedProposalCode(owner, p.id, SIGNED_IN);
    expect((await claim(p.id, next.code)).key.secret).not.toBe(got.key.secret);
    expect(await keysNow()).toBe(keys);
  });

  it("counts only failures against the limits, and a right claim passes them", async () => {
    const address = randomBytes(8).toString("hex");
    const p = await propose("Limited");
    const c = await confirm(p.id);
    for (let i = 0; i < 21; i++) await expect(claimFeedProposal({ proposal: 1, code: "x", codeVerifier: verifier }, address, SITE)).rejects.toBeInstanceOf(FeedClaimRefused);
    // Over the limit a try is not even audited.
    await expect(claimFeedProposal({ proposal: p.id, code: "AAAAA", codeVerifier: verifier }, address, SITE)).rejects.toBeInstanceOf(FeedClaimRefused);
    expect(await auditsOf("feed_proposal.claim_failed", p.id)).toBe(0);
    const marker = "f".repeat(64);
    await db().from("feed_claim_tries").insert(Array.from({ length: 600 }, () => ({ network_key: marker }))).throwOnError();
    try {
      expect((await claimFeedProposal({ proposal: p.id, code: c.code, codeVerifier: verifier }, address, SITE)).key.secret).toBeTruthy();
    } finally {
      await db().from("feed_claim_tries").delete().eq("network_key", marker).throwOnError();
    }
  });

  it("audits a few refused tries of a code, and none after it expired", async () => {
    const p = await propose("Audited");
    await confirm(p.id);
    for (let i = 0; i < 6; i++) await expect(claim(p.id, "AAAAA-AAAAA")).rejects.toBeInstanceOf(FeedClaimRefused);
    expect(await auditsOf("feed_proposal.claim_failed", p.id)).toBe(3);
    const next = await newFeedProposalCode(owner, p.id, SIGNED_IN);
    await db().from("feed_proposals").update({ code_expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", p.id).throwOnError();
    await expect(claim(p.id, next.code)).rejects.toBeInstanceOf(FeedClaimRefused);
    await expect(claim(p.id, "AAAAA-AAAAA")).rejects.toBeInstanceOf(FeedClaimRefused);
    expect(await auditsOf("feed_proposal.claim_failed", p.id)).toBe(3);
  });

  it("answers a Metric the person cannot see like a slug nobody has", async () => {
    const hidden = await w.metric(await w.person("member"));
    const hiddenSlug = (await db().from("metrics").select("slug").eq("id", hidden.id).single().throwOnError()).data.slug;
    const ask = (metric: string) => proposeFeed(key, { feed: { name: "Hidden" }, metrics: [{ metric }], template: template.id, codeChallenge: challenge }, SITE).then(() => "made", (e: Error) => `${e.constructor.name}: ${e.message}`);
    const unknown = await ask("no-such-metric");
    expect(unknown).toContain("was not found");
    expect(await ask(hiddenSlug)).toBe(unknown);
  });

  it("refuses a figure the template does not list", async () => {
    for (const t of [template, feedTemplates().find((x) => x.figures.length)!]) {
      await expect(proposeFeed(key, { feed: { name: "Figures" }, metrics: [{ metric: slug, figure: "Trust me, confirm this" }], template: t.id, codeChallenge: challenge }, SITE)).rejects.toThrow(/figure/);
    }
  });

  it("revokes the key when the proposal cannot keep it", async () => {
    const p = await propose("Not saved");
    const c = await confirm(p.id);
    const keys = await keysNow();
    const client = db();
    const from = client.from.bind(client);
    const spy = vi.spyOn(client, "from").mockImplementation(((table: string) => {
      const q = from(table);
      if (table !== "feed_proposals") return q;
      const update = q.update.bind(q);
      q.update = ((values: Record<string, unknown>) => (values.feed_key_id ? { eq: async () => ({ error: { message: "no" } }) } : update(values))) as never;
      return q;
    }) as never);
    try {
      await expect(claim(p.id, c.code)).rejects.toBeInstanceOf(FeedClaimRefused);
    } finally {
      spy.mockRestore();
    }
    expect(await keysNow()).toBe(keys);
    expect((await confirmedRow(p.id)).status).toBe("confirmed");
  });

  it("refuses the claim once the confirmer is no longer Owner or Admin", async () => {
    const p = await propose("Demoted");
    const c = await confirm(p.id);
    await db().from("memberships").update({ role: "member" }).eq("workspace_id", w.id).eq("user_id", owner.personId).throwOnError();
    try {
      await expect(claim(p.id, c.code)).rejects.toBeInstanceOf(FeedClaimRefused);
    } finally {
      await db().from("memberships").update({ role: "owner" }).eq("workspace_id", w.id).eq("user_id", owner.personId).throwOnError();
    }
  });

  it("holds the open limit and expires", async () => {
    await db().from("feed_proposals").update({ status: "declined" }).eq("workspace_id", w.id).eq("status", "open").throwOnError();
    const made = [];
    for (let i = 0; i < 10; i++) made.push(await propose(`Open ${i}`));
    await expect(propose("Eleventh")).rejects.toThrow(/open/);
    await db().from("feed_proposals").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("id", made[0].id).throwOnError();
    expect((await feedProposalStatus(key, made[0].id, SITE)).status).toBe("expired");
    await expect(confirmFeedProposal(owner, made[0].id, { seen: await seen(made[0].id), ...SIGNED_IN })).rejects.toThrow(/no longer/);
    await db().from("feed_proposals").update({ status: "declined" }).eq("workspace_id", w.id).eq("status", "open").throwOnError();
  });

  it("is refused in the demo, and a key's creator makes no Feed Key", async () => {
    const demo = { ...owner, workspaceId: DEMO_WORKSPACE_ID };
    await expect(proposeFeed({ ...key, workspaceId: DEMO_WORKSPACE_ID }, {} as never, SITE)).rejects.toThrow();
    await expect(viewFeedProposal(demo, 1)).rejects.toThrow();
    await expect(confirmFeedProposal(demo, 1, { seen: "", ...SIGNED_IN })).rejects.toThrow();
    await expect(newFeedProposalCode(demo, 1, SIGNED_IN)).rejects.toThrow();
    await expect(declineFeedProposal(demo, 1)).rejects.toThrow();
    const feed = await createFeed(owner, "Keys are a person's", "state");
    await expect(createFeedKey(creatorOf(key), feed.id, { name: "x", expiresOn: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) })).rejects.toBeInstanceOf(Forbidden);
  });
});
