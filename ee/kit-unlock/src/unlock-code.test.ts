// The Unlock Code check: genuine codes pass; anything changed, foreign, oversized or misshapen does not. Keys are made here.
import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { describe, expect, it } from "vitest";
import { checkUnlockCode, MAX_CODE_CHARS } from "./unlock-code";
import { UNLOCK_KEYS } from "./unlock-keys";

const pair = generateKeyPairSync("ed25519");
const keys = [{ kid: "t1", publicKey: pair.publicKey.export({ format: "jwk" }).x as string }];
const want = { number: "ZF-2345-6789-ABCD-EFGH", kitId: "acme/crm" };

function code(payload: string, kid = "t1", key: KeyObject = pair.privateKey) {
  const p = Buffer.from(payload).toString("base64url");
  return `ZU1.${kid}.${p}.${sign(null, Buffer.from(`ziffr-unlock-v1.${kid}.${p}`), key).toString("base64url")}`;
}
const good = (extra: object = {}) => code(JSON.stringify({ n: want.number, k: want.kitId, ...extra }));
const reason = (typed: unknown) => { const r = checkUnlockCode(typed, want, keys); return r.ok ? "ok" : r.reason; };

describe("checkUnlockCode", () => {
  it("takes a genuine code, with or without an end date, however it was wrapped", () => {
    expect(checkUnlockCode(good(), want, keys)).toMatchObject({ ok: true, endsOn: null });
    const dated = good({ e: "2030-01-31" });
    expect(checkUnlockCode(` ${dated.slice(0, 40)}\n${dated.slice(40)} `, want, keys)).toEqual({ ok: true, code: dated, endsOn: "2030-01-31" });
  });
  it("refuses another number, kit or key", () => {
    expect(reason(code(JSON.stringify({ n: "ZF-9999-9999-9999-9999", k: want.kitId })))).toBe("other_number");
    expect(reason(code(JSON.stringify({ n: want.number, k: "acme/other" })))).toBe("other_kit");
    expect(reason(code(JSON.stringify({ n: want.number, k: want.kitId }), "t2"))).toBe("unknown_key");
    expect(reason(code(JSON.stringify({ n: want.number, k: want.kitId }), "t1", generateKeyPairSync("ed25519").privateKey))).toBe("signature");
  });
  it("refuses a changed payload", () => {
    const [v, kid, , s] = good().split(".");
    const forged = Buffer.from(JSON.stringify({ n: want.number, k: "acme/more" })).toString("base64url");
    expect(reason([v, kid, forged, s].join("."))).toBe("signature");
  });
  it("refuses anything but the exact shape, even when signed", () => {
    for (const typed of [undefined, 7, "", "ZU1.t1.x", `${good()}.x`, good().replace("ZU1", "ZU2"), `${good()}=`, "A".repeat(MAX_CODE_CHARS + 1), `${good()}${" ".repeat(1000)}`]) expect(reason(typed)).toBe("shape");
    for (const extra of [{ e: "2030-02-30" }, { e: "soon" }, { e: null }, { more: 1 }]) expect(reason(good(extra))).toBe("shape");
    expect(reason(code("null"))).toBe("shape");
    expect(reason(code("not json"))).toBe("shape");
    expect(reason(code(`{"k":"${want.kitId}","n":"${want.number}"}`))).toBe("shape");
  });
  it("ships only usable public keys, and no id twice", () => {
    expect(new Set(UNLOCK_KEYS.map((k) => k.kid)).size).toBe(UNLOCK_KEYS.length);
    for (const k of UNLOCK_KEYS) {
      expect(k.kid).toMatch(/^[a-z0-9-]{1,32}$/);
      expect(Buffer.from(k.publicKey, "base64url")).toHaveLength(32);
    }
  });
});
