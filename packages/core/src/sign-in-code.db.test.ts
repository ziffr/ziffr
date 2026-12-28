// The Sign-in Code (GLOSSARY): what the sign-in service does with a code and its link, and Ziffr's limit on tries.
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { db } from "./db";
import { claimSignInCodeTry, claimSignInLink, CODE_TRIES_PER_ADDRESS, CODE_TRIES_PER_PLACE } from "./sign-in-limits";

const client = () => createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const address = () => `code-${crypto.randomUUID()}@example.com`;
const link = async (email: string) => {
  const { data, error } = await db().auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  return data.properties!;
};

describe("the Sign-in Code", () => {
  it("signs in once, and ends the link with it", async () => {
    const email = address();
    const { email_otp, hashed_token, verification_type } = await link(email);
    expect(email_otp).toMatch(/^\d{6}$/);
    expect((await client().auth.verifyOtp({ email, token: email_otp, type: "email" })).data.session).toBeTruthy();
    expect((await client().auth.verifyOtp({ email, token: email_otp, type: "email" })).error).toBeTruthy();
    expect((await client().auth.verifyOtp({ token_hash: hashed_token, type: verification_type as "signup" })).error).toBeTruthy();
  });

  it("is ended by using the link", async () => {
    const email = address();
    await link(email); // makes the account
    await client().auth.verifyOtp({ email, token: (await link(email)).email_otp, type: "email" });
    const { email_otp, hashed_token } = await link(email);
    expect((await client().auth.verifyOtp({ token_hash: hashed_token, type: "magiclink" })).data.session).toBeTruthy();
    expect((await client().auth.verifyOtp({ email, token: email_otp, type: "email" })).error).toBeTruthy();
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
});
