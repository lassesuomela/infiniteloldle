import { isIPv6 } from "net";
import { ipKeyGenerator } from "express-rate-limit";

const MAPPED_IPV4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i;

// One home connection usually gets a whole IPv6 /56 or /64, so a full
// address would let one person look like millions. Same grouping as app.ts.
export function addressKey(ip: string): string {
  const mapped = MAPPED_IPV4.exec(ip);
  if (mapped?.[1]) return mapped[1];
  return isIPv6(ip) ? ipKeyGenerator(ip, 56) : ip;
}
