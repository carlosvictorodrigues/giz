import { createServer } from "node:https";
import { readFileSync } from "node:fs";
import { randomBytes, X509Certificate } from "node:crypto";
import { networkInterfaces } from "node:os";
import { WebSocketServer } from "ws";
import selfsigned from "selfsigned";
const secret = () => randomBytes(24).toString("base64url");
export const localAddress = () =>
  Object.values(networkInterfaces())
    .flat()
    .find(
      (x) =>
        x.family === "IPv4" &&
        !x.internal &&
        /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(x.address) &&
        !Object.entries(networkInterfaces()).some(
          ([n, dev]) =>
            /vEthernet|docker|virtualbox/i.test(n) &&
            dev.some((i) => i.address === x.address),
        ),
    )?.address;
let tls;
export const certificate = (host) => (tls ??= cert(host));
async function cert(host) {
  if (process.env.AULA_TLS_CERT && process.env.AULA_TLS_KEY)
    return {
      key: readFileSync(process.env.AULA_TLS_KEY),
      cert: readFileSync(process.env.AULA_TLS_CERT),
    };
  const p = await selfsigned.generate([{ name: "commonName", value: host }], {
    keySize: 2048,
    algorithm: "sha256",
    notAfterDate: new Date(Date.now() + 86400000),
    extensions: [
      { name: "basicConstraints", cA: false },
      { name: "subjectAltName", altNames: [{ type: 7, ip: host }] },
    ],
  });
  return { key: p.private, cert: p.cert };
}
function send(s, obj) {
  if (s?.readyState === 1) s.send(JSON.stringify(obj));
}
export function attachPairing(http, origin) {
  const desk = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  http.on("upgrade", (req, socket, head) => {
    if (req.url !== "/desk") return;
    if (
      req.headers.origin !== origin ||
      req.headers.host !== new URL(origin).host ||
      desk.clients.size
    )
      return socket.destroy();
    desk.handleUpgrade(req, socket, head, (ws) => desk.emit("connection", ws));
  });
  desk.on("connection", async (laptop) => {
    const host = process.env.AULA_IP || localAddress();
    if (
      !host ||
      !/^(127\.0\.0\.1$|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
    ) {
      send(laptop, {
        error: "Este computador não está em uma rede local, e o celular não pode ser conectado.",
      });
      return laptop.close();
    }
    let mobile,
      invite = secret(),
      resume = "",
      until = Date.now() + 120000,
      server,
      timeout,
      life,
      count = 0;
    const hub = new WebSocketServer({
      noServer: true,
      maxPayload: 2800000,
      perMessageDeflate: false,
    });
    function end() {
      clearTimeout(timeout);
      clearTimeout(life);
      for (const c of hub.clients) c.terminate();
      server?.close();
      server?.closeAllConnections();
    }
    laptop.once("close", end);
    laptop.on("error", () => laptop.terminate());
    try {
      const keys = await certificate(host);
      if (laptop.readyState !== 1) return;
      const port = Number(process.env.AULA_PORT || 5274),
        address = "https://" + host + ":" + port;
      const html = readFileSync(new URL("phone.html", import.meta.url)),
        js = readFileSync(new URL("phone.js", import.meta.url));
      server = createServer(keys, (req, res) => {
        if (
          req.headers.host !== host + ":" + port ||
          req.method !== "GET" ||
          !["/", "/phone.js"].includes(req.url)
        ) {
          res.writeHead(404);
          return res.end();
        }
        res.writeHead(200, {
          "Content-Type":
            req.url === "/"
              ? "text/html; charset=utf-8"
              : "text/javascript; charset=utf-8",
          "Referrer-Policy": "no-referrer",
          "Cache-Control": "no-store",
          "Permissions-Policy": "microphone=(),camera=(self)",
          "Content-Security-Policy":
            "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; connect-src 'self' wss://" +
            host +
            ":" +
            port +
            "; media-src blob:; img-src blob: data:",
        });
        res.end(req.url === "/" ? html : js);
      });
      server.on("upgrade", (req, socket, head) => {
        if (
          req.url !== "/send" ||
          req.headers.origin !== address ||
          req.headers.host !== host + ":" + port ||
          hub.clients.size >= 5
        )
          return socket.destroy();
        hub.handleUpgrade(req, socket, head, (c) => {
          const auth = setTimeout(() => c.terminate(), 4500);
          c.on("error", () => c.terminate());
          c.on("close", () => {
            clearTimeout(auth);
            if (c === mobile) {
              mobile = null;
              send(laptop, { offline: true });
            }
          });
          c.on("message", (data, binary) => {
            if (c !== mobile) {
              if (binary || data.length > 80) return c.close(4003);
              const token = data.toString();
              if (!(
                (invite && token === invite && Date.now() < until) ||
                (resume && token === resume)
              ))
                return c.close(4003);
              clearTimeout(auth);
              clearTimeout(timeout);
              invite = "";
              resume ||= secret();
              const prev = mobile;
              mobile = c;
              prev?.terminate();
              send(c, { linked: resume });
              send(laptop, { linked: true });
              return;
            }
            if (laptop.readyState !== 1) return c.close();
            if (!binary) {
              if (["live", "stop"].includes(data.toString()))
                send(laptop, { video: data.toString() === "live" });
              return;
            }
            if (
              ![1, 2].includes(data[0]) ||
              data[1] !== 255 ||
              data[2] !== 216 ||
              data[3] !== 255
            )
              return c.close(4002);
            if (data[0] === 1 && ++count > 25)
              return send(c, { error: "O limite de fotos desta conexão foi atingido." });
            if (
              data[0] === 2 &&
              (laptop.bufferedAmount > 300000 || data.length > 400000)
            )
              return;
            laptop.send(data, { binary: true });
          });
        });
      });
      laptop.on("message", (msg) => {
        if (["ok", "full", "stop"].includes(msg.toString()))
          send(mobile, { result: msg.toString() });
      });
      server.on("error", () => {
        send(laptop, { error: "A porta usada pelo celular está ocupada por outro programa." });
        laptop.close();
      });
      server.listen(port, host, () => {
        if (laptop.readyState !== 1) return end();
        send(laptop, {
          url: address + "/#" + invite,
          until,
          fingerprint: new X509Certificate(keys.cert).fingerprint256,
          local: !process.env.AULA_TLS_CERT,
        });
        timeout = setTimeout(() => {
          send(laptop, { error: "O código expirou." });
          laptop.close();
        }, 120000);
        life = setTimeout(() => laptop.close(), 1800000);
      });
    } catch {
      send(laptop, { error: "A conexão segura com o celular não pôde ser criada." });
      laptop.close();
    }
  });
}
