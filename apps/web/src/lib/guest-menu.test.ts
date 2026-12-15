// A Guest's shorter menu (#3086): the rows per role and per count of what waits.
import { describe, expect, it } from "vitest";
import { forGuest } from "./guest-menu";

const all = ["/dashboards", "/metrics", "/schedule", "/decks", "/analyze"].map((href) => ({ href }));
const hrefs = (r: { href: string }[]) => r.map((l) => l.href);

describe("forGuest", () => {
  it("gives a Guest Dashboards and Decks, and Schedule only when something waits", () => {
    expect(hrefs(forGuest(all, true, 0))).toEqual(["/dashboards", "/decks"]);
    expect(hrefs(forGuest(all, true, 2))).toEqual(["/dashboards", "/schedule", "/decks"]);
  });
  it("leaves Home out for a Guest", () => expect(forGuest([{ href: "/" }, { href: "/dashboards" }], true, 1)).toEqual([{ href: "/dashboards" }]));
  it.each([false, undefined])("gives everyone else the full list (guest %s)", (guest) => expect(hrefs(forGuest(all, guest, 0))).toEqual(hrefs(all)));
});
