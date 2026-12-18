// What Ziffr takes from a Teams activity (spec 0076, tickets #1508 and #1511), and the app file's manifest.
import { describe, expect, it } from "vitest";
import { CAPTURE_CHARS } from "./capture-reading";
import { teamsEventOf } from "./teams-activity";
import { teamsManifest, TEAMS_APP_VERSION } from "./teams-connection";

const TENANT = "0f8fad5b-d9cb-469f-a165-70867728950e";
const BOT = "28:bot";
const personal = (change: Record<string, unknown> = {}) => ({
  type: "message", conversation: { id: "a:1", tenantId: TENANT, conversationType: "personal" }, from: { id: "29:someone" }, recipient: { id: BOT }, text: "connect abcdefgh234567ab", ...change,
});
const ids = { tenantId: TENANT, conversationId: "a:1" };

describe("what a Teams activity means", () => {
  it("reads connect and its code, in any case and with space around it", () => {
    expect(teamsEventOf(personal())).toEqual({ kind: "connect", ...ids, userId: "29:someone", code: "abcdefgh234567ab" });
    expect(teamsEventOf(personal({ text: "  Connect   ABC \n" }))).toEqual({ kind: "connect", ...ids, userId: "29:someone", code: "ABC" });
    expect(teamsEventOf(personal({ text: "connect" }))).toEqual({ kind: "connect", ...ids, userId: "29:someone", code: "" });
  });

  it("reads link and its code, with the person's Teams id", () => {
    expect(teamsEventOf(personal({ text: "Link ABC" }))).toEqual({ kind: "link", ...ids, userId: "29:someone", code: "ABC" });
    expect(teamsEventOf(personal({ text: "link ABC", from: undefined }))).toBeNull();
  });

  it("leaves a misshapen command, a value message and what is not words alone", () => {
    for (const text of ["connect a b", `connect ${"a".repeat(65)}`, `connect ${" ".repeat(300)}abc`, 12, undefined]) {
      expect(teamsEventOf(personal({ text })), String(text)).toBeNull();
    }
    // A message with a value is another kind of button; its text is never read.
    expect(teamsEventOf(personal({ value: { code: "x" } }))).toBeNull();
  });

  it("takes any other message as typed, its words cut just past the longest a value sent unasked may be", () => {
    const typed = { kind: "typed", ...ids, userId: "29:someone", own: true, activityId: null };
    for (const text of ["12", "connected yesterday: 4", "please connect abc"]) expect(teamsEventOf(personal({ text }))).toEqual({ ...typed, text });
    expect(teamsEventOf(personal({ text: " 1 200,5 \n" }))).toEqual({ ...typed, text: "1 200,5" });
    expect(teamsEventOf(personal({ text: "9".repeat(CAPTURE_CHARS + 50) }))).toEqual({ ...typed, text: "9".repeat(CAPTURE_CHARS + 1) });
    expect(teamsEventOf(personal({ text: "12", from: undefined }))).toBeNull();
  });

  it("names the activity a press answers (replyToId) and the person's own activity, each only if it is a plain id", () => {
    const press = (replyToId: unknown) => teamsEventOf(personal({ type: "invoke", name: "adaptiveCard/action", text: undefined, replyToId, value: { action: { verb: "ziffr_capture", data: { capture: "p:abc" } } } }));
    expect(press("1700000000123")).toMatchObject({ kind: "capture", replyToId: "1700000000123" });
    for (const bad of [undefined, 7, "", "with space", "x".repeat(201)]) expect(press(bad), String(bad)).toMatchObject({ replyToId: null });
    expect(teamsEventOf(personal({ text: "12", id: "1700000000456" }))).toMatchObject({ kind: "typed", activityId: "1700000000456" });
    expect(teamsEventOf(personal({ text: "12", id: "has space" }))).toMatchObject({ kind: "typed", activityId: null });
  });

  it("counts as the sender's own words only a message with no file, card, quote or command", () => {
    const own = (change: Record<string, unknown>) => teamsEventOf(personal({ text: "Calories 900", ...change }));
    expect(own({ attachments: [{ contentType: "text/html", content: "<p>Calories <b>900</b></p>" }] })).toMatchObject({ own: true });
    for (const change of [
      { text: "" }, { text: "/calories 900" }, { attachments: "x" }, { attachments: [{ contentType: "image/png" }] },
      { attachments: [{ contentType: "messageReference" }] }, { attachments: [{ contentType: "text/html", content: "<BLOCKQUOTE>1</BLOCKQUOTE>" }] },
    ]) expect(own(change), JSON.stringify(change)).toMatchObject({ kind: "typed", own: false });
  });

  it("reads a button under an answer to a value sent unasked, and nothing longer than one can be", () => {
    const pressed = (data: unknown) => teamsEventOf(personal({ type: "invoke", name: "adaptiveCard/action", text: undefined, value: { action: { verb: "ziffr_capture", data } } }));
    expect(pressed({ capture: "u:1:abc" })).toEqual({ kind: "capture", ...ids, userId: "29:someone", data: "u:1:abc", replyToId: null });
    for (const data of [{}, { capture: 7 }, { capture: "u".repeat(65) }, undefined]) expect(pressed(data), JSON.stringify(data)).toBeNull();
  });

  const press = (action: unknown, change: Record<string, unknown> = {}) => teamsEventOf(personal({ type: "invoke", name: "adaptiveCard/action", text: undefined, value: { action }, ...change }));
  const action = (data: unknown, verb: unknown = "ziffr_send") => ({ type: "Action.Execute", verb, data });

  it("reads a card's button: its action, its Delivery and what its fields held", () => {
    const card = { kind: "card", ...ids, userId: "29:someone", deliveryId: 7 };
    expect(press(action({ delivery: 7, value: " 12.5 " }))).toEqual({ ...card, verb: "send", value: "12.5", text: "" });
    expect(press(action({ delivery: 7, value: 12.5 }))).toMatchObject({ value: "12.5" });
    expect(press(action({ delivery: 7, text: "Correction: 4" }))).toMatchObject({ value: "", text: "Correction: 4" });
    expect(press(action({ delivery: 7 }, "ziffr_approve"))).toMatchObject({ verb: "approve" });
    expect(press(action({ delivery: 7 }, "ziffr_stop"))).toMatchObject({ verb: "stop" });
    expect(press(action({ delivery: 7, value: "1".repeat(500), text: "a".repeat(9000) }))).toMatchObject({ value: "1".repeat(100), text: "a".repeat(5000) });
  });

  it("takes no button that Ziffr's cards do not make", () => {
    for (const data of [undefined, {}, { delivery: "7" }, { delivery: 0 }, { delivery: -1 }, { delivery: 1.5 }, { delivery: 2 ** 60 }]) expect(press(action(data))).toBeNull();
    expect(press(action({ delivery: 7 }, "ziffr_delete"))).toBeNull();
    expect(press(action({ delivery: 7 }), { name: "composeExtension/query" })).toBeNull();
    expect(press(action({ delivery: 7 }), { from: undefined })).toBeNull();
    expect(press(action({ delivery: 7 }), { conversation: { id: "a:1", tenantId: TENANT, conversationType: "channel" } })).toBeNull();
  });

  it("takes nothing from a channel or a group chat", () => {
    for (const conversationType of ["channel", "groupChat", undefined]) {
      expect(teamsEventOf(personal({ conversation: { id: "a:1", tenantId: TENANT, conversationType } }))).toBeNull();
    }
  });

  it("takes the organisation in lower case, and none that is missing, misshapen or contradicted", () => {
    const named = (tenantId: unknown, channelData?: unknown) => teamsEventOf(personal({ conversation: { id: "a:1", tenantId, conversationType: "personal" }, channelData }));
    expect(named(TENANT.toUpperCase())).toMatchObject({ tenantId: TENANT });
    expect(named(undefined, { tenant: { id: TENANT } })).toMatchObject({ tenantId: TENANT });
    expect(named(undefined)).toBeNull();
    expect(named("organisation")).toBeNull();
    expect(named(["x"])).toBeNull();
    expect(named(TENANT, { tenant: { id: "11111111-1111-1111-1111-111111111111" } })).toBeNull();
    expect(named(TENANT, { tenant: { id: 7 } })).toBeNull();
  });

  it("takes no conversation id that is too long or holds spaces or control characters", () => {
    for (const id of ["", "x".repeat(501), "a b", "a\n", 5]) {
      expect(teamsEventOf(personal({ conversation: { id, tenantId: TENANT, conversationType: "personal" } }))).toBeNull();
    }
  });

  it("knows the app being installed and removed", () => {
    const installed = { kind: "installed", ...ids, userId: "29:someone" };
    expect(teamsEventOf(personal({ type: "installationUpdate", action: "add" }))).toEqual(installed);
    expect(teamsEventOf(personal({ type: "installationUpdate", action: "add-upgrade" }))).toEqual(installed);
    expect(teamsEventOf(personal({ type: "conversationUpdate", membersAdded: [{ id: BOT }] }))).toEqual(installed);
    for (const change of [{ type: "installationUpdate", action: "remove" }, { type: "installationUpdate", action: "remove-upgrade" }, { type: "conversationUpdate", membersRemoved: [{ id: BOT }] }]) {
      expect(teamsEventOf(personal(change))).toEqual({ kind: "removed", ...ids });
    }
  });

  it("takes no install without the bot as its subject, or without a person", () => {
    expect(teamsEventOf(personal({ type: "conversationUpdate", membersAdded: [{ id: "29:other" }] }))).toBeNull();
    expect(teamsEventOf(personal({ type: "conversationUpdate", membersAdded: "all" }))).toBeNull();
    expect(teamsEventOf(personal({ type: "installationUpdate", action: "add", from: { id: BOT } }))).toBeNull();
    expect(teamsEventOf(personal({ type: "installationUpdate", action: "add", from: { id: "x".repeat(201) } }))).toBeNull();
    expect(teamsEventOf(personal({ type: "installationUpdate", action: "add", recipient: undefined }))).toBeNull();
    for (const activity of [null, "x", [], {}]) expect(teamsEventOf(activity)).toBeNull();
  });
});

