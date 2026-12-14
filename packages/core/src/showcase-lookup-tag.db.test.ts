// The database itself refuses an "@" in an Access Word's lookup tag (GLOSSARY: Access Word), whatever the code in front does.
import { createHash, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";

const made: string[] = [];
async function insertWord(lookup_tag: string | null) {
  const { data: p } = await db().from("profiles").select("id").limit(1).single();
  const word_hash = createHash("sha256").update(randomUUID()).digest("hex");
  made.push(word_hash);
  return db().from("showcase_access_words").insert({ showcase_id: "tagtest", label: "tag test", word_hash, person_id: p!.id, made_by: "test", expires_at: new Date(Date.now() + 86_400_000).toISOString(), lookup_tag });
}
afterEach(async () => { await db().from("showcase_access_words").delete().in("word_hash", made.splice(0)); });

describe("Access Word lookup tag", () => {
  it("refuses an at sign in the tag, in the table and not only in the code", async () => {
    expect((await insertWord("maria@example.com")).error?.code).toBe("23514");
    expect((await insertWord("a@b")).error?.code).toBe("23514");
  });
  it("still takes a tag without one, and no tag", async () => {
    expect((await insertWord("fund-2026/q1:a+b")).error).toBeNull();
    expect((await insertWord(null)).error).toBeNull();
  });
});
