// The upload route (GLOSSARY: Spreadsheet Source; spec 0147): the key comes before the body, and the body has a ceiling.
import { beforeEach, describe, expect, it, vi } from "vitest";

const admit = vi.fn();
const receive = vi.fn();
const release = vi.fn();
vi.mock("@ziffr/core/spreadsheet-sources", () => ({ admitSpreadsheetUpload: admit, spreadsheetPorts: () => ({}) }));
vi.mock("@ziffr/core/spreadsheet-receiving", () => ({ receiveSpreadsheetFile: receive }));
const { POST } = await import("./route");

const form = (files: number, modified: string[] = []) => {
  const data = new FormData();
  for (let i = 0; i < files; i++) data.append("file", new Blob(["a,b"]), `f${i}.csv`);
  for (const m of modified) data.append("modified", m);
  return data;
};
const call = (body: BodyInit | ReadableStream, headers: Record<string, string> = { authorization: "Bearer zs_k" }) =>
  POST(new Request("http://x/api/v1/spreadsheet-files", { method: "POST", body, headers, duplex: "half" } as RequestInit));

beforeEach(() => {
  release.mockReset();
  admit.mockReset().mockResolvedValue({ release });
  receive.mockReset().mockResolvedValue({ ok: true, recorded: 2, held: 1, recognised: true });
});

describe("POST /api/v1/spreadsheet-files", () => {
  it("hands up to two files over, each with its time, and answers with counts only", async () => {
    const res = await call(form(2, ["2026-03-01T10:00:00Z", "not a time"]));
    expect([res.status, await res.json()]).toEqual([200, { recorded: 2, held: 1, recognised: true }]);
    const files = receive.mock.calls[0][1].files as { name: string; modified?: string }[];
    expect(files.map((f) => [f.name, f.modified])).toEqual([["f0.csv", "2026-03-01T10:00:00.000Z"], ["f1.csv", undefined]]);
  });

  it("refuses a wrong or revoked key without reading the body", async () => {
    admit.mockResolvedValue("wrong_key");
    const req = new Request("http://x/", { method: "POST", body: form(1), headers: { authorization: "Bearer zs_old" } });
    const res = await POST(req);
    expect([res.status, (await res.json()).error]).toEqual([401, { code: "unauthorized", message: "wrong_key" }]);
    expect(req.bodyUsed).toBe(false);
    expect(receive).not.toHaveBeenCalled();
  });

  it("refuses a call with no key, and one over the hourly limit", async () => {
    expect((await call(form(1), {})).status).toBe(401);
    expect(admit).not.toHaveBeenCalled();
    admit.mockResolvedValue("limited");
    const res = await call(form(1));
    expect([res.status, res.headers.get("retry-after")]).toEqual([429, "3600"]);
  });

  it("refuses a body that says it is too large, and one that turns out to be", async () => {
    const type = "multipart/form-data; boundary=b";
    expect((await call("x", { authorization: "Bearer k", "content-type": type, "content-length": String(100 * 1024 * 1024) })).status).toBe(413);
    let sent = 0;
    const endless = new ReadableStream({ pull: (c) => (sent++ < 50 ? c.enqueue(new Uint8Array(1024 * 1024)) : c.close()) });
    expect((await call(endless, { authorization: "Bearer k", "content-type": type })).status).toBe(413);
    expect(receive).not.toHaveBeenCalled();
  });

  it("refuses more than two files, none, and a body that is no form", async () => {
    for (const body of [form(3), form(0), "{}"]) expect((await call(body)).status).toBe(400);
    expect(receive).not.toHaveBeenCalled();
  });

  it("turns a delivery away without reading it when there is no place, and gives its place back however it ends", async () => {
    admit.mockResolvedValue("busy");
    const req = new Request("http://x/", { method: "POST", body: form(1), headers: { authorization: "Bearer k" } });
    const res = await POST(req);
    expect([res.status, res.headers.get("retry-after"), req.bodyUsed, release.mock.calls.length]).toEqual([429, "60", false, 0]);
    admit.mockResolvedValue({ release });
    await call(form(1));
    await call(form(3));
    receive.mockRejectedValue(new Error("x"));
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect((await call(form(1))).status).toBe(500);
    expect(release).toHaveBeenCalledTimes(3);
  });

  it("answers an unreadable file with its code only", async () => {
    receive.mockResolvedValue({ ok: false, refusal: "password_protected" });
    const res = await call(form(1));
    expect([res.status, (await res.json()).error]).toEqual([422, { code: "unprocessable", message: "password_protected" }]);
  });
});
