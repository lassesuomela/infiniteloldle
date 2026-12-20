const INVITE_PATH = /\/game\/versus\/([^/?#]+)/i;
const CODE = /^[A-Z0-9]{8}$/;

// Accepts a code as typed or a pasted invite link.
export function parseRoomCode(input: string): string | null {
  const text = input.replace(/\s/g, "");
  const code = (INVITE_PATH.exec(text)?.[1] ?? text).toUpperCase();
  return CODE.test(code) ? code : null;
}

export const formatRoomCode = (code: string): string =>
  `${code.slice(0, 4)} ${code.slice(4)}`;

export const inviteLink = (code: string, origin: string): string =>
  `${origin}/game/versus/${code}`;
