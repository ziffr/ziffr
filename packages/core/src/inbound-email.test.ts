// Which server name vouches for a sender, and how the verdict headers are found, without a database
// (spec 0083, #1830; GLOSSARY: Mailbox).
import { afterEach, describe, expect, it, vi } from "vitest";
import { authservFor, senderFailed, senderVerified } from "./inbound-email";
import { mailboxKey } from "./mailbox";
import { MAILBOX_AUTHSERV_FOR_SETTING, MAILBOX_AUTHSERV_SETTING } from "./installation-catalogue";

const BOX = { ZIFFR_MAILBOX_ADDRESS: "ziffr@mail.example.test", ZIFFR_MAILBOX_HOST: "imap.example.test", ZIFFR_MAILBOX_USER: "u", ZIFFR_MAILBOX_PASSWORD: "p" };
const FORWARD = { ZIFFR_INBOUND_AUTHSERV_ID: "mx.forwarder.test" };
const MAILBOX_ADDRESS = "ziffr@mail.example.test";

afterEach(() => vi.unstubAllEnvs());

describe("authservFor", () => {
  it("never takes the forwarding provider's name for a mailbox reply", () => {
    expect(authservFor({ ...BOX, ...FORWARD }, MAILBOX_ADDRESS)).toBeUndefined();
  });
  it("takes the forward's own setting for the signed forward", () => {
    expect(authservFor({ ...BOX, ...FORWARD })).toBe("mx.forwarder.test");
  });
  it("takes a name confirmed for this very mailbox, and none confirmed for another", () => {
    const confirmed = { ...BOX, ...FORWARD, [MAILBOX_AUTHSERV_SETTING]: "mx.box.test", [MAILBOX_AUTHSERV_FOR_SETTING]: mailboxKey({ host: "imap.example.test", address: "ziffr@mail.example.test" }) };
    expect(authservFor(confirmed, MAILBOX_ADDRESS)).toBe("mx.box.test");
    expect(authservFor({ ...confirmed, ZIFFR_MAILBOX_HOST: "other.example.test" }, MAILBOX_ADDRESS)).toBeUndefined();
  });
  it("takes a name the server's environment sets", () => {
    vi.stubEnv(MAILBOX_AUTHSERV_SETTING, "mx.env.test");
    expect(authservFor({ ...BOX, ...FORWARD }, MAILBOX_ADDRESS)).toBe("mx.env.test");
  });
});

describe("a header whose name has space around it", () => {
  const padded = [{ key: " Authentication-Results", value: "mx.test; dmarc=fail header.from=example.test" }];
  it("is found the same way by both checks, and counts for neither", () => {
    expect(senderFailed(padded, "ann@example.test", "mx.test")).toBe(false);
    expect(senderVerified(padded, "ann@example.test", "mx.test")).toBe(false);
  });
  it("hides no exact one below it from the verdict of the topmost", () => {
    const below = [...padded, { key: "Authentication-Results", value: "mx.test; dmarc=fail header.from=example.test" }];
    expect(senderFailed(below, "ann@example.test", "mx.test")).toBe(false);
  });
});
