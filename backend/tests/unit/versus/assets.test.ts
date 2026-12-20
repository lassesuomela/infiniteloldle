import { createDecipheriv } from "crypto";
import sharp from "sharp";
import {
  MAX_BLUR,
  prepareAsset,
  stageBlur,
  STAGES,
} from "../../../services/versus/assets";

let source: Buffer;

beforeAll(async () => {
  const width = 400;
  const height = 240;
  const raw = Buffer.alloc(width * height * 3);
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 37 + (i >> 7) * 91) % 256;
  source = await sharp(raw, { raw: { width, height, channels: 3 } })
    .webp()
    .toBuffer();
});

const unseal = (sealed: { iv: string; data: string }, key: Buffer): Buffer => {
  const data = Buffer.from(sealed.data, "base64");
  // WebCrypto's AES-GCM output is the ciphertext followed by a 16-byte tag.
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(sealed.iv, "base64"),
  );
  decipher.setAuthTag(data.subarray(-16));
  return Buffer.concat([
    decipher.update(data.subarray(0, -16)),
    decipher.final(),
  ]);
};

describe("stageBlur", () => {
  it("falls evenly from the full blur to none", () => {
    expect(STAGES).toBe(24);
    expect(stageBlur(0)).toBe(MAX_BLUR);
    expect(stageBlur(STAGES - 1)).toBe(0);
    expect(stageBlur(23 / 2)).toBeCloseTo(MAX_BLUR / 2);
  });
});

describe("prepareAsset", () => {
  it("has nothing to prepare for a round without a picture", async () => {
    await expect(prepareAsset({ kind: "none" })).resolves.toBeNull();
  });

  it("makes the stages, from small and blurred to a full sharp picture", async () => {
    const prepared = await prepareAsset({ kind: "image", source });
    if (!prepared) throw new Error("Nothing prepared");

    expect(prepared.stages).toHaveLength(STAGES);
    const sizes = await Promise.all(
      prepared.stages.map(async (stage) => {
        const { format, width } = await sharp(stage).metadata();
        expect(format).toBe("webp");
        return width;
      }),
    );
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    expect(sizes[0]).toBeLessThan(sizes[STAGES - 1] ?? 0);
    // A crop of a few percent per edge.
    expect(sizes[STAGES - 1]).toBeGreaterThanOrEqual(400 * 0.94 - 1);
    expect(sizes[STAGES - 1]).toBeLessThanOrEqual(400 * 0.98);
  });

  it("seals the first stage with its key", async () => {
    const prepared = await prepareAsset({ kind: "image", source });
    if (!prepared) throw new Error("Nothing prepared");

    expect(prepared.key).toHaveLength(32);
    expect(unseal(prepared.sealed, prepared.key)).toEqual(prepared.stages[0]);
    expect(() => unseal(prepared.sealed, Buffer.alloc(32, 1))).toThrow();
  });

  it("never sends the same bytes twice", async () => {
    const [first, second] = await Promise.all([
      prepareAsset({ kind: "image", source }),
      prepareAsset({ kind: "image", source }),
    ]);
    if (!first || !second) throw new Error("Nothing prepared");

    expect(first.id).not.toBe(second.id);
    expect(first.key.equals(second.key)).toBe(false);
    for (let stage = 0; stage < STAGES; stage++) {
      expect(first.stages[stage]?.equals(second.stages[stage] ?? source)).toBe(
        false,
      );
    }
    expect(first.stages.some((stage) => stage.equals(source))).toBe(false);
  });
});
