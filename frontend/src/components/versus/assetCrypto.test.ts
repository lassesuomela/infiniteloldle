import { createCipheriv, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { openSealed } from "./assetCrypto";

// Sealed the way the server does it: AES-256-GCM, tag after the ciphertext.
function seal(image: Buffer, key: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([
    cipher.update(image),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  return { iv: iv.toString("base64"), data: data.toString("base64") };
}

describe("openSealed", () => {
  const key = randomBytes(32);
  const image = Buffer.from("RIFF....WEBPVP8 tiny picture");

  it("opens the first stage into a WebP data URL", async () => {
    const src = await openSealed(seal(image, key), key.toString("base64"));

    expect(src).toBe(`data:image/webp;base64,${image.toString("base64")}`);
  });

  it("is null for a wrong key or damaged data", async () => {
    const sealed = seal(image, key);

    await expect(
      openSealed(sealed, randomBytes(32).toString("base64")),
    ).resolves.toBeNull();
    await expect(
      openSealed(
        { ...sealed, data: sealed.data.slice(4) },
        key.toString("base64"),
      ),
    ).resolves.toBeNull();
    await expect(openSealed(sealed, "not base64!")).resolves.toBeNull();
  });
});
