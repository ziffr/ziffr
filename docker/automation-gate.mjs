// The way from Ziffr to the bundled Automation (spec 0015, docker/compose.yml `automation-gate`): inside the stack its
// host name is this process, which passes the connection on to the proxy's site for it without opening it. TLS ends at
// the proxy, so Ziffr's rule that it sends only over https holds. It reads nothing and holds no secret.
import { createServer, connect } from "node:net";

// As `tunnel-gate` (compose.yml) it serves the tunnel's own hooks-only port (8679) alone: that is all a tunnel's network may find.
const hooksOnly = process.env.ZIFFR_GATE_HOOKS_ONLY === "1";
for (const port of hooksOnly ? [] : new Set([443, Number(process.env.ZIFFR_HTTPS_PORT || 443)])) {
  createServer((from) => {
    const to = connect(8443, "proxy");
    from.pipe(to).pipe(from);
    from.on("error", () => to.destroy());
    to.on("error", () => from.destroy());
  }).listen(port);
}
// The hooks-only port for a tunnel or own proxy of yours (compose.yml publishes it on 127.0.0.1): the proxy's site on it serves
// webhooks and forms. The stack's tunnel has another one, 8679, which the proxy serves only while the `tunnel` profile is on.
const hooksPort = hooksOnly ? 8679 : 8678;
createServer((from) => {
  const to = connect(hooksPort, "proxy");
  from.pipe(to).pipe(from);
  from.on("error", () => to.destroy());
  to.on("error", () => from.destroy());
}).listen(hooksPort);
process.on("SIGTERM", () => process.exit(0));
