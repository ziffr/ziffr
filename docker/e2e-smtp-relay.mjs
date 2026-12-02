// Part of the fresh-install test (docker/e2e-test.sh, ticket #1755). A tiny SMTP server that hands every message to the test's
// IMAP server (GreenMail) for the one mailbox user, whatever address it was sent to: GreenMail does not know plus addresses
// (name+token@domain), and a real mail server delivers them to the name's mailbox. Node built-ins only; test use only.
import net from "node:net";

const BOX = "ziffr@e2e.test";
const UPSTREAM = { host: "imap", port: 3025 };

/** Sends one message to the upstream SMTP server, addressed to the mailbox user; resolves when it said 250 after DATA. */
function deliver(from, data) {
  return new Promise((resolve, reject) => {
    const up = net.connect(UPSTREAM);
    const steps = [`EHLO relay.e2e.test`, `MAIL FROM:<${from}>`, `RCPT TO:<${BOX}>`, `DATA`, `${data}\r\n.`, `QUIT`];
    let i = -1;
    let buf = "";
    up.on("error", reject);
    up.on("data", (d) => {
      buf += d.toString("utf8");
      const lines = buf.split("\r\n").filter(Boolean);
      const last = lines[lines.length - 1];
      if (!last || !/^\d{3} /.test(last)) return;
      buf = "";
      if (last[0] === "4" || last[0] === "5") { up.destroy(); reject(new Error(last)); return; }
      i += 1;
      if (i < steps.length) up.write(`${steps[i]}\r\n`);
      if (i === steps.length - 1) { up.end(); resolve(); }
    });
  });
}

net.createServer((sock) => {
  let from = "";
  let data = null;
  let buf = "";
  sock.on("error", () => {});
  sock.write("220 relay.e2e.test ready\r\n");
  sock.on("data", async (d) => {
    buf += d.toString("utf8");
    if (data !== null) {
      data += buf; buf = "";
      if (data.endsWith("\r\n.\r\n")) {
        const body = data.slice(0, -5);
        data = null;
        try { await deliver(from, body); sock.write("250 delivered\r\n"); } catch (e) { sock.write(`451 ${String(e.message ?? e).slice(0, 100)}\r\n`); }
      }
      return;
    }
    while (buf.includes("\r\n")) {
      const line = buf.slice(0, buf.indexOf("\r\n"));
      buf = buf.slice(line.length + 2);
      const cmd = line.slice(0, 4).toUpperCase();
      if (cmd === "EHLO" || cmd === "HELO") sock.write("250 relay.e2e.test\r\n");
      else if (cmd === "MAIL") { from = /<([^>]*)>/.exec(line)?.[1] ?? ""; sock.write("250 ok\r\n"); }
      else if (cmd === "RCPT") sock.write("250 ok\r\n");
      else if (cmd === "DATA") { data = buf; buf = ""; sock.write("354 go\r\n"); if (data.endsWith("\r\n.\r\n")) { /* message already complete */ } }
      else if (cmd === "QUIT") { sock.write("221 bye\r\n"); sock.end(); }
      else sock.write("250 ok\r\n");
    }
  });
}).listen(2525);
