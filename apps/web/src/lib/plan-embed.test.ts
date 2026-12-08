import { describe, expect, it } from "vitest";
import { frameAddress, frameMessage, paymentAddress } from "./plan-embed";

describe("what the app takes from the framed plans", () => {
  it("goes only to Stripe over https", () => {
    expect(paymentAddress("https://checkout.stripe.com/c/pay/cs_1#x")).toBe("https://checkout.stripe.com/c/pay/cs_1#x");
    expect(paymentAddress("https://billing.stripe.com/p/session/1")).not.toBeNull();
    for (const bad of ["http://checkout.stripe.com/x", "https://checkout.stripe.com.evil.example/x", "https://evil.example/?https://checkout.stripe.com", "https://user@checkout.stripe.com/x", "https://checkout.stripe.com:8443/x", "javascript:alert(1)", "//checkout.stripe.com/x", "/settings", "", 7, null])
      expect(paymentAddress(bad), String(bad)).toBeNull();
  });
  it("reads only its own messages, and keeps the height within bounds", () => {
    expect(frameMessage({ ziffr: "plans", type: "ready" })).toEqual({ type: "ready" });
    expect(frameMessage({ ziffr: "plans", type: "height", height: 1e9 })).toEqual({ type: "height", height: 4000 });
    expect(frameMessage({ ziffr: "plans", type: "height", height: "900" })).toBeNull();
    expect(frameMessage({ ziffr: "plans", type: "leave", url: "https://evil.example" })).toBeNull();
    expect(frameMessage({ type: "ready" })).toBeNull();
    expect(frameMessage("ready")).toBeNull();
  });
  it("frames only the service, with the token left in the fragment", () => {
    expect(frameAddress("https://billing.example/pricing?embed=1#handover=a.b", "https://billing.example", "contrast")).toBe("https://billing.example/pricing?embed=1&theme=system#handover=a.b");
    expect(frameAddress("https://other.example/pricing#handover=a.b", "https://billing.example", "dark")).toBeNull();
  });
});
