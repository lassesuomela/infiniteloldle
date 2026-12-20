import { useEffect, useState } from "react";

const TICK_MS = 200;

// receivedAt keeps the time from trailing a snapshot that landed between ticks,
// which would show a 5 s countdown as 6.
export function useServerNow(clockOffset: number, receivedAt: number): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  return Math.max(now, receivedAt) + clockOffset;
}
