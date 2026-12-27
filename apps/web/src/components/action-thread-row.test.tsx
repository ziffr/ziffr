// @vitest-environment happy-dom
// A row of Questions and tasks (GLOSSARY: Action, Thread): the Thread is read only when the row is opened, and the reply
// field shows only where the core says the person may reply.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { ActionThreadRow } from "./action-thread-row";

const readThread = vi.fn();
vi.mock("@/app/canvas-actions", () => ({ readThread: (id: number) => readThread(id), markTaskDone: vi.fn() }));
vi.mock("@/app/actions", () => ({ replyToAction: vi.fn(), setActionStatus: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function open(mayReply: boolean) {
  readThread.mockReset().mockResolvedValue({ status: "answered", kind: "question", mayReply, createdAt: new Date().toISOString(), asker: "Sara", assignee: "Ben", messages: [{ id: 1, author: "Ben", body: "Freight went up.", createdAt: new Date().toISOString(), via: "To Do", correction: null }] });
  const el = document.body.appendChild(document.createElement("div"));
  const root = createRoot(el);
  await act(async () => root.render(<ActionThreadRow id={7} status="open">Why?</ActionThreadRow>));
  expect(readThread).not.toHaveBeenCalled();
  await act(async () => el.querySelector("button")!.click());
  return el;
}

describe("a row of Questions and tasks", () => {
  it("reads the Thread on opening and offers a reply to who may", async () => {
    const el = await open(true);
    expect(readThread).toHaveBeenCalledWith(7);
    expect(el.textContent).toContain("Freight went up.");
    expect(el.textContent).toContain("via To Do");
    expect(el.querySelector("textarea")).not.toBeNull();
    expect(el.querySelector("a")!.getAttribute("href")).toBe("/actions/7");
  });

  it("is read only for who may not reply", async () => {
    const el = await open(false);
    expect(el.querySelector("textarea")).toBeNull();
  });
});
