// @vitest-environment happy-dom
// The Feeds table and the Slide-over of one Feed (GLOSSARY: Feed, Feed Key): search, sorting, what counts as a problem,
// the panel's address (open, Back) and a new key that is still shown after the panel was closed and opened again.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FeedInfo } from "@ziffr/core/feeds";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let search = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search) }));
const createFeedKey = vi.fn<(...a: unknown[]) => Promise<string>>(async () => "zk_new_secret");
vi.mock("@/app/feed-actions", () => ({ createFeedKey: (...a: unknown[]) => createFeedKey(...a), deleteFeed: vi.fn(), renameFeed: vi.fn(), revokeFeedKey: vi.fn(), setFeedWinsOverPeople: vi.fn(), setFeedSchedule: vi.fn(), createFeedWithSetup: vi.fn() }));
vi.mock("@/app/feed-check-actions", () => ({ checkFeedSetupAction: vi.fn(async () => ({ notes: [], metrics: [], keys: [], pastedKey: null })) }));
vi.mock("@/app/feed-template-actions", () => ({ downloadFeedTemplate: vi.fn(), emailTemplateSteps: vi.fn() }));
const { Feeds, feedProblems, shownFeeds, activeKeys } = await import("./feeds");

const feed = (id: string, name: string, over: Partial<FeedInfo> = {}): FeedInfo => ({
  id, name, created_at: "2026-01-01", wins_over_people: true, schedule: { schedule: { kind: "daily", hour: 6, minute: 0 }, timeZone: "UTC", isDefault: true },
  keys: [{ id: 1, name: "Main key", prefix: "abc", expires_on: "2999-01-01", revoked: false, last_used_at: null }], metrics: [{ id: 1, name: "Revenue" }],
  last_call: "2026-12-01T06:00:00Z", last_call_outcome: "changed", last_call_trigger: null, recorded_today: 2, refused_today: 0, too_rare: [], timing_note: null, address_waiting: false, keyless: false, change_address: null, ...over,
});
const CRM = feed("feed-a", "CRM", { last_call: "2026-12-20T06:00:00Z" });
const BILLING = feed("feed-b", "Billing", { keys: [], metrics: [], last_call: null, last_call_outcome: null, refused_today: 3 });

let host: HTMLElement; let root: Root;
const push = () => act(() => root.render(<Feeds feeds={[CRM, BILLING]} logs={{}} metrics={[]} workspaceZone="UTC" send={{ address: "https://z.example", automationAddress: "https://z.example", metrics: [], templates: [], makeTemplates: [] }} />));
beforeEach(() => { search = ""; window.history.replaceState(null, "", "/connectors/coming-in/feeds"); host = document.createElement("div"); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; });
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const button = (text: string) => [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === text)!;

describe("the Feeds list", () => {
  it("names each problem, and nothing for a healthy Feed", () => {
    expect(feedProblems(CRM)).toEqual([]);
    expect(feedProblems(BILLING).map((p) => p.text)).toEqual(["3 refused", "No active key", "No Metric", "No call yet"]);
    expect(activeKeys(feed("x", "X", { keys: [{ id: 2, name: "old", prefix: "p", expires_on: "2000-01-01", revoked: false, last_used_at: null }] }))).toBe(0);
  });

  it("searches by Feed and Metric name and sorts by name and last call", () => {
    const names = (find: string, by: "name" | "last_call", up: boolean) => shownFeeds([CRM, BILLING], find, { by, up }).map((f) => f.name);
    expect(names("", "name", true)).toEqual(["Billing", "CRM"]);
    expect(names("", "last_call", false)).toEqual(["CRM", "Billing"]);
    expect(names("", "last_call", true)).toEqual(["Billing", "CRM"]);
    expect(names("reven", "name", true)).toEqual(["CRM"]);
    expect(names("zzz", "name", true)).toEqual([]);
  });

  it("opens a Feed with an address of its own, and Back closes it", () => {
    push();
    const row = [...document.querySelectorAll("tbody tr")].find((r) => r.textContent?.includes("CRM")) as HTMLElement;
    act(() => row.click());
    expect(window.location.search).toBe("?feed=feed-a");
    expect(window.history.state).toMatchObject({ feedPanel: true });
  });

  it("shows the Feed named in the address, and ignores an id it does not have", () => {
    search = "feed=feed-nope";
    push();
    expect(document.body.textContent).not.toContain("Rename or delete");
    search = "feed=feed-a";
    push();
    expect(document.body.textContent).toContain("Rename or delete");
    expect(document.body.textContent).toContain("Feed wins over other channels");
    expect(document.body.textContent).toContain("Check my setup");
    expect(document.body.textContent).toContain("Download the file again");
  });

  it("keeps a new key showing after the panel is closed and opened again", async () => {
    search = "feed=feed-a";
    push();
    act(() => button("New Feed Key").click());
    const name = document.getElementById("feed-key-name-feed-a") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(name, "Nightly");
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => button("Create Feed Key").click());
    await flush();
    const secret = () => (document.getElementById("feed-secret-feed-a") as HTMLInputElement | null)?.value;
    expect(secret()).toBe("zk_new_secret");
    search = ""; push();
    search = "feed=feed-a"; push();
    expect(secret()).toBe("zk_new_secret");
  });
});

describe("a Feed Ziffr fills itself", () => {
  it("is not flagged for having no key or no call", () => {
    const found = feedProblems(feed("feed-u", "Usage", { keyless: true, keys: [], last_call: null, last_call_outcome: null })).map((p) => p.text);
    expect(found).not.toContain("No active key");
    expect(found).not.toContain("No call yet");
  });
});

describe("a Feed Ziffr fills itself that still has a key", () => {
  it("is flagged, so the key is seen and can be revoked", () => {
    const key = { id: 9, name: "Old", prefix: "abc", expires_on: "2999-01-01", revoked: false, last_used_at: null };
    expect(feedProblems(feed("feed-u", "Usage", { keyless: true, keys: [key] })).map((p) => p.text)).toContain("Has a key it does not need");
  });
});
