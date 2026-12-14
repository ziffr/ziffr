import { describe, expect, it } from "vitest";
import {
  checkEmail, disposableDomains, dnsServers, isPublicMailDomain, FREE_MAIL_DOMAINS, hasSuspiciousDotPattern, isDisposableEmail, isGibberishEmail, isNameNumbersSpamPattern, isSuspiciousEmailPattern, mailDomainState, type MxResolver,
} from "../src/email-check.ts";

// No real DNS here: every lookup goes through a stub resolver.
const dnsErr = (code: string) => Object.assign(new Error(code), { code });
const resolver = (o: { mx?: unknown; a?: unknown; aaaa?: unknown }): MxResolver => {
  const run = <T>(v: unknown): Promise<T> => (v instanceof Error ? Promise.reject(v) : Promise.resolve((v ?? []) as T));
  return { resolveMx: () => run(o.mx), resolve4: () => run(o.a), resolve6: () => run(o.aaaa) };
};
const mailOk = resolver({ mx: [{ exchange: "mx.example.com", priority: 10 }] });
const list = new Set(["mailinator.com"]);
const check = (e: string, r: MxResolver = mailOk) => checkEmail(e, { resolver: r, disposable: list });

describe("address format and rules (ported from Trusted Codes)", () => {
  it("accepts ordinary addresses, including a plus", async () => {
    expect(await check("anna+news@example-company.de")).toEqual({ ok: true, kind: "business", mxChecked: 1 });
    expect(await check("john.smith@gmail.com")).toEqual({ ok: true, kind: "free_mail", mxChecked: 1 });
    expect(await check("alice-the-girl@yandex.ru")).toMatchObject({ ok: true });
  });
  it("refuses bad formats", async () => {
    for (const e of ["", "a@b", "a b@c.de", "a@b.c,d@e.fg", "<a@b.co>", "a@@b.co"]) expect(await check(e)).toMatchObject({ ok: false, error: "invalid_email", rule: "format" });
    expect(await checkEmail(5)).toMatchObject({ ok: false });
  });
  it("refuses a disposable domain and its subdomains, and free-hosting subdomains; lookalikes pass", async () => {
    expect(await check("anna@mailinator.com")).toMatchObject({ ok: false, error: "invalid_email", rule: "disposable" });
    expect(await check("anna.smith@inbox.mailinator.com")).toMatchObject({ rule: "disposable" });
    for (const e of ["carrie34@edithfun.42web.io", "anna.smith@shop.rf.gd", "a@x.y.epizy.com"]) expect(isDisposableEmail(e, list), e).toBe(true);
    for (const e of ["anna.smith@surf.gd", "anna.smith@my42web.io", "anna.smith@mail.firma.de", "anna@notmailinator.com"]) expect(isDisposableEmail(e, list), e).toBe(false);
  });
  it("the committed list is there, big, and does not hold the big free-mail providers", () => {
    const l = disposableDomains();
    expect(l.size).toBeGreaterThan(3000);
    expect(l.has("mailinator.com")).toBe(true);
    for (const d of ["gmail.com", "outlook.com", "gmx.de"]) expect(l.has(d), d).toBe(false);
  });
  it("name.digits spam shape: 4+ digits refused on free mail, a year or 1-3 digits allowed, never on a company domain", () => {
    expect(isNameNumbersSpamPattern("john.3467639@gmail.com")).toBe(true);
    expect(isNameNumbersSpamPattern("john.8765@gmail.com")).toBe(true);
    expect(isNameNumbersSpamPattern("john.123@gmail.com")).toBe(false);
    expect(isNameNumbersSpamPattern("john.2001@gmail.com")).toBe(false);
    expect(isNameNumbersSpamPattern("john.2100@gmail.com")).toBe(true);
    expect(isNameNumbersSpamPattern("johnsmith1985@gmail.com")).toBe(false);
    expect(isNameNumbersSpamPattern("johnsmith12345@gmail.com")).toBe(true);
    expect(isNameNumbersSpamPattern("john.3467639@example-company.de")).toBe(false);
    for (const d of ["gmx.de", "web.de", "icloud.com"]) expect(isNameNumbersSpamPattern(`prestonjefferson.84512@${d}`), d).toBe(true);
    for (const d of ["yandex.com", "yandex.ru", "yandex.ua", "yandex.by", "ya.ru"]) expect(FREE_MAIL_DOMAINS.has(d), d).toBe(true);
  });
  it("gibberish: patterns 1 to 5 on every domain, pattern 6 on free mail only, birth years pass", () => {
    for (const e of ["abc123def456@firma.de", "xkcdbrtz@firma.de", "user83749271@firma.de", "qwertanna@firma.de", "annaaaaa@firma.de", "xk7fj3mqzt@gmail.com"]) expect(isGibberishEmail(e), e).toBe(true);
    expect(isGibberishEmail("jmueller2@firma.de")).toBe(false);
    expect(isGibberishEmail("fixuhafu689@firma.de")).toBe(false);
    for (const e of ["jmueller2@gmail.com", "fixuhafu689@gmx.de"]) expect(isGibberishEmail(e), e).toBe(true);
    for (const e of ["john.2001@gmail.com", "maria1985@gmail.com", "john.85@gmail.com", "anna.marie.7@gmx.de", "jo3hn.2001@gmail.com"].slice(0, 4)) expect(isGibberishEmail(e), e).toBe(false);
    expect(isGibberishEmail("jo3hn.2001@gmail.com")).toBe(true);
  });
  it("suspicious dots", () => {
    expect(hasSuspiciousDotPattern("f.ix.uh.a.fu.6.89@any-domain.com")).toBe(true);
    expect(hasSuspiciousDotPattern("anna.maria.mueller@googlemail.com")).toBe(false);
    expect(isSuspiciousEmailPattern("anna.maria.mueller@googlemail.com")).toBe(false);
  });
  it("an Apple relay address skips the gibberish rules", async () => {
    expect(await check("dpdcn3w8fb@privaterelay.appleid.com")).toMatchObject({ ok: true });
    expect(await check("dpdcn3w8fb@private.icloud.com")).toMatchObject({ ok: true });
  });
  it("refuses a gibberish address end to end with the generic code", async () => {
    expect(await check("fixuhafu689@gmail.com")).toEqual({ ok: false, error: "invalid_email", rule: "suspicious" });
  });
});

