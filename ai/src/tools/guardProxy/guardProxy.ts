import http from "node:http";
import net, { type AddressInfo, isIP } from "node:net";
import { isPrivateAddress, safeLookup } from "../httpGet/httpGet";

const IDLE_MS = 20_000;

const allowed = (host: string, port: number) => {
  const name = host.replace(/^\[|\]$/g, "");
  return [80, 443].includes(port) && !(isIP(name) && isPrivateAddress(name));
};

let address: Promise<string> | undefined;

/**
 * Everything the browser loads goes through this, because scripts on a page choose what to open.
 * It checks the address that is really connected to, so no page can reach our own network.
 */
export function guardProxy(): Promise<string> {
  return (address ??= new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const refuse = (status: number) => { if (!res.headersSent) res.writeHead(status); res.end(); };
      const url = URL.parse(req.url ?? "");
      if (url?.protocol !== "http:" || !allowed(url.hostname, Number(url.port || 80))) return refuse(403);
      const { "proxy-connection": _hop, ...headers } = req.headers;
      const upstream = http.request(url, { method: req.method, headers, lookup: safeLookup, agent: false, timeout: IDLE_MS }, (reply) => {
        res.writeHead(reply.statusCode ?? 502, reply.headers);
        reply.on("error", () => res.destroy());
        reply.pipe(res);
      });
      upstream.on("timeout", () => upstream.destroy());
      upstream.on("error", () => refuse(502));
      res.on("close", () => upstream.destroy());
      req.pipe(upstream);
    });
    server.on("connect", (req, client: net.Socket, head: Buffer) => {
      client.on("error", () => client.destroy());
      const target = URL.parse(`http://${req.url}`);
      const port = Number(target?.port || 80);
      if (!target || !allowed(target.hostname, port)) return void client.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      const upstream = net.connect({ host: target.hostname.replace(/^\[|\]$/g, ""), port, lookup: safeLookup }, () => {
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        upstream.write(head);
        upstream.pipe(client);
        client.pipe(upstream);
      });
      upstream.setTimeout(IDLE_MS, () => upstream.destroy());
      upstream.on("error", () => client.destroy());
      client.on("close", () => upstream.destroy());
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.unref();
      resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    });
  }));
}
