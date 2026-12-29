import { describe, expect, it } from "vitest";
import { packVoucher } from "./pack-voucher";

describe("packVoucher", () => {
  it("says what was done with a signed Pack: the handle, and that no person reviewed it", () => {
    const v = packVoucher({ id: "northwind/saas", signed: true, fromMarketplace: true, hasLogo: true });
    expect(v.vouched).toBe(true);
    expect(v.lines).toEqual(["Published through the Marketplace as @northwind. Checked by program. No person reviewed it."]);
  });
  it("says otherwise only for a version the statement says a moderator looked at", () => {
    expect(packVoucher({ id: "northwind/saas", signed: true, fromMarketplace: true, hasLogo: false, reviewed: true }).lines).toEqual(["Published through the Marketplace as @northwind. Checked by program."]);
    expect(packVoucher({ id: "northwind/saas", signed: false, fromMarketplace: false, hasLogo: false, reviewed: true }).lines.join(" ")).not.toContain("Checked by program");
  });
  it("says an uploaded file is self-declared, and shows its id as written", () => {
    const v = packVoucher({ id: "northwind/saas", signed: false, fromMarketplace: false, hasLogo: true });
    expect(v.vouched).toBe(false);
    expect(v.lines[0]).toMatch(/^Uploaded file\. The Marketplace did not check it\./);
    expect(v.lines[1]).toContain("northwind/saas");
    expect(v.lines).toHaveLength(2);
  });
  it("names the sender of a Kit Offer instead of calling it an uploaded file", () => {
    expect(packVoucher({ id: "northwind/saas", signed: false, fromMarketplace: false, hasLogo: false, sentBy: "Fabrikam" }).lines[0]).toBe("Sent by Fabrikam. The Marketplace did not check it. Its name is what the file says about itself.");
  });
  it("says an unsigned file that claims to be from Ziffr is not", () => {
    const v = packVoucher({ id: "ziffr/saas-metrics", signed: false, fromMarketplace: false, hasLogo: false });
    expect(v.lines.at(-1)).toBe("This file says it is from Ziffr. It is not signed by the Marketplace.");
  });
  it("an upload never reads as vouched, even when it says it is signed", () => {
    expect(packVoucher({ id: "ziffr/x", signed: true, fromMarketplace: false, hasLogo: true }).vouched).toBe(false);
  });
  it("says one of Ziffr's own Packs comes with this version, and only when the app says so and it is signed", () => {
    expect(packVoucher({ id: "ziffr/sales", signed: true, fromMarketplace: false, hasLogo: false, included: true })).toEqual({ vouched: true, picture: "ziffr", lines: ["From Ziffr."] });
    expect(packVoucher({ id: "ziffr/sales", signed: false, fromMarketplace: false, hasLogo: false, included: true }).vouched).toBe(false);
  });
  it("gives Ziffr's mark and one calm line to a Pack the Marketplace signed as @ziffr, whatever logo it carries", () => {
    for (const hasLogo of [true, false]) {
      expect(packVoucher({ id: "ziffr/saas", author: "Ziffr", signed: true, fromMarketplace: true, hasLogo })).toEqual({ vouched: true, picture: "ziffr", lines: ["Published through the Marketplace as @ziffr. Checked by program. No person reviewed it."] });
    }
  });
  it("gives no impostor the mark, nor the picture its file carries", () => {
    const impostors = [
      { id: "ziffr/saas", author: "Ziffr", signed: false, fromMarketplace: false },
      { id: "ziffr/saas", author: "Ziffr", signed: false, fromMarketplace: true },
      { id: "ziffr/saas", author: "Ziffr", signed: true, fromMarketplace: false },
      { id: "mallory/saas", author: "Ziffr", signed: false, fromMarketplace: false },
      { id: "mallory/saas", author: "The ZIFFR team", signed: true, fromMarketplace: true },
      { id: "ziffr-labs/saas", author: "Ziffr", signed: true, fromMarketplace: true },
    ];
    for (const p of impostors) expect(packVoucher({ ...p, hasLogo: true }).lines.join(" ")).not.toMatch(/^From Ziffr/);
    for (const p of impostors) expect(packVoucher({ ...p, hasLogo: true })).toMatchObject({ picture: "none" });
    expect(packVoucher({ id: "northwind/saas", author: "Northwind", signed: false, fromMarketplace: false, hasLogo: true })).toMatchObject({ picture: "file" });
  });
});
