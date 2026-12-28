import { useSyncExternalStore } from "react";

const QUERY = "(max-width: 767px)";

function subscribe(onChange: () => void): () => void {
  // jsdom has no matchMedia.
  const media = window.matchMedia?.(QUERY);
  media?.addEventListener("change", onChange);
  return () => media?.removeEventListener("change", onChange);
}

const isMobile = () => window.matchMedia?.(QUERY).matches ?? false;

export const useIsMobile = (): boolean =>
  useSyncExternalStore(subscribe, isMobile);
