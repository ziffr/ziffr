// Reading "ask a person" words in chat (spec 0123; GLOSSARY: Question, Task): English and German phrases, names, due days and the confirm code.
import { describe, expect, it } from "vitest";
import { confirmCode, dueOf, namesAtStart, asksSomething, readAskPersonCommand, selfWords } from "./chat-ask-person-read";

describe("readAskPersonCommand", () => {
  it("reads questions and tasks in English and German", () => {
    expect(readAskPersonCommand("ask Anna why cost went up in November")).toMatchObject({ op: "ask", kind: "question" });
    expect(readAskPersonCommand("frag Anna warum die Kosten gestiegen sind")).toMatchObject({ op: "ask", kind: "question" });
    expect(readAskPersonCommand("give Anna a task to add a note to Revenue by Friday")).toMatchObject({ op: "ask", kind: "task" });
    expect(readAskPersonCommand("gib Anna eine Aufgabe: Notiz bei Umsatz ergänzen")).toMatchObject({ op: "ask", kind: "task" });
  });
  it("reads a yes with a code and a pick", () => {
    expect(readAskPersonCommand("yes send 48213")).toEqual({ op: "confirm", code: 48213 });
    expect(readAskPersonCommand("ja senden 48213")).toEqual({ op: "confirm", code: 48213 });
    expect(readAskPersonCommand("pick 2")).toEqual({ op: "pick", n: 2 });
  });
  it("leaves other words alone", () => {
    expect(readAskPersonCommand("what is revenue")).toBeNull();
    expect(readAskPersonCommand("yes")).toBeNull();
  });
});

describe("namesAtStart", () => {
  const people = [{ id: "1", name: "Anna Berg" }, { id: "2", name: "Anna Roth" }, { id: "3", name: "Jörg Kuhn" }] as never[];
  it("finds one person by whole name, several by first name, folds accents", () => {
    expect(namesAtStart("Anna Berg why", people).found.map((p: { id: string }) => p.id)).toEqual(["1"]);
    expect(namesAtStart("Anna why", people).found).toHaveLength(2);
    expect(namesAtStart("Jorg why", people).found.map((p: { id: string }) => p.id)).toEqual(["3"]);
    expect(namesAtStart("Zed why", people).found).toHaveLength(0);
  });
});

describe("dueOf and confirmCode", () => {
  it("reads an ISO due date and tomorrow", () => {
    expect(dueOf("add a note by 2027-01-15", "2026-12-21")).toEqual({ text: "add a note", due: "2027-01-15" });
    expect(dueOf("add a note by tomorrow", "2026-12-21").due).toBe("2026-12-22");
    expect(dueOf("add a note", "2026-12-21").due).toBeNull();
  });
  it("makes a five digit code", () => {
    const code = confirmCode("a1b2c3d4-0000-4000-8000-000000000000");
    expect(code).toBeGreaterThanOrEqual(10000);
    expect(code).toBeLessThan(100000);
  });
});

describe("asking oneself", () => {
  it("reads me, myself, mich and mir at the start of the words", () => {
    expect(selfWords("me why cost went up")).toBe("why cost went up");
    expect(selfWords("mich selbst: warum")).toBe("warum");
    expect(selfWords("mir")).toBe("");
    expect(selfWords("Mehmet why")).toBeNull();
  });
  it("keeps a call to be asked for a value out of Questions", () => {
    for (const rest of ["", "now", "for revenue", "nach Umsatz"]) expect(asksSomething(rest)).toBe(false);
    expect(asksSomething("why cost went up")).toBe(true);
  });
});
