// The Showcase-only settings checks of docker/init.mjs (spec 0101 decision 30, ADR 0021). Run with `node --test docker/showcase-only.test.mjs`.

/** Whether the settings make this Installation hold Showcases only (`ZIFFR_SHOWCASE_ONLY` is 1, true or yes), as the app reads it. */
export const showcaseOnlyOn = (env) => ["1", "true", "yes"].includes(String(env.ZIFFR_SHOWCASE_ONLY ?? "").trim().toLowerCase());

const filled = (v) => typeof v === "string" && v.trim() !== "";

/** What is wrong with these settings on a Showcase-only Installation, in plain words, or null: it sends no mail, signs nobody in
 * through a provider and calls nothing outside, so a mail server, a sign-in provider or the Usage Feed's keys are refused at start. */
export function showcaseOnlyProblem(env) {
  if (!showcaseOnlyOn(env)) return null;
  if (filled(env.ZIFFR_SMTP_URL)) return "ZIFFR_SMTP_URL is set, and a Showcase-only Ziffr (ZIFFR_SHOWCASE_ONLY) sends no mail. Remove it.";
  const provider = Object.keys(env).find((k) => k.startsWith("SUPABASE_AUTH_EXTERNAL_") && filled(env[k]));
  if (provider) return `${provider} is set, and a Showcase-only Ziffr (ZIFFR_SHOWCASE_ONLY) has no sign-in with a provider. Remove every SUPABASE_AUTH_EXTERNAL_ setting.`;
  const usage = ["ZIFFR_USAGE_KEY", "ZIFFR_USAGE_FEED_KEY"].find((k) => filled(env[k]));
  if (usage) return `${usage} is set, and a Showcase-only Ziffr (ZIFFR_SHOWCASE_ONLY) calls nothing outside, so the Usage Feed stays off. Remove it.`;
  return null;
}
