import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { listKitFavourites, setKitFavourite, KitFavouriteRefused, MAX_KIT_FAVOURITES } from "./kit-favourites";
import { workspace } from "./test/db-fixtures";

let w: Awaited<ReturnType<typeof workspace>>;
beforeAll(async () => { w = await workspace("Kit favourites"); });
afterAll(async () => { await w.cleanup(); });

const member = async () => w.actor(await w.person("member"), "member");

describe("Favourite Starter Kits", () => {
  it("are each person's own", async () => {
    const [a, b] = [await member(), await member()];
    await setKitFavourite(a, "ziffr/sales", true);
    await setKitFavourite(a, "ziffr/sales", true);
    await setKitFavourite(a, "ziffr/finance", true);
    await setKitFavourite(a, "ziffr/finance", false);
    expect(await listKitFavourites(a)).toEqual(["ziffr/sales"]);
    expect(await listKitFavourites(b)).toEqual([]);
  });

  it("refuses a Guest and an id that is none", async () => {
    const guest = w.actor(await w.person("guest"), "guest");
    expect(await listKitFavourites(guest)).toEqual([]);
    await expect(setKitFavourite(guest, "ziffr/sales", true)).rejects.toThrow(Forbidden);
    await expect(setKitFavourite(await member(), "not an id", true)).rejects.toThrow(KitFavouriteRefused);
  });

  it("holds no more than the limit", async () => {
    const actor = await member();
    for (let i = 0; i < MAX_KIT_FAVOURITES; i++) await setKitFavourite(actor, `someone/kit-${i}`, true);
    await expect(setKitFavourite(actor, "someone/one-more", true)).rejects.toThrow(KitFavouriteRefused);
  }, 60_000);
});
