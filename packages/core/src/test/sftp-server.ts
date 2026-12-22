// A small SFTP server of a test's own, on the SSH library's server side: it keeps the files in memory and notes what was
// asked of it. Only what writing a file needs is answered.
import { createServer, type Socket } from "node:net";
import ssh2 from "ssh2";

const { Server, utils } = ssh2;

/** A running test server. `log` has one line per operation, `logins` every login tried. */
export async function startSftp(login: { user: string; password?: string; publicKey?: string }) {
  const newKey = () => utils.generateKeyPairSync("ed25519").private;
  let hostKey = newKey();
  const files = new Map<string, Buffer>();
  const dirs = new Set<string>();
  const log: string[] = [];
  const logins: string[] = [];
  const open = new Set<Socket>();
  const state = { refuse: null as null | ((path: string) => boolean) };
  const allowed = login.publicKey ? utils.parseKey(login.publicKey) : null;

  const serve = () => new Server({ hostKeys: [hostKey] }, (client) => {
    client.on("error", () => {});
    client.on("authentication", (ctx) => {
      if (ctx.method === "none") return ctx.reject(["password", "publickey"]);
      logins.push(ctx.method);
      if (ctx.username !== login.user) return ctx.reject();
      if (ctx.method === "password" && login.password !== undefined && ctx.password === login.password) return ctx.accept();
      if (ctx.method === "publickey" && allowed && !(allowed instanceof Error)) {
        const key = Array.isArray(allowed) ? allowed[0]! : allowed;
        if (ctx.key.data.equals(key.getPublicSSH()) && (!ctx.signature || key.verify(ctx.blob!, ctx.signature, ctx.hashAlgo) === true)) return ctx.accept();
      }
      ctx.reject();
    });
    client.on("ready", () => client.on("session", (accept) => accept().on("sftp", (acceptSftp) => {
      const sftp = acceptSftp();
      const { STATUS_CODE: S, flagsToString } = utils.sftp;
      const handles = new Map<number, string>();
      let next = 0;
      const attrs = (size: number) => ({ mode: 0o100644, uid: 0, gid: 0, size, atime: 0, mtime: 0 });
      sftp.on("MKDIR", (id, path) => {
        if (dirs.has(path)) return sftp.status(id, S.FAILURE);
        dirs.add(path); log.push(`mkdir ${path}`); sftp.status(id, S.OK);
      });
      sftp.on("STAT", (id, path) => (files.has(path) ? sftp.attrs(id, attrs(files.get(path)!.length)) : sftp.status(id, S.NO_SUCH_FILE)));
      sftp.on("OPEN", (id, path, flags) => {
        const mode = flagsToString(flags);
        if (state.refuse?.(path)) return sftp.status(id, S.PERMISSION_DENIED);
        if (mode?.includes("x") && files.has(path)) return sftp.status(id, S.FAILURE);
        files.set(path, Buffer.alloc(0)); log.push(`open ${mode} ${path}`);
        const handle = Buffer.alloc(4);
        handle.writeUInt32BE(next);
        handles.set(next++, path);
        sftp.handle(id, handle);
      });
      sftp.on("WRITE", (id, handle, offset, data) => {
        const path = handles.get(handle.readUInt32BE(0))!;
        const before = files.get(path)!;
        const after = Buffer.alloc(Math.max(before.length, offset + data.length));
        before.copy(after);
        data.copy(after, offset);
        files.set(path, after);
        sftp.status(id, S.OK);
      });
      sftp.on("CLOSE", (id) => sftp.status(id, S.OK));
      sftp.on("RENAME", (id, from, to) => {
        if (files.has(to) || !files.has(from)) return sftp.status(id, S.FAILURE);
        files.set(to, files.get(from)!); files.delete(from); log.push(`rename ${to}`); sftp.status(id, S.OK);
      });
    })));
  });

  let server = serve();
  const listener = createServer((socket) => {
    open.add(socket);
    socket.on("close", () => open.delete(socket));
    server.injectSocket(socket);
  });
  await new Promise<void>((done) => listener.listen(0, "127.0.0.1", done));
  const address = listener.address() as { port: number };
  return {
    port: address.port, files, log, logins, state, open,
    /** Another host key from now on, as a replaced or impersonated server would show. */
    changeHostKey() { hostKey = newKey(); server = serve(); },
    stop: () => new Promise<void>((done) => { for (const s of open) s.destroy(); listener.close(() => done()); }),
  };
}
