// `pnpm showcase <command>`: the Showcase kit's check, vocabulary and explain (packages/showcase, built first) and the Runner's
// apply, reset, teardown and verify (packages/core, which needs the database and the core's TypeScript, so it is loaded through Vite).
// `run` is the drafting loop (check, build, read back; no browser). `gate` is the last step before a Showcase is shared: run, then the
// browser check of the built app (scripts/showcase-conformance.mjs). `run --conformance` is the same as `gate`.
import { spawnSync } from "node:child_process";
import { connect } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);

// apply, reset, teardown and verify build on this machine (local mode) only with --as or --local; otherwise they are the remote commands
// of the package (a Showcase Key against a Showcase service) and fall through to it below.
const REMOTE_TOO = ["apply", "reset", "teardown", "verify"];
const local = args.includes("--local") || args.includes("--as");
// `run` builds on this machine only with --as or --local, and `doctor` too unless a Showcase Key or server is given; otherwise both are
// the remote wrappers of the package (decision 49 of spec 0101).
const hasKey = args.includes("--key-file") || args.includes("--server") || !!process.env.ZIFFR_SHOWCASE_KEY || !!process.env.ZIFFR_SHOWCASE_KEY_FILE;
const localWrapper = (args[0] === "run" && local) || (args[0] === "doctor" && (local || !hasKey));
if (["signin", "word", "words", "revoke-word", "gate"].includes(args[0] ?? "") || localWrapper || (REMOTE_TOO.includes(args[0] ?? "") && local)) {
  const isGate = args[0] === "gate" || (args[0] === "run" && args.includes("--conformance"));
  const runnerArgs = (args[0] === "gate" ? ["run", ...args.slice(1)] : args).filter((a) => a !== "--conformance" && a !== "--local");
  const { createServer } = await import("vite");
  const server = await createServer({
    root, configFile: false, appType: "custom", logLevel: "error",
    server: { middlewareMode: true, hmr: false, watch: null },
    ssr: { noExternal: [/^@ziffr\//] },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  let code = 1;
  try {
    const mod = await server.ssrLoadModule("/packages/core/src/showcase-cli.ts");
    const { out, code: c } = await mod.runRunner(runnerArgs);
    for (const line of out) (c === 0 ? console.log : console.error)(line);
    code = c;
  } finally {
    await server.close();
  }
  if (isGate && code === 0) code = await gate();
  process.exit(code);
}

/** Whether something listens on port 3000 (the app the gate looks at). */
function appIsUp() {
  return new Promise((done) => {
    const s = connect(3000, "127.0.0.1");
    s.once("connect", () => { s.destroy(); done(true); });
    s.once("error", () => done(false));
  });
}

/**
 * The browser step: needs the app on 3000 built from the code of this checkout. A running app is used only when its build is current
 * (the check would prove nothing about code the build does not hold); without one, CONFORMANCE_WORKDIR (the local Supabase work
 * directory, as scripts/showcase-conformance-app.sh takes it) lets the gate build, start and stop it. The harness prints its report and
 * ends with 1 on any difference.
 */
async function gate() {
  const run = (cmd, a, extra = {}) => spawnSync(cmd, a, { cwd: root, stdio: "inherit", env: { ...process.env, ZIFFR_SHOWCASES: "true", ZIFFR_OFFERS: "true", ...extra } }).status ?? 1;
  const up = await appIsUp();
  const workdir = process.env.CONFORMANCE_WORKDIR;
  if (up) {
    const state = spawnSync("node", ["scripts/showcase.mjs", "build-state"], { cwd: root, encoding: "utf8" });
    if (state.status !== 0) { console.error(`The app on 3000 is older than the code (${(state.stdout ?? "").trim().split("\n").pop()}). Stop it; the gate builds a current one.`); return 1; }
  } else if (!workdir) {
    console.error("No app answers on port 3000. Set CONFORMANCE_WORKDIR to the local Supabase work directory (the gate then builds the app if it is stale, starts it and stops it), or use scripts/showcase-conformance.sh.");
    return 1;
  } else {
    const started = run("scripts/showcase-conformance-app.sh", ["start", workdir, process.env.SUPABASE_URL ?? ""]);
    if (started !== 0) return started;
  }
  const rest = ["--as", "--id", "--today"].flatMap((f) => (args.includes(f) ? [f, args[args.indexOf(f) + 1]] : []));
  try {
    return run("node", ["scripts/showcase-conformance.mjs", args[1], "--skip-apply", ...rest]);
  } finally {
    if (!up) run("scripts/showcase-conformance-app.sh", ["stop"]);
  }
}

const build = spawnSync("pnpm", ["--filter", "@ziffr/showcase", "-s", "build"], { cwd: root, stdio: "inherit" });
if (build.status !== 0) process.exit(build.status ?? 1);
process.exit(spawnSync("node", ["packages/showcase/dist/cli.js", ...args], { cwd: root, stdio: "inherit" }).status ?? 1);
