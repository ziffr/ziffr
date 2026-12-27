// Check my setup (spec 0130, GLOSSARY: Feed Check, Feed Key): a pasted "Bearer zk_..." is the key itself.
import { describe, expect, it } from "vitest";
import { stripBearer } from "./feed-check";

describe("stripBearer", () => {
  it("drops a leading Bearer and the spaces around the key", () => {
    expect(stripBearer("  Bearer zk_abc  ")).toBe("zk_abc");
    expect(stripBearer("bearer   zk_abc")).toBe("zk_abc");
    expect(stripBearer("zk_abc")).toBe("zk_abc");
  });
});
