// A Showcase-only Installation (GLOSSARY: Showcase; spec 0101 decision 30, ADR 0021): no mail transport, no outbound call, no
// Workspace the Runner did not make. Every low-level way out refuses before it touches the network; `fetch` is replaced by a
// spy and must never be called.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { imapflowConnector } from "./mailbox-client";
import { initialMailState, mailEnabled, smtpTransportWith } from "./mail";
import { outboundRequest } from "./outbound-request";
import { createWorkspace } from "./page-data";
import { assertMayLeave, heldBack, mayAnswer } from "./practice";
import { callSlack } from "./slack-api";
import { callTelegram } from "./telegram-api";
import { forgetTeamsToken, teamsToken } from "./teams-api";
import { countTrialStarted } from "./trial-count";
import { callGraph } from "./whatsapp-api";
import { turnstileVerifier } from "./installation-settings";
import { createPlace, claimUpload } from "./workspace-import";
import { refuseNewWorkspaceInShowcaseOnly, refuseWayOutInShowcaseOnly, ShowcaseRefused, showcaseOnly, SHOWCASE_ONLY_REFUSED } from "./showcase-switch";

const fetchSpy = vi.fn(async () => new Response("{}"));
const mailSettings = { ZIFFR_SMTP_URL: "smtp://mail.example.net:25", ZIFFR_MAIL_FROM: "Ziffr <ziffr@example.net>", ZIFFR_SITE_URL: "https://showcase.example.net" };

beforeEach(() => { vi.stubEnv("ZIFFR_SHOWCASE_ONLY", "1"); vi.stubGlobal("fetch", fetchSpy); fetchSpy.mockClear(); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("the setting", () => {
  it("is on only for 1, true or yes, and never read from anywhere but the environment", () => {
    for (const on of ["1", "true", "YES", " yes "]) expect(showcaseOnly({ ZIFFR_SHOWCASE_ONLY: on })).toBe(true);
    for (const off of [undefined, "", "0", "false", "no", "on"]) expect(showcaseOnly({ ZIFFR_SHOWCASE_ONLY: off })).toBe(false);
    expect(() => refuseWayOutInShowcaseOnly({})).not.toThrow();
    expect(() => refuseWayOutInShowcaseOnly({ ZIFFR_SHOWCASE_ONLY: "1" })).toThrow(SHOWCASE_ONLY_REFUSED);
  });
  it("lets the Runner make a Workspace and nobody else", () => {
    expect(() => refuseNewWorkspaceInShowcaseOnly(true, { ZIFFR_SHOWCASE_ONLY: "1" })).not.toThrow();
    expect(() => refuseNewWorkspaceInShowcaseOnly(false, { ZIFFR_SHOWCASE_ONLY: "1" })).toThrow(ShowcaseRefused);
    expect(() => refuseNewWorkspaceInShowcaseOnly(false, {})).not.toThrow();
  });
});

describe("mail ends in the Outbox", () => {
  it("is never enabled, so every new Delivery stays in the Outbox", () => {
    expect(mailEnabled(mailSettings)).toBe(false);
    expect(initialMailState("email", "00000000-0000-4000-8000-000000000001", mailSettings)).toBe("outbox");
    vi.stubEnv("ZIFFR_SHOWCASE_ONLY", "");
    expect(mailEnabled(mailSettings)).toBe(true);
  });
  it("has an SMTP transport that refuses before any connection", async () => {
    await expect(smtpTransportWith(mailSettings)({ to: "a@example.com", subject: "s", text: "t" })).rejects.toThrow(ShowcaseRefused);
  });
  it("holds back every Workspace's way out, and answers no chat", async () => {
    for (const way of ["email", "slack", "telegram", "teams", "whatsapp", "webhook", "view_link", "calendar_link", "spreadsheet_link", "feedback"] as const) {
      expect(await heldBack("00000000-0000-4000-8000-000000000001", way)).toBe(true);
      await expect(assertMayLeave("00000000-0000-4000-8000-000000000001", way)).rejects.toThrow();
    }
    expect(await mayAnswer("00000000-0000-4000-8000-000000000001", "slack", "x")).toBe(false);
  });
});

describe("no call leaves", () => {
  it("refuses Slack, Telegram, WhatsApp and Teams before the network", async () => {
    await expect(callSlack("chat.postMessage", {}, "xoxb-1")).rejects.toThrow(ShowcaseRefused);
    await expect(callTelegram("getMe", {}, 0, "123456:ABCDEFGHIJKLMNOPQRSTUVWXYZ012345678")).rejects.toThrow(ShowcaseRefused);
    await expect(callGraph("GET", ["me"], { token: "t" })).rejects.toThrow(ShowcaseRefused);
    forgetTeamsToken();
    await expect(teamsToken({ appId: "00000000-0000-4000-8000-000000000002", secret: "s", tenantId: "00000000-0000-4000-8000-000000000003" })).rejects.toThrow(ShowcaseRefused);
  });
  it("refuses the request every Webhook, Marketplace and Pack draft goes through", async () => {
    await expect(outboundRequest(new URL("https://example.com/hook"), { method: "POST", body: "{}", maxBytes: 100 })).rejects.toThrow(ShowcaseRefused);
  });
  it("refuses the Mailbox, the Turnstile check and the trial statistics", async () => {
    await expect(imapflowConnector({ address: "203.0.113.5", port: 993, user: "u", password: "p" } as never)).rejects.toThrow(ShowcaseRefused);
    await expect(turnstileVerifier.ask("secret")).rejects.toThrow(ShowcaseRefused);
    vi.stubEnv("ZIFFR_STATS_URL", "https://stats.example.net/api/event");
    vi.stubEnv("ZIFFR_SITE_URL", "https://showcase.example.net");
    await countTrialStarted();
  });
  afterEach(() => { expect(fetchSpy).not.toHaveBeenCalled(); });
});

describe("no Workspace but the Runner's", () => {
  it("refuses a new Workspace, a trial, an import and an unmarked place before any database call", async () => {
    await expect(createWorkspace("p", "Mine")).rejects.toThrow(ShowcaseRefused);
    await expect(claimUpload("p")).rejects.toThrow(ShowcaseRefused);
    await expect(createPlace("p", {} as never)).rejects.toThrow(ShowcaseRefused);
    await expect(createPlace("p", {} as never, "someone")).rejects.toThrow(ShowcaseRefused);
  });
});
