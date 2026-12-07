import { describe, expect, it } from "vitest";
import { channelList, everything, teamDefaultLabel, type Facts } from "./channels";

const all = (connector: string) => ["question", "task", "reminder", "update"].map((kind) => ({ kind, connector }));
const facts: Facts = { demo: false, email: "a@b.test", mail: true, slack: { on: true, linked: null }, telegram: { on: true, linked: false }, teams: null, whatsapp: { on: false, linked: false } };

describe("Send everything to", () => {
  it("reads one way for every kind, the team default, or that the kinds differ", () => {
    expect(everything([])).toBe("");
    expect(everything(all("slack"))).toBe("slack");
    expect(everything(all("slack").slice(1))).toBe("mixed");
    expect(everything([...all("slack"), { kind: "reminder", connector: "email" }])).toBe("mixed");
    expect(teamDefaultLabel(all("slack"))).toBe("Team default (Slack)");
    expect(teamDefaultLabel([{ kind: "task", connector: "slack" }])).toBe("Team default");
  });
});

describe("your channels", () => {
  it("lets only connected ones be chosen", () => {
    expect(channelList(facts).map((c) => [c.id, c.state])).toEqual([["email", "connected"], ["slack", "connected"], ["telegram", "connect"], ["whatsapp", "off"]]);
  });
  it("shows every one, Teams too, as an example in the demo", () => {
    expect(channelList({ ...facts, demo: true }).map((c) => c.id)).toEqual(["email", "slack", "telegram", "teams", "whatsapp"]);
  });
});
