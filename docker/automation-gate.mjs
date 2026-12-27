// The way from Ziffr to the bundled Automation (spec 0015, docker/compose.yml `automation-gate`): inside the stack its
// host name is this process, which passes the connection on to the proxy's site for it without opening it. TLS ends at
// the proxy, so Ziffr's rule that it sends only over https holds. It reads nothing and holds no secret.
import { createServer, connect } from "node:net";

for (const port of new Set([443, Number(process.env.ZIFFR_HTTPS_PORT || 443)])) {
  createServer((from) => {
    const to = connect(8443, "proxy");
    from.pipe(to).pipe(from);
    from.on("error", () => to.destroy());
    to.on("error", () => from.destroy());
  }).listen(port);
}
process.on("SIGTERM", () => process.exit(0));