describe("the app's manifest", () => {
  const app = { appId: TENANT };

  it("names the Installation's bot in private chats only, with no further permissions", () => {
    const manifest = teamsManifest(app, "https://ziffr.example.test/", {});
    expect(manifest).toMatchObject({
      manifestVersion: "1.19", version: TEAMS_APP_VERSION, id: TENANT,
      developer: { name: "ziffr.example.test", websiteUrl: "https://ziffr.example.test", privacyUrl: "https://ziffr.example.test", termsOfUseUrl: "https://ziffr.example.test" },
      bots: [{ botId: TENANT, scopes: ["personal"] }],
    });
    for (const key of ["permissions", "authorization", "validDomains", "webApplicationInfo", "staticTabs", "composeExtensions"]) expect(manifest).not.toHaveProperty(key);
  });

  it("keeps within the lengths Teams allows, whatever the address", () => {
    const manifest = teamsManifest(app, `https://${"long-".repeat(12)}name.example.test`, {});
    expect(manifest.developer.name.length).toBeLessThanOrEqual(32);
    expect(manifest.name.short.length).toBeLessThanOrEqual(30);
    expect(manifest.description.short.length).toBeLessThanOrEqual(80);
    expect(manifest.description.full.length).toBeLessThanOrEqual(4000);
  });
});
