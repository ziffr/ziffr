// The Tips' moving pictures (GLOSSARY: Tip; spec 0091): each is a file of this app, small enough for an email, and loads
// without sign-in. Nothing else below /tips is opened by that.
import { statSync } from "node:fs";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { describe, expect, it } from "vitest";
import { TIPS } from "@ziffr/core/tips-list";
import { config } from "./middleware";

/** Tips whose moving picture is not recorded yet; take one out when its file comes. */
const NO_PICTURE_YET = ["pack", "report", "your-way", "colleagues", "history", "assistant-ideas"];

const asksSignIn = (url: string) => unstable_doesMiddlewareMatch({ config, url });

describe("the Tips' moving pictures", () => {
  it("are there for every Tip that has one by now, under 1 MB, with words of their own, and load without sign-in", () => {
    expect(TIPS.filter((t) => !t.picture).map((t) => t.id)).toEqual(NO_PICTURE_YET);
    for (const { id, picture } of TIPS.filter((t) => !NO_PICTURE_YET.includes(t.id))) {
      expect(picture?.path, id).toBe(`/tips/${id}.gif`);
      expect(picture!.alt.length, id).toBeGreaterThan(20);
      expect(statSync(new URL(`../public${picture!.path}`, import.meta.url)).size, id).toBeLessThan(1_000_000);
      expect(asksSignIn(picture!.path), id).toBe(false);
    }
  });

  it("open nothing else", () => {
    for (const path of ["/tips", "/tips/reply", "/tips/a/b.gif", "/tips/reply.gif/more", "/metrics/reply.gif", "/reply.gif"]) expect(asksSignIn(path), path).toBe(true);
  });
});
