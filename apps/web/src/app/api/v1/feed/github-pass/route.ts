// /api/v1/feed/github-pass (spec 0144; GLOSSARY: Feed, Feed Key). POST with GitHub's identity token of a connected
// repository's run as the Bearer: answers a pass that works like a Feed Key of that connection for half an hour. No
// Ziffr key is involved; the core checks the token, and every refusal reads the same.
import { githubPass, GithubPassLimited } from "@ziffr/core/github-connect-token";
import { connectingAddress } from "@ziffr/core/installation-address";
import { apiError } from "@/lib/api";

/** Swaps the token for a pass; 401 for anything not accepted, 429 after too many of those from one address. */
export async function POST(req: Request) {
  const token = /^Bearer\s+(\S+)\s*$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  let pass;
  try {
    pass = await githubPass(token, { address: connectingAddress(req.headers) });
  } catch (e) {
    if (e instanceof GithubPassLimited) return apiError("rate_limited", "Too many refused tries from this address. Try again in an hour.", { "retry-after": "3600" });
    throw e;
  }
  if (!pass) return apiError("unauthorized", "This repository is not connected here, or its proof was not accepted.");
  return Response.json({ pass: pass.pass, expires_in: pass.expiresIn }, { headers: { "cache-control": "no-store" } });
}
