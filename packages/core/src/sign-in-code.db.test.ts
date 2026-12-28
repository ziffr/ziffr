// The Sign-in Code (GLOSSARY): what Ziffr keeps for one, what taking it gives, and the limit on tries.
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { db } from "./db";
import { erasePerson } from "./erase-person";
import { issueSignInCode, signInCodeKey, takeSignInCode } from "./sign-in-codes";
import { claimSignInCodeTry, claimSignInLink, CODE_TRIES_PER_ADDRESS, CODE_TRIES_PER_DAY, CODE_TRIES_PER_PLACE, codeTryKey } from "./sign-in-limits";

const client = () => createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const address = () => `code-${crypto.randomUUID()}@example.com`;
const link = async (email: string) => {
  const { data, error } = await db().auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  return data.properties!;
};
const issued = async (email: string) => {
  const { hashed_token, verification_type } = await link(email);
  return { token: hashed_token, code: await issueSignInCode(email, hashed_token, verification_type as "signup") };
};
const other = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

describe("the Sign-in Code", () => {
  it("is six digits, taken once, signs in, and ends the link with it", async () => {
    const email = address();
    const { token, code } = await issued(email);
    expect(code).toMatch(/^\d{6}$/);
    expect(await takeSignInCode(email, other(code))).toBeNull();
    const taken = (await takeSignInCode(` ${email.toUpperCase()} `, code))!;
    expect(taken.tokenHash).toBe(token);
    expect(await takeSignInCode(email, code)).toBeNull();
    expect((await client().auth.verifyOtp({ token_hash: taken.tokenHash, type: taken.type })).data.session).toBeTruthy();
    expect((await client().auth.verifyOtp({ token_hash: token, type: taken.type })).error).toBeTruthy();
  });

  it("gives nothing that signs in once the link was used", async () => {
    const email = address();
    const { token, code } = await issued(email);
    expect((await client().auth.verifyOtp({ token_hash: token, type: "signup" })).data.session).toBeTruthy();
    const taken = (await takeSignInCode(email, code))!;
    expect((await client().auth.verifyOtp({ token_hash: taken.tokenHash, type: taken.type })).error).toBeTruthy();
  });

  it("belongs to its address and the newest email only, and is kept neither as typed nor beside a readable token", async () => {
    const email = address();
    const first = await issued(email);
    const second = await issued(email);
    expect(await takeSignInCode(address(), second.code)).toBeNull();
    const { data } = await db().from("sign_in_codes").select("*").eq("address_key", signInCodeKey(email)).throwOnError();
    expect(data).toHaveLength(1);
    expect(JSON.stringify(data)).not.toContain(second.token);
    expect(data![0].code_mac).not.toContain(second.code);
    if (first.code !== second.code) expect(await takeSignInCode(email, first.code)).toBeNull();
    expect((await takeSignInCode(email, second.code))!.tokenHash).toBe(second.token);
  });

  it("is not taken after its hour", async () => {
    const email = address();
    const { code } = await issued(email);
    await db().from("sign_in_codes").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("address_key", signInCodeKey(email)).throwOnError();
    expect(await takeSignInCode(email, code)).toBeNull();
  });

  it("goes to one of two takers at once", async () => {
    const email = address();
    const { code } = await issued(email);
    const both = await Promise.all([takeSignInCode(email, code), takeSignInCode(email, code)]);
    expect(both.filter(Boolean)).toHaveLength(1);
  });

  it("ends after five wrong tries, also when they come at once, and a new email starts again", async () => {
    const email = address();
    const four = await issued(email);
    for (let i = 0; i < 4; i++) expect(await takeSignInCode(email, other(four.code))).toBeNull();
    expect((await takeSignInCode(email, four.code))!.tokenHash).toBe(four.token);

    const five = await issued(email);
    await Promise.all(Array.from({ length: 5 }, () => takeSignInCode(email, other(five.code))));
    expect(await takeSignInCode(email, five.code)).toBeNull();

    const next = await issued(email);
    expect((await takeSignInCode(email, next.code))!.tokenHash).toBe(next.token);
  });

  it("may be tried only so often in a day, while a link can still be asked for", async () => {
    const email = address();
    const earlier = new Date(Date.now() - 2 * 3_600_000).toISOString();
    const rows = Array.from({ length: CODE_TRIES_PER_DAY - 1 }, () => ({ address_key: codeTryKey(email), at: earlier }));
    await db().from("sign_in_requests").insert(rows).throwOnError();
    expect(await claimSignInCodeTry(email, null)).toBe(true);
    expect(await claimSignInCodeTry(email, null)).toBe(false);
    expect(await claimSignInLink(email, null)).toBe(true);
  });

  it("may be tried only so often per address and place, and from anywhere", async () => {
    const email = address();
    const place = `test-${crypto.randomUUID()}`;
    for (let i = 0; i < CODE_TRIES_PER_PLACE; i++) expect(await claimSignInCodeTry(email, place)).toBe(true);
    expect(await claimSignInCodeTry(email, place)).toBe(false);
    for (let i = CODE_TRIES_PER_PLACE; i < CODE_TRIES_PER_ADDRESS; i++) expect(await claimSignInCodeTry(email, null)).toBe(true);
    expect(await claimSignInCodeTry(email, `test-${crypto.randomUUID()}`)).toBe(false);
    // Wrong codes never stop a new email being asked for.
    expect(await claimSignInLink(email, place)).toBe(true);
  });

  it("leaves no code and no counted try behind when the person is erased", async () => {
    const email = address(), personId = `t-${crypto.randomUUID()}`;
    const { data, error } = await db().auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
    await db().from("profiles").insert({ id: personId, name: "Bea", role: "", color: "#000", email, auth_user_id: data.user.id }).throwOnError();
    await issued(email);
    await claimSignInCodeTry(email, `test-${crypto.randomUUID()}`);
    await erasePerson({ personId });
    expect((await db().from("sign_in_codes").select("address_key").eq("address_key", signInCodeKey(email))).data).toEqual([]);
    expect((await db().from("sign_in_requests").select("id").eq("address_key", codeTryKey(email))).data).toEqual([]);
  });
});
