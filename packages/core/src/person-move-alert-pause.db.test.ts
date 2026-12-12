// A Person Move Alert that can be neither paused nor taken back stops the import with a named fault (spec 0111 ticket 9).
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkPersonMove, writePersonMove } from "@ziffr/pack/person-move";
import { db } from "./db";
import { importPersonMove, previewPersonMove } from "./person-move";
import { workspace } from "./test/db-fixtures";
import { AlertNotPausedError } from "./workspace-import-after";

vi.mock("./alerts", async (original) => ({ ...(await original<typeof import("./alerts")>()), updateAlert: vi.fn(async () => { throw new Error("The pause failed."); }) }));
vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
process.env.ZIFFR_SECRETS_KEY ??= Buffer.alloc(32, 61).toString("base64");
afterEach(() => vi.restoreAllMocks());

/** Makes deleting an Alert fail, leaving every other table alone. */
function failAlertDeletes(): void {
  const client = db();
  const from = client.from.bind(client);
  vi.spyOn(client, "from").mockImplementation(((table: string) => {
    const builder = from(table);
    if (table !== "alerts") return builder;
    const failing: Promise<{ error: { message: string } }> & { eq?: () => unknown } = Promise.resolve({ error: { message: "refused" } });
    failing.eq = () => failing;
    return new Proxy(builder, { get: (t, k) => (k === "delete" ? () => failing : Reflect.get(t, k)) });
  }) as typeof client.from);
}

describe("a Person Move Alert whose pause fails", () => {
  it("is taken back when it can be, and stops with AlertNotPausedError when it cannot", async () => {
    const w = await workspace("Pause Space");
    try {
      const boss = await w.person("owner");
      const me = await w.person("member");
      const email = `mv-${randomUUID().slice(0, 8)}@example.test`;
      const password = randomUUID();
      const { data, error } = await db().auth.admin.createUser({ email, password, email_confirm: true });
      if (error) throw error;
      await db().from("profiles").update({ auth_user_id: data.user!.id, email }).eq("id", me);
      const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
      await client.auth.signInWithPassword({ email, password });
      try {
        const m = await w.metric(boss, { name: "Cash" });
        await w.share(m.id, me);
        const body = { kind: "person" as const, workspaces: [{ name: "Pause Space", role: "member" as const, deliveryPreferences: [], alerts: [{ metric: "Cash", kind: "below", level: "5", delivery: "email", includeUnapproved: false }], personalWebhooks: [], starterKitDrafts: [] }], leftOut: [] };
        const file = writePersonMove(body as never, { ziffr: "0.1.0", exportedAt: new Date().toISOString() });
        if (!checkPersonMove(file).ok) throw new Error("test file is not readable");
        const options = { sessionStartedAt: new Date() };
        const report = await previewPersonMove({ personId: me }, file, options);
        // Pause fails, the clean-up works: the import stops and no Alert is left.
        await expect(importPersonMove({ personId: me }, file, { ...options, confirm: report.digest })).rejects.toThrow("The pause failed.");
        expect((await db().from("alerts").select("id").eq("workspace_id", w.id).eq("person_id", me)).data).toEqual([]);
        // Neither works: a named fault, and nothing is reported as written.
        failAlertDeletes();
        await expect(importPersonMove({ personId: me }, file, { ...options, confirm: report.digest })).rejects.toBeInstanceOf(AlertNotPausedError);
        vi.restoreAllMocks();
        await db().from("alerts").delete().eq("workspace_id", w.id).eq("person_id", me);
      } finally { await db().auth.admin.deleteUser(data.user!.id); }
    } finally { await w.cleanup(); }
  });
});
