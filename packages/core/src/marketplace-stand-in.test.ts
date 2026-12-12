// Publishing from end to end against the stand-in (spec 0073): what a page and a server send, and what comes back, pass
// the checks both sides share.
import { checkHandOverStatus, checkMarketplaceAnswer, marketplaceSearchPath, STATUS_PATH, type HandOverStatus, type MarketplaceListing, type MarketplaceSearch } from "@ziffr/pack/marketplace";
import { HAND_OVER_LIMITS, handOverFields, newToken, readStatusKeyMessage } from "@ziffr/pack/marketplace-publish";
import { marketplaceStandIn, type StandInMove } from "./test/marketplace-stand-in";

const ZIFFR = "https://ziffr.acme.example";
const MARKETPLACE = "https://marketplace.example";
const file = (id = "unpublished/shop", change: Record<string, unknown> = {}) =>
  JSON.stringify(
    {
      format: "ziffr.pack/1", id, name: "Shop", version: "1.0.0", summary: "Orders and revenue.", author: { name: "Someone" }, license: "MIT",
      contents: { metrics: [{ key: "orders", metric: { format: "ziffr.metric/1", name: "Orders", period: "week", aggregation: "sum", polarity: "higher" } }] },
      ...change,
    },
    null,
    2,
  );

/** The page's part: hands `sent` over and takes the Status Key from the window's message. `browser` is what the window
 * holds afterwards: the address of its later steps and its `Cookie` header. */
function publish(marketplace: ReturnType<typeof marketplaceStandIn>, sent: string, origin = ZIFFR) {
  const nonce = newToken();
  const fields = handOverFields(sent, origin, nonce);
  if (!fields.ok) throw new Error(fields.problems[0].message);
  const window = {};
  const result = marketplace.handOver(new URLSearchParams(fields.value).toString(), origin);
  if (!result.ok) return { result, statusKey: null, browser: null };
  expect(result.targetOrigin).toBe(origin);
  const browser = [result.page, result.setCookie.split(";")[0]] as const;
  return { result, browser, statusKey: readStatusKeyMessage({ origin: MARKETPLACE, source: window, data: result.data }, { marketplace: MARKETPLACE, window, nonce }) };
}

/** The server's part: asks for the status and holds the answer to the contract and to the file handed over. */
function ask(marketplace: ReturnType<typeof marketplaceStandIn>, statusKey: string, sent: string): { status: HandOverStatus; file: string } {
  const request = JSON.stringify({ statusKey });
  expect(checkMarketplaceAnswer("statusRequest", request).ok).toBe(true);
  const answer = marketplace.answer(STATUS_PATH, request);
  expect(answer.status).toBe(200);
  const read = checkHandOverStatus(answer.body, sent);
  if (!read.ok) throw new Error(read.problems.map((p) => `${p.path} ${p.message}`).join("\n"));
  return { status: read.value, file: read.file };
}

