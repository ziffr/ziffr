import { describe, expect, it } from "vitest";
import { attachment } from "./attachment";

describe("attachment", () => {
  it("keeps a person's file name inside its header", () => {
    expect(attachment('Bär "Q1"; (x)\r\n/../.pptx')).toBe(`attachment; filename="B_r _Q1__ (x)...pptx"; filename*=UTF-8''B%C3%A4r%20%22Q1%22%3B%20%28x%29...pptx`);
  });
});
