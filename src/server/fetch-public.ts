import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";

/**
 * Fetch a page the user named without letting it reach this machine or its network. The address is
 * checked at the moment of connecting, so a name that changes its answer cannot slip through.
 */
// Two lists: in one list, Node matches the IPv4-mapped range below against every IPv4 address.
const blocked4 = new net.BlockList();
const blocked6 = new net.BlockList();
for (const [ip, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3],
] as const) blocked4.addSubnet(ip, bits, "ipv4");
for (const [ip, bits] of [
  ["::", 96], ["::ffff:0:0", 96], ["64:ff9b::", 96], ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8],
] as const) blocked6.addSubnet(ip, bits, "ipv6");

export function isPublicAddress(ip: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (mapped) return isPublicAddress(mapped);
  const family = net.isIP(ip);
  if (family === 4) return !blocked4.check(ip, "ipv4");
  return family === 6 && !blocked6.check(ip, "ipv6");
}

const lookup: net.LookupFunction = (host, options, done) => {
  dns.lookup(host, { ...options, all: true }, (err, found) => {
    const list = found as unknown as dns.LookupAddress[] | undefined;
    if (err || !list?.length) return done(err ?? new Error("host not found"), "", 4);
    if (!list.every((a) => isPublicAddress(a.address))) return done(new Error("That address is not public"), "", 4);
    if (options.all) return done(null, list);
    done(null, list[0]!.address, list[0]!.family);
  });
};

const MAX_BYTES = 3_000_000;

function once(url: URL): Promise<{ status: number; location?: string; text: string }> {
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Only http and https addresses work");
  const literal = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(literal) && !isPublicAddress(literal)) throw new Error("That address is not public");
  return new Promise((resolve, reject) => {
    const req = (url.protocol === "https:" ? https : http).get(
      url,
      { lookup, headers: { accept: "text/html,text/css,*/*", "accept-encoding": "identity", "user-agent": "Mozilla/5.0 (compatible; design-extract)" }, signal: AbortSignal.timeout(10_000) },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > MAX_BYTES) req.destroy(new Error("That page is larger than 3 MB"));
          else chunks.push(c);
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, location: res.headers.location, text: Buffer.concat(chunks).toString("utf8") }));
        res.on("error", reject);
      },
    );
    req.on("error", reject);
  });
}

export async function fetchPublic(address: string): Promise<{ ok: boolean; status: number; text: string; url: string }> {
  let url = new URL(address);
  for (let hop = 0; hop < 5; hop++) {
    const res = await once(url);
    if (res.status >= 300 && res.status < 400 && res.location) {
      url = new URL(res.location, url);
      continue;
    }
    return { ok: res.status >= 200 && res.status < 300, status: res.status, text: res.text, url: url.href };
  }
  throw new Error("Too many redirects");
}
