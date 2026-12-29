#!/usr/bin/env node
// Starts a command with the Supabase address and keys the app needs, as the anon key for sign-in and, for the server
// code and `next build`, the address and service role key. Locally they come from `supabase status` (the anon key is
// public by design); where they are already set, nothing is changed.
import { execFileSync, spawn } from "node:child_process";

const env = { ...process.env };
// The server code (apps/web/src/lib/db.ts) also reads SUPABASE_URL and the service role key, and `next build` reads them
// while collecting page data: without them a production build fails with "supabaseUrl is required". Locally the service
// role key belongs to this machine's own throwaway stack; where any of these is already set, it is left alone.
const missing = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"].some((name) => !env[name]);
if ((!env.SUPABASE_ANON_KEY && !env.NEXT_PUBLIC_SUPABASE_ANON_KEY) || missing) {
  try {
    // Another running stack than this checkout's own: ZIFFR_STACK_WORKDIR is the folder holding its supabase/config.toml.
    const workdir = env.ZIFFR_STACK_WORKDIR ? ["--workdir", env.ZIFFR_STACK_WORKDIR] : [];
    const status = JSON.parse(execFileSync("supabase", ["status", "-o", "json", ...workdir], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }));
    env.NEXT_PUBLIC_SUPABASE_URL ??= status.API_URL;
    env.SUPABASE_URL ??= status.API_URL;
    env.SUPABASE_ANON_KEY ??= status.ANON_KEY;
    env.SUPABASE_SERVICE_ROLE_KEY ??= status.SERVICE_ROLE_KEY;
  } catch {
    console.warn(
      "Could not read `supabase status`; is local Supabase running? Sign-in will not work. To use a stack that runs elsewhere, set ZIFFR_STACK_WORKDIR to its folder.",
    );
  }
}
// Development runs with the Marketplace connection off (spec 0070); the server's own setting or the page still turn it on.
env.ZIFFR_MARKETPLACE_DEFAULT ??= "off";
const [cmd, ...args] = process.argv.slice(2);
const child = spawn(cmd, args, { stdio: "inherit", env });
child.on("exit", (code) => process.exit(code ?? 1));
