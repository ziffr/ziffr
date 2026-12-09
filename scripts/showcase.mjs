// `pnpm showcase <command>`: the Showcase kit's check, vocabulary and explain (packages/showcase, built first) and the Runner's
// apply, reset, teardown and verify (packages/core, which needs the database and the core's TypeScript, so it is loaded through Vite).
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);

if (["apply", "reset", "teardown", "verify", "signin"].includes(args[0] ?? "")) {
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
    const { out, code: c } = await mod.runRunner(args);
    for (const line of out) (c === 0 ? console.log : console.error)(line);
    code = c;
  } finally {
    await server.close();
  }
  process.exit(code);
}

const build = spawnSync("pnpm", ["--filter", "@ziffr/showcase", "-s", "build"], { cwd: root, stdio: "inherit" });
if (build.status !== 0) process.exit(build.status ?? 1);
process.exit(spawnSync("node", ["packages/showcase/dist/cli.js", ...args], { cwd: root, stdio: "inherit" }).status ?? 1);
