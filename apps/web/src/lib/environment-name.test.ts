import { describe, expect, it } from "vitest";
import { environmentName } from "./environment-name";

describe("environmentName", () => {
  it("is plain Ziffr on the production address and anywhere else", () => {
    expect(environmentName("app.ziffr.net")).toBe("Ziffr");
    expect(environmentName("localhost:3000")).toBe("Ziffr");
    expect(environmentName("ziffr.example.com")).toBe("Ziffr");
    expect(environmentName(null)).toBe("Ziffr");
  });
  it("names each of Ziffr's own other addresses", () => {
    expect(environmentName("admin.ziffr.net")).toBe("Ziffr Admin");
    expect(environmentName("demo.ziffr.net")).toBe("Ziffr Demo");
    expect(environmentName("next.ziffr.net")).toBe("Ziffr Next");
    expect(environmentName("dev.ziffr.net")).toBe("Ziffr Dev");
    expect(environmentName("DEV.ziffr.net:443")).toBe("Ziffr Dev");
    expect(environmentName("dev.ziffr.net, proxy.local")).toBe("Ziffr Dev");
  });
  it("does not take a look-alike host for one", () => {
    expect(environmentName("dev.ziffr.net.evil.example")).toBe("Ziffr");
    expect(environmentName("a.dev.ziffr.net")).toBe("Ziffr");
    expect(environmentName("constructor.ziffr.net")).toBe("Ziffr");
  });
  it("is Admin wherever the Admin Address was reached", () => {
    expect(environmentName("panel.example.com", true)).toBe("Ziffr Admin");
  });
});
