import { vi } from "vitest";
import type { VersusAck, VersusSend } from "../../../types/versus";

export function fakeSend(
  reply: VersusAck<{ correct: boolean; roomCode: string }> = {
    ok: true,
    correct: false,
    roomCode: "QX7K2M9P",
  },
) {
  const send = vi.fn(async () => reply);
  return { send: send as unknown as VersusSend, calls: send.mock.calls };
}

export const stubMobile = (isMobile: boolean) => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: isMobile,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
};