describe("publishing against the stand-in Marketplace", () => {
  it("takes a first version through every state", () => {
    const marketplace = marketplaceStandIn();
    const sent = file();
    const handedOver = publish(marketplace, sent);
    const statusKey = handedOver.statusKey!;
    expect(ask(marketplace, statusKey, sent)).toMatchObject({ status: { state: "waiting-for-person", id: "unpublished/shop" }, file: sent });

    marketplace.confirm(...handedOver.browser!);
    const named = file("someone/shop");
    expect(ask(marketplace, statusKey, sent)).toMatchObject({ status: { state: "waiting-for-signer", id: "someone/shop" }, file: named });

    const moves: StandInMove[] = [
      { state: "held", reasons: ["The first Starter Kit of a new creator."] },
      { state: "refused", findings: [{ path: "contents", message: "Holds the same as another Starter Kit." }] },
      { state: "published" },
      { state: "withdrawn", reason: "It copied another Starter Kit." },
    ];
    for (const move of moves) {
      marketplace.move(statusKey, move);
      // The page keeps the text it sent; the answer is held to that, whatever the handle is by now.
      expect(ask(marketplace, statusKey, sent).status).toMatchObject(move);
      expect(ask(marketplace, statusKey, named).status).toMatchObject(move);
    }
    marketplace.move(statusKey, { state: "expired" });
    expect(ask(marketplace, statusKey, sent).status).toEqual({ state: "expired" });
  });

  it("makes Ziffr's own Starter Kits wait for their release", () => {
    const marketplace = marketplaceStandIn({ handle: "ziffr" });
    const sent = file("ziffr/shop");
    const { statusKey, browser } = publish(marketplace, sent);
    marketplace.confirm(...browser!);
    expect(ask(marketplace, statusKey!, sent).status.state).toBe("waiting-for-release");
  });

  it("drops a Hand-over nobody confirmed after an hour", () => {
    let clock = 0;
    const marketplace = marketplaceStandIn({ now: () => clock });
    const sent = file();
    const handedOver = publish(marketplace, sent);
    const statusKey = handedOver.statusKey!;
    clock = HAND_OVER_LIMITS.unconfirmedSeconds * 1000 - 1;
    expect(ask(marketplace, statusKey, sent).status.state).toBe("waiting-for-person");
    clock += 1;
    expect(ask(marketplace, statusKey, sent).status.state).toBe("expired");
    expect(marketplace.open(...handedOver.browser!)).toBeNull();
    expect(() => marketplace.confirm(...handedOver.browser!)).toThrow();
  });

  it("lets only the browser that posted continue a Hand-over", () => {
    const marketplace = marketplaceStandIn();
    // A program posts a file and writes the Origin header itself, then sends its window's address to a publisher.
    const fields = handOverFields(file(), ZIFFR, newToken());
    if (!fields.ok) throw new Error(fields.problems[0].message);
    const forged = marketplace.handOver(new URLSearchParams(fields.value).toString(), ZIFFR);
    if (!forged.ok) throw new Error("The stand-in refused it.");
    expect(forged.setCookie).toMatch(/^__Host-[^=;]+=[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=3600$/);
    const [name] = forged.setCookie.split("=");
    // The publisher's browser holds the cookie of a Hand-over of its own, which opens that one only.
    const own = publish(marketplace, file("unpublished/club")).browser!;
    for (const cookies of ["", own[1], `${name}=${newToken()}`]) {
      expect(marketplace.open(forged.page, cookies)).toBeNull();
      expect(() => marketplace.confirm(forged.page, cookies)).toThrow();
    }
    expect(ask(marketplace, forged.statusKey, file()).status.state).toBe("waiting-for-person");
    // The browser that posted continues, also on a later step and beside other cookies.
    const cookie = forged.setCookie.split(";")[0];
    expect(marketplace.open(forged.page, `${own[1]}; ${cookie}`)).toMatchObject({ origin: ZIFFR, data: forged.data });
    marketplace.confirm(forged.page, cookie);
    expect(ask(marketplace, forged.statusKey, file()).status.state).toBe("waiting-for-signer");
  });

  it("gives each Hand-over a key of its own, which reads that one only", () => {
    const marketplace = marketplaceStandIn();
    const first = file();
    const second = file("unpublished/club");
    const keys = [publish(marketplace, first).statusKey!, publish(marketplace, second).statusKey!];
    expect(keys[0]).not.toBe(keys[1]);
    expect(checkHandOverStatus(marketplace.answer(STATUS_PATH, JSON.stringify({ statusKey: keys[0] })).body, second).ok).toBe(false);
  });

  it("gives no key for a file that fails the checks or is another publisher's, and says why in the contract's findings", () => {
    const marketplace = marketplaceStandIn();
    for (const sent of [file("unpublished/shop", { license: "Other" }), file("thief/shop")]) {
      const { result, statusKey } = publish(marketplace, sent);
      expect(statusKey).toBeNull();
      if (result.ok) throw new Error("The stand-in took it.");
      const refused = JSON.stringify({ state: "refused", id: "unpublished/shop", version: "1.0.0", sha256: "0".repeat(64), findings: result.findings });
      expect(checkMarketplaceAnswer("status", refused).ok).toBe(true);
    }
  });

  it("answers nothing about a key it does not know, a request outside the contract or another path", () => {
    const marketplace = marketplaceStandIn();
    expect(marketplace.answer(STATUS_PATH, JSON.stringify({ statusKey: newToken() })).status).toBe(404);
    expect(marketplace.answer(STATUS_PATH, JSON.stringify({ statusKey: newToken(), workspace: "Acme" })).status).toBe(400);
    expect(marketplace.answer("v1/publish", "{}").status).toBe(404);
  });
});

describe("the stand-in's list (spec 0072)", () => {
  const stocked = () => {
    const marketplace = marketplaceStandIn();
    const add = (id: string, change: Record<string, unknown> = {}, said = {}) => marketplace.publish(file(id, change), said);
    return { marketplace, add };
  };
  const list = (marketplace: ReturnType<typeof marketplaceStandIn>, search: MarketplaceSearch = {}) => {
    const answer = marketplace.answer(marketplaceSearchPath(search));
    expect(answer.status).toBe(200);
    const read = checkMarketplaceAnswer<{ packs: MarketplaceListing[] }>("packs", answer.body);
    expect(read.ok ? [] : read.problems).toEqual([]);
    return read.ok ? read.value.packs : [];
  };
  const ids = (listed: MarketplaceListing[]) => listed.map((l) => l.id);
  const tagged = { tags: ["Retail"], ziffr: ">=0.22" };

  it("names each Starter Kit in the newest version the asker can read", () => {
    const { marketplace, add } = stocked();
    add("a/shop");
    add("a/shop", { version: "1.1.0", ...tagged });
    add("a/new", tagged);
    expect(list(marketplace, { ziffr: "0.22.0" }).map((l) => [l.id, l.version, l.tags])).toEqual([["a/new", "1.0.0", ["Retail"]], ["a/shop", "1.1.0", ["Retail"]]]);
    // A request that states no Ziffr is from before Pack Tags.
    expect(list(marketplace).map((l) => [l.id, l.version, l.tags])).toEqual([["a/shop", "1.0.0", undefined]]);
    const updates = (ziffr: string) => JSON.parse(marketplace.answer("v1/updates", JSON.stringify({ ziffr, installed: [{ id: "a/shop", version: "1.0.0" }] })).body).updates;
    expect(updates("0.22.0")).toEqual([{ id: "a/shop", version: "1.1.0" }]);
    expect(updates("0.21.0")).toEqual([]);
    marketplace.withdraw("a/shop", "1.1.0");
    expect(list(marketplace, { ziffr: "0.22.0" }).map((l) => l.version)).toEqual(["1.0.0", "1.0.0"]);
  });

  it("leaves out Starter Kits that name other values, and lists those naming nothing after the others", () => {
    const { marketplace, add } = stocked();
    const forWhom = (audience: object) => ({ audience, ziffr: ">=0.22" });
    add("a/both", forWhom({ industries: ["saas"], functions: ["sales"] }));
    add("a/none");
    add("a/one", forWhom({ functions: ["sales"] }));
    add("a/other", forWhom({ industries: ["saas"], functions: ["finance"] }));
    expect(ids(list(marketplace, { ziffr: "0.22.0", industry: "saas", function: "sales" }))).toEqual(["a/both", "a/one", "a/none"]);
  });

  it("matches words and one Starter Kit Tag, and answers only First Steps' sets when asked", () => {
    const { marketplace, add } = stocked();
    add("a/tagged", tagged, { firstSteps: true, topics: ["money"] });
    add("a/plain", { summary: "Retail numbers." });
    const asks = { ziffr: "0.22.0" };
    expect(ids(list(marketplace, { ...asks, q: "retail" }))).toEqual(["a/plain", "a/tagged"]);
    expect(ids(list(marketplace, { ...asks, tag: "retail" }))).toEqual(["a/tagged"]);
    expect(list(marketplace, { ...asks, firstSteps: true })).toMatchObject([{ id: "a/tagged", firstSteps: true, topics: ["money"] }]);
    expect(marketplace.answer("v1/packs?workspace=Acme").status).toBe(400);
    expect(marketplace.answer("v1/packs?tag=aa&tag=bb").status).toBe(400);
  });

  it("sends a description only for a Starter Kit whose description the moderator replaced", () => {
    const { marketplace, add } = stocked();
    add("a/kept");
    add("a/replaced");
    marketplace.replaceDescription("a/replaced", "Orders, week by week.");
    expect(list(marketplace).map((l) => [l.id, l.description, l.summary])).toEqual([["a/replaced", "Orders, week by week.", "Orders and revenue."], ["a/kept", undefined, "Orders and revenue."]]);
  });

  it("holds every Featured Starter Kit in the list without a search, and never a withdrawn one", () => {
    const { marketplace, add } = stocked();
    for (let i = 0; i < 52; i++) add(`a/p${i}`);
    marketplace.feature("a/p0", 1, "A good start.");
    const listed = list(marketplace);
    expect(listed).toHaveLength(50);
    expect(listed.at(-1)).toMatchObject({ id: "a/p0", featured: { rank: 1, line: "A good start." } });
    expect(ids(list(marketplace, { q: "shop" }))).not.toContain("a/p0");
    marketplace.withdraw("a/p0");
    expect(list(marketplace).filter((l) => l.featured)).toEqual([]);
  });
});
