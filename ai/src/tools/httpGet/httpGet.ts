import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";

export const USER_AGENT = "TestAbcEngineerNetworkBot/1.0";
const TIMEOUT_MS = 20_000;
const MAX_BYTES = 15 * 1024 * 1024;

export type FetchProblem = "timeout" | "network" | "too_large" | "private_address";
export class GetError extends Error {
  constructor(readonly problem: FetchProblem) {
    super(problem);
  }
}
export interface RawResponse {
  status: number;
  headers: Record<string, string | undefined>;
  body: Buffer;
}
export type Get = (url: URL) => Promise<RawResponse>;

const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3],
] as const) blocked.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [
  ["::", 127], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8],
] as const) blocked.addSubnet(net, bits, "ipv6");

export function isPrivateAddress(address: string): boolean {
  // BlockList also applies the IPv4 rules to addresses like ::ffff:10.0.0.1.
  return blocked.check(address, isIP(address) === 6 ? "ipv6" : "ipv4");
}

/**
 * Checks the address that is really used for the connection. Checking the name earlier
 * would let a site answer with a public address first and a private one afterwards.
 */
export const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { all: true }, (error, addresses) => {
    const first = addresses?.[0];
    if (error || !first) return callback(error ?? new Error("no address"), "", 0);
    if (addresses.some((a) => isPrivateAddress(a.address))) return callback(new GetError("private_address"), "", 0);
    if (options.all) return callback(null, addresses);
    callback(null, first.address, first.family);
  });
};

function decompress(body: Buffer, encoding: string | undefined): Buffer {
  const options = { maxOutputLength: MAX_BYTES };
  if (encoding === "gzip") return gunzipSync(body, options);
  if (encoding === "br") return brotliDecompressSync(body, options);
  if (encoding === "deflate") return inflateSync(body, options);
  return body;
}

/** One request. It does not follow redirects, so the caller can check every address. */
export const httpGet: Get = (url) => new Promise((resolve, reject) => {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  // A plain IP address never goes through the lookup above.
  if (isIP(host) && isPrivateAddress(host)) return reject(new GetError("private_address"));
  const toProblem = (error: unknown) => (error instanceof GetError ? error : new GetError("network"));

  const request = (url.protocol === "https:" ? https : http).get(url, {
    lookup: safeLookup, agent: false,
    headers: { "user-agent": USER_AGENT, accept: "text/html,application/pdf,text/csv,*/*;q=0.5", "accept-encoding": "gzip, br" },
  }, (response) => {
    const chunks: Buffer[] = [];
    let size = 0;
    response.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BYTES) request.destroy(new GetError("too_large"));
      else chunks.push(chunk);
    });
    response.on("error", (error) => reject(toProblem(error)));
    response.on("end", () => {
      try {
        const headers = { "content-type": response.headers["content-type"], location: response.headers.location };
        const body = decompress(Buffer.concat(chunks), response.headers["content-encoding"]);
        resolve({ status: response.statusCode ?? 0, headers, body });
      } catch {
        reject(new GetError("network"));
      }
    });
  });
  // One limit for the whole request, so a site cannot keep us busy by sending slowly.
  const timer = setTimeout(() => request.destroy(new GetError("timeout")), TIMEOUT_MS);
  request.on("error", (error) => reject(toProblem(error)));
  request.on("close", () => clearTimeout(timer));
});