describe("the mail-domain check", () => {
  it("accepts an MX record, or an A or AAAA record as the fallback", async () => {
    expect(await mailDomainState("d.example", mailOk)).toBe("ok");
    expect(await mailDomainState("d.example", resolver({ mx: dnsErr("ENODATA"), a: ["192.0.2.1"] }))).toBe("ok");
    expect(await mailDomainState("d.example", resolver({ mx: [], a: dnsErr("ENODATA"), aaaa: ["2001:db8::1"] }))).toBe("ok");
  });
  it("refuses NXDOMAIN and a domain with no records at all, with the same generic invalid_email", async () => {
    expect(await check("a.person@nowhere-company.com", resolver({ mx: dnsErr("ENOTFOUND"), a: dnsErr("ENOTFOUND"), aaaa: dnsErr("ENOTFOUND") }))).toEqual({ ok: false, error: "invalid_email", rule: "dns" });
    expect(await check("a.person@empty-company.com", resolver({ mx: [], a: [], aaaa: [] }))).toMatchObject({ error: "invalid_email", rule: "dns" });
  });
  it("a null MX (RFC 7505) means the domain takes no mail", async () => {
    expect(await mailDomainState("d.example", resolver({ mx: [{ exchange: "", priority: 0 }] }))).toBe("none");
  });
  it("accepts and marks mx_checked 0 when DNS times out or errors", async () => {
    expect(await check("anna.maria@example-company.de", resolver({ mx: dnsErr("ETIMEOUT") }))).toEqual({ ok: true, kind: "business", mxChecked: 0 });
    expect(await check("anna.maria@example-company.de", resolver({ mx: dnsErr("ESERVFAIL") }))).toMatchObject({ ok: true, mxChecked: 0 });
    expect(await check("anna.maria@example-company.de", resolver({ mx: [], a: dnsErr("ECONNREFUSED"), aaaa: [] }))).toMatchObject({ ok: true, mxChecked: 0 });
  });
  it("gives up after the timeout when the resolver never answers", async () => {
    const slow: MxResolver = { resolveMx: () => new Promise(() => {}), resolve4: () => new Promise(() => {}), resolve6: () => new Promise(() => {}) };
    expect(await mailDomainState("d.example", slow, 30)).toBe("unknown");
  });
});

describe("internal and reserved names are never looked up", () => {
  const spy = () => { const calls: string[] = []; const r: MxResolver = { resolveMx: async (d) => { calls.push(d); return [{ exchange: "mx.x.com", priority: 1 }]; }, resolve4: async (d) => { calls.push(d); return ["1.1.1.1"]; }, resolve6: async () => [] }; return { r, calls }; };
  it("refuses with the same invalid_email as a missing domain, and makes no lookup", async () => {
    for (const d of ["foo.internal", "host.ts.net", "a.b.ts.net", "localhost", "intranet", "printer.lan", "db.svc", "x.default.svc.cluster.local", "box.home.arpa", "a.corp", "[127.0.0.1]", "127.0.0.1", "10.0.0.5", "::1", "x.local", "nodots"]) {
      const { r, calls } = spy();
      const out = await checkEmail(`anna.maria@${d}`, { resolver: r, disposable: list });
      expect(out, d).toMatchObject({ ok: false, error: "invalid_email" });
      expect(calls, d).toEqual([]);
    }
  });
  it("a refused internal name and a domain with no mail look the same to the visitor", async () => {
    const none = await check("anna.maria@nowhere-company.com", resolver({ mx: dnsErr("ENOTFOUND"), a: dnsErr("ENOTFOUND"), aaaa: dnsErr("ENOTFOUND") }));
    const internal = await check("anna.maria@foo.internal");
    expect({ ok: none.ok, error: (none as { error: string }).error }).toEqual({ ok: internal.ok, error: (internal as { error: string }).error });
  });
  it("a normal domain still passes, and isPublicMailDomain agrees", async () => {
    expect(await check("anna.maria@example-company.de")).toMatchObject({ ok: true });
    expect(["example-company.de", "mail.firma.co.uk", "gmail.com"].every(isPublicMailDomain)).toBe(true);
  });
  it("DNS_SERVERS: public defaults, a valid override, a bad value falls back", () => {
    expect(dnsServers({})).toEqual(["1.1.1.1", "8.8.8.8"]);
    expect(dnsServers({ DNS_SERVERS: "9.9.9.9, 1.0.0.1" })).toEqual(["9.9.9.9", "1.0.0.1"]);
    expect(dnsServers({ DNS_SERVERS: "evil.example" })).toEqual(["1.1.1.1", "8.8.8.8"]);
  });
});
