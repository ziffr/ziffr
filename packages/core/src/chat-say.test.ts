// "Say it like this" (chat-say.ts): the exact message to send, checked to work through the router.
import { describe, expect, it } from "vitest";
import { readCapture, type CaptureContext, type CaptureFigure } from "./capture-reading";
import { routeMessage, routeWords } from "./chat-router";
import { chatWish, howToSay, typedNumber } from "./chat-say";
import { JANUARY } from "./periods";

const figure = (id: number, name: string, rule: CaptureFigure["rule"] = "overwrite"): CaptureFigure => ({ id, name, otherNames: [], unit: "", format: "number", period: "day", rule });
const figures = [figure(1, "Bread sold"), figure(2, "Orders"), figure(3, "Revenue", "add")];
const ctx: CaptureContext = { style: "1,234.5", today: "2026-12-23", yearStartOf: () => JANUARY };
const say = (text: string, language: "en" | "de" = "en") => howToSay(text, figures, ctx, language);

describe("howToSay", () => {
  it("answers the live examples with the exact message", () => {
    expect(say("today i sell 142 breads")).toBe("Send: Bread sold 142");
    expect(say("tim said we have 37 orders today i think")).toBe("Send: Orders 37");
    expect(say("correct Bread sold to 124 please")).toBe("To replace the value, send: Bread sold 124\nTo take back the last value you sent from this chat, send: undo");
    expect(say("oh no sorry, was 124 not 142. pls correct")).toBe("To change a value, send the Metric's name and the right number: <Metric> <number>\nTo take back the last value you sent from this chat, send: undo");
    expect(say("undo please, that was wrong")).toBe("To take back the last value you sent from this chat, send: undo");
  });

  it("suggests only words that work", () => {
    for (const words of ["Bread sold 142", "Orders 37", "Bread sold 124"]) {
      expect(readCapture(words, figures, ctx).kind).toBe("value");
      expect(routeMessage({ app: "slack", text: words, reply: false, figures, context: ctx })).toMatchObject({ step: 3, kind: "unasked_value" });
    }
    expect(routeWords("slack", "undo", false)).toMatchObject({ step: 2, command: "undo" });
    expect(routeWords("slack", "stop", false)).toMatchObject({ step: 2, command: "stop" });
  });

  it("repeats no number where there are several or none, and names up to three Metrics", () => {
    expect(say("we had 3 or 4 orders")).toBe("Send: Orders <number>");
    expect(say("something 12")).toBe("Send one of these:\nBread sold 12\nOrders 12\nRevenue 12");
    expect(say("sold some bread")).toBe("Send: Bread sold <number>");
    expect(howToSay("something 12", [], ctx, "en")).toBeNull();
  });

  it("does not say a new number replaces a value where it would be added", () => {
    expect(say("please correct Revenue to 9")).toBe("A new number would not replace this value. First send: undo\nThen send: Revenue 9");
  });

  it("speaks German", () => {
    expect(say("bitte korrigiere Orders auf 9", "de")).toContain("Um den Wert zu ersetzen, sende: Orders 9");
    expect(say("wir hatten ein paar Orders", "de")).toBe("Sende: Orders <Zahl>");
  });

  it("reads wishes and numbers", () => {
    expect(chatWish("how are orders")).toBeNull();
    expect(chatWish("why did revenue change")).toBeNull();
    expect(chatWish("please stop sending me this")).toBe("stop");
    expect(typedNumber("5k orders")).toBeNull();
    expect(typedNumber("orders on 3 December")).toBeNull();
    expect(typedNumber("orders 1,200")).toBe("1,200");
    expect(typedNumber("we had 1900 calories")).toBe("1900");
    expect(typedNumber("orders in 2026")).toBeNull();
  });

  it("takes a polite undo as the command and no wordier one", () => {
    for (const text of ["undo please", "please undo that", "bitte rückgängig"]) expect(routeWords("slack", text, false)).toMatchObject({ command: "undo" });
    expect(routeWords("slack", "undo please, that was wrong", false)).not.toMatchObject({ command: "undo" });
  });

  it("suggests no value for a target, goal, limit or range", () => {
    for (const text of ["please change the Orders target to 50", "correct the Orders goal to 50 please", "bitte korrigiere das Orders Ziel auf 50", "change the Orders limit to 50", "set the range of Orders to 50", "Umsatzziel für Orders war 50 nicht 40"]) {
      expect(chatWish(text)).not.toBe("correct");
      expect(say(text)).toBeNull();
    }
    expect(say("wir erzielen 9 Orders", "de")).toBe("Sende: Orders 9");
  });

  it("suggests stop only for the sender's own messages", () => {
    for (const text of ["please stop", "stop it please", "stop sending me this", "please stop these messages", "unsubscribe", "bitte aufhören", "hör auf, mir zu schreiben", "schreib mir nicht mehr, hör auf"]) expect(chatWish(text), text).toBe("stop");
    for (const text of ["stop sending Anna that reminder", "please stop sending Anna that reminder", "can you stop the reminders to Tim", "hör auf, Anna zu erinnern"]) expect(chatWish(text), text).not.toBe("stop");
  });

  it("offers no value to send on WhatsApp", () => {
    const whatsapp = (text: string) => howToSay(text, figures, ctx, "en", { undo: false, values: false });
    expect(whatsapp("please correct Orders to 9")).toBeNull();
    expect(whatsapp("we had 37 orders today")).toBeNull();
    expect(whatsapp("please stop")).toBe("To stop the messages, send: stop");
  });
});
