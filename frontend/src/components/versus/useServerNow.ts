import { useEffect, useState } from "react";

const TICK_MS = 200;

export function useServerNow(clockOffset: number): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  return now + clockOffset;
}
