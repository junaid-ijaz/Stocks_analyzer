import { ADSENSE_CLIENT, ADS_ON } from "@/lib/consent";

/** ads.txt: says Google may sell ads on this site, so no one else can pretend to. Only with ads on. */
export function GET() {
  if (!ADS_ON) return new Response("Not found", { status: 404 });
  const id = ADSENSE_CLIENT.replace(/^ca-/, ""); // "pub-…": ads.txt names the account without "ca-"
  return new Response(`google.com, ${id}, DIRECT, f08c47fec0942fa0\n`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
