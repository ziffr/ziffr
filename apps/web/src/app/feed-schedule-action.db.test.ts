// "How often it runs" on a Feed (spec 0130; GLOSSARY: Feed): the server action the form calls, with exactly what the form
// sends for each choice, as an Owner and as an Admin. A refusal comes back as words, never as the generic "Something went wrong".
import { afterAll, describe, expect, it, vi } from "vitest";
import type { Actor } from "@ziffr/core/actor";
import { createFeed } from "@ziffr/core/feeds";
import { feedScheduleOf } from "@ziffr/core/feed-schedule";
import { workspace } from "@ziffr/core/test/db-fixtures";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
const acting = vi.hoisted(() => ({ actor: null as unknown as Actor }));
vi.mock("@/lib/viewer", () => ({ currentActor: async () => acting.actor }));
const { setFeedSchedule } = await import("@/app/feed-actions");

const cleanups: (() => Promise<void>)[] = [];
afterAll(async () => { for (const c of cleanups.splice(0)) await c(); });

/** What FeedScheduleField builds as `draft` from its state: time "06:00" split and made numbers, every a number, days sorted. */
const [hour, minute] = "07:30".split(":").map(Number);
const CHOICES = [
  { kind: "hourly" }, { kind: "daily", hour, minute }, { kind: "days", every: 3, hour, minute }, { kind: "weekdays", days: [1, 3, 5], hour, minute },
] as const;

describe("the schedule form's action", () => {
  it.each(["owner", "admin"] as const)("saves every choice for an %s, with a time zone and without", async (role) => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const owner = await w.person("owner"); const who = role === "owner" ? owner : await w.person("admin");
    const { id } = await createFeed(w.actor(owner), "CRM", "state");
    acting.actor = w.actor(who, role);
    for (const draft of CHOICES) for (const zone of ["Europe/Berlin", "UTC", null]) {
      const answer = await setFeedSchedule(id, draft, zone);
      expect(answer).toBeUndefined();
      expect((await feedScheduleOf(acting.actor, id)).schedule).toEqual(draft);
    }
  });

  it("answers a refusal in words instead of throwing", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const owner = await w.person("owner"); const member = await w.person("member");
    const { id } = await createFeed(w.actor(owner), "CRM", "state");
    acting.actor = w.actor(owner);
    expect(await setFeedSchedule(id, { kind: "hourly" }, "Not/AZone")).toEqual({ error: "Pick a time zone from the list." });
    expect(await setFeedSchedule(id, { kind: "weekdays", days: [], hour: 6, minute: 0 }, null)).toEqual({ error: "Choose at least one weekday." });
    expect(await setFeedSchedule("no-such-feed", { kind: "hourly" }, null)).toEqual({ error: "You may not do that here." });
    acting.actor = w.actor(member, "member");
    expect(await setFeedSchedule(id, { kind: "hourly" }, null)).toEqual({ error: "Only Owners and Admins manage Feeds." });
  });
});
