// Publishing from end to end against the stand-in (spec 0073): what a page and a server send, and what comes back, pass
// the checks both sides share.
import { checkHandOverStatus, checkMarketplaceAnswer, STATUS_PATH, type HandOverStatus } from "@ziffr/pack/marketplace";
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
      { state: "held", reasons: ["The first Pack of a new creator."] },
      { state: "refused", findings: [{ path: "contents", message: "Holds the same as another Pack." }] },
      { state: "published" },
      { state: "withdrawn", reason: "It copied another Pack." },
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

  it("makes Ziffr's own Packs wait for their release", () => {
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
