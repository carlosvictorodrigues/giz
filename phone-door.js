// The whole lesson on a telephone. The program only answers this computer, so
// that nobody else on the network spends the key of its owner. This is a second
// door, closed until somebody opens it here, for one telephone at a time: the
// code on the screen works once, and leaves a pass that lasts for some hours.
// What comes through it can give a lesson, and cannot see or change the key.
import { createServer as plainServer } from "node:http";
import { createServer as safeServer } from "node:https";
import { execFile } from "node:child_process";
import { randomBytes, timingSafeEqual, X509Certificate } from "node:crypto";
import { certificate, localAddress } from "./pairing.js";

const pass = "giz_celular";
const secret = () => randomBytes(24).toString("base64url");
const same = (a, b) => {
  const [x, y] = [a, b].map((s) => Buffer.from(String(s || "")));
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
};
export const forPhone = new Set(["/api/status", "/api/live", "/api/plan", "/api/metrics", "/api/end", "/api/read", "/api/locate"]);
const minutes = (n) => n * 60000;

// Telephones only give the microphone to an address with a good certificate.
// Tailscale has one for each computer. If somebody asked it to serve this port,
// that is the best address: no warning, and it works away from home too.
const places = ["tailscale", ...(process.platform === "win32" ? ["C:\\Program Files\\Tailscale\\tailscale.exe"] : ["/Applications/Tailscale.app/Contents/MacOS/Tailscale"])];
const run = (file, args) => new Promise((done) => execFile(file, args, { timeout: 4000, windowsHide: true }, (e, out) => done(e ? null : out)));
export function servedAt(status, port) {
  for (const [name, { Handlers = {} } = {}] of Object.entries(status?.Web || {})) {
    // A public address is not for this.
    if (status.AllowFunnel?.[name]) continue;
    const to = Handlers["/"]?.Proxy || "";
    if (/^https?:\/\/(?:127\.0\.0\.1|localhost):(\d+)\/?$/.exec(to)?.[1] === String(port)) return "https://" + name.replace(/:443$/, "");
  }
  return "";
}
async function tailnet(port) {
  for (const file of places) {
    const out = await run(file, ["serve", "status", "--json"]);
    if (out === null) continue;
    try {
      return servedAt(JSON.parse(out), port);
    } catch {
      return "";
    }
  }
  return "";
}
const page = (text) =>
  `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Giz</title><body style="margin:0;padding:18vh 28px;font:500 18px/1.5 system-ui,sans-serif;color:#0f1c2e"><h1 style="font-size:52px;margin:0 0 16px;letter-spacing:-.05em">Giz</h1><p>${text}</p></body></html>`;

// "http" is the server of this computer, "desk" how it is called there.
export function phoneDoor(http, desk, { port = Number(process.env.AULA_CELULAR_PORT || 5275), find = tailnet, address = localAddress, keys = certificate } = {}) {
  let door = null;
  const close = () => {
    const old = door;
    door = null;
    clearTimeout(old?.timer);
    old?.server?.close();
    old?.server?.closeAllConnections();
  };
  const stay = (d, ms) => {
    clearTimeout(d.timer);
    d.timer = setTimeout(() => door === d && close(), ms);
    d.timer.unref?.();
  };
  function enter(d, req, res) {
    const say = (status, text) => {
      res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" });
      res.end(page(text));
    };
    const url = String(req.url);
    if (req.headers.host !== d.host) return say(403, "Endereço recusado.");
    const mine = (req.headers.cookie || "").split(/;\s*/).find((c) => c.startsWith(pass + "="))?.slice(pass.length + 1),
      known = same(mine, d.pass);
    const invite = req.method === "GET" && url.match(/^\/\?convite=([\w-]{20,60})$/)?.[1];
    if (invite) {
      if (!known) {
        if (!d.invite || Date.now() > d.until || !same(invite, d.invite)) {
          // Nobody guesses it, and nobody gets to try for long.
          if (++d.wrong > 20) close();
          return say(403, "Este código já foi usado ou expirou. Gere outro no computador.");
        }
        d.invite = "";
        d.pass = secret();
        d.linked = true;
      }
      res.writeHead(303, { Location: "/", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", ...(known ? {} : { "Set-Cookie": `${pass}=${d.pass}; Path=/; Max-Age=14400; HttpOnly; Secure; SameSite=Lax` }) });
      return res.end();
    }
    if (!known) return say(403, "Abra a aula pelo código mostrado no computador.");
    const path = url.split("?")[0];
    if ((path.startsWith("/api/") ? !forPhone.has(url) : !["GET", "HEAD"].includes(req.method)) || (req.method === "POST" && req.headers.origin !== d.origin)) {
      res.writeHead(403, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      return res.end('{"code":"celular"}');
    }
    stay(d, minutes(180));
    // From here on it is one more request of this computer, marked as what it is.
    req.phone = true;
    Object.assign(req.headers, { host: desk.host, cookie: desk.cookie });
    if (req.headers.origin) req.headers.origin = desk.origin;
    http.emit("request", req, res);
  }
  async function open() {
    close();
    const served = await find(port),
      host = served ? "127.0.0.1" : address();
    if (!host) return { erro: "rede" };
    const tls = served ? null : await keys(host),
      origin = served || "https://" + host + ":" + port;
    const d = { origin, host: new URL(origin).host, invite: secret(), pass: "", until: Date.now() + minutes(5), linked: false, wrong: 0 };
    const handler = (req, res) => (door === d ? enter(d, req, res) : req.socket.destroy());
    d.server = tls ? safeServer(tls, handler) : plainServer(handler);
    d.server.on("upgrade", (_, socket) => socket.destroy());
    try {
      await new Promise((done, failed) => {
        d.server.once("error", failed);
        d.server.listen(port, host, done);
      });
    } catch {
      return { erro: "porta" };
    }
    d.server.on("error", () => door === d && close());
    door = d;
    stay(d, minutes(6));
    return { url: origin + "/?convite=" + d.invite, ate: d.until, local: !!tls && !process.env.AULA_TLS_CERT, ...(tls ? { impressao: new X509Certificate(tls.cert).fingerprint256 } : {}) };
  }
  return { open, close, state: () => ({ aberto: !!door, ligado: !!door?.linked }) };
}
