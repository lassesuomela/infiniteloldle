const toBytes = (base64: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  // In slices: spreading a large array into one call overflows the stack.
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(binary);
}

// The server seals the first stage of a round's picture, so it can be sent
// early without being seen before the round starts. Null when it won't open.
export async function openSealed(
  sealed: { iv: string; data: string },
  key: string,
): Promise<string | null> {
  try {
    const secret = await crypto.subtle.importKey(
      "raw",
      toBytes(key),
      "AES-GCM",
      false,
      ["decrypt"],
    );
    const image = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: toBytes(sealed.iv) },
      secret,
      toBytes(sealed.data),
    );
    return `data:image/webp;base64,${toBase64(new Uint8Array(image))}`;
  } catch {
    return null;
  }
}
