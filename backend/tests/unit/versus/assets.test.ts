import { createDecipheriv } from "crypto";
import sharp from "sharp";
import {
  MAX_BLUR,
  pictureKey,
  prepareAsset,
  reissue,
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

const plain = { monochrome: false, flipped: false, blur: "smooth" } as const;

const image = (bytes: Buffer) => ({
  kind: "image" as const,
  name: "art",
  read: async () => bytes,
});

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
    const prepared = await prepareAsset(image(source));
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
    const prepared = await prepareAsset(image(source));
    if (!prepared) throw new Error("Nothing prepared");

    expect(prepared.key).toHaveLength(32);
    expect(unseal(prepared.sealed, prepared.key)).toEqual(prepared.stages[0]);
    expect(() => unseal(prepared.sealed, Buffer.alloc(32, 1))).toThrow();
  });

  it("looks different each time it is rendered", async () => {
    const [first, second] = await Promise.all([
      prepareAsset(image(source)),
      prepareAsset(image(source)),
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

describe("a round's own copy of a shared picture", () => {
  it("has its own id and key, and shares the stages", async () => {
    const shared = await prepareAsset(image(source));
    if (!shared) throw new Error("Nothing prepared");
    const [first, second] = [reissue(shared), reissue(shared)];

    expect(new Set([shared.id, first.id, second.id]).size).toBe(3);
    expect(first.key.equals(second.key)).toBe(false);
    expect(first.sealed.data).not.toBe(second.sealed.data);
    expect(() => unseal(first.sealed, second.key)).toThrow();
    expect(unseal(first.sealed, first.key)).toEqual(shared.stages[0]);
    for (const [index, stage] of shared.stages.entries()) {
      expect(first.stages[index]).toBe(stage);
    }
  });
});

describe("the memory of a picture", () => {
  it("is one block of exactly its size", async () => {
    const prepared = await prepareAsset(image(source));
    if (!prepared) throw new Error("Nothing prepared");
    const blocks = new Set(prepared.stages.map((stage) => stage.buffer));
    expect([...blocks].map((block) => block.byteLength)).toEqual([
      prepared.stages.reduce((sum, { length }) => sum + length, 0),
    ]);
  });
});

describe("pictureKey", () => {
  it("differs for every picture and way of altering it", () => {
    const keys = [
      pictureKey("a", plain),
      pictureKey("b", plain),
      pictureKey("a", { ...plain, blur: "blocky" }),
      pictureKey("a", { ...plain, monochrome: true }),
      pictureKey("a", { ...plain, flipped: true }),
    ];
    expect(new Set(keys).size).toBe(keys.length);
    expect(pictureKey("a", { ...plain })).toBe(keys[0]);
  });
});

// A raw RGB read of a stage, for checking what the pixels look like.
async function pixels(stage: Buffer) {
  const { data, info } = await sharp(stage)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

// Red in the top left, blue everywhere else.
async function markedSource(): Promise<Buffer> {
  const width = 400;
  const height = 240;
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const red = x < 100 && y < 60;
      raw.set(red ? [255, 0, 0] : [0, 0, 255], (y * width + x) * 3);
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } })
    .webp({ lossless: true })
    .toBuffer();
}

const colourSpread = (data: Buffer): number => {
  let spread = 0;
  for (let i = 0; i < data.length; i += 3) {
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    spread = Math.max(spread, Math.abs(r - g), Math.abs(g - b));
  }
  return spread;
};

describe("monochrome", () => {
  it("takes the colour out of every stage", async () => {
    const prepared = await prepareAsset(image(source), {
      ...plain,
      monochrome: true,
    });
    if (!prepared) throw new Error("Nothing prepared");

    for (const stage of prepared.stages) {
      // eslint-disable-next-line no-await-in-loop
      expect(colourSpread((await pixels(stage)).data)).toBeLessThanOrEqual(3);
    }
  });

  it("leaves a coloured picture coloured otherwise", async () => {
    const prepared = await prepareAsset(image(source), plain);
    if (!prepared) throw new Error("Nothing prepared");

    const last = prepared.stages[STAGES - 1] ?? source;
    expect(colourSpread((await pixels(last)).data)).toBeGreaterThan(40);
  });
});

describe("a picture with transparency", () => {
  it.each(["smooth", "blocky"] as const)(
    "keeps it with monochrome and %s blur",
    async (blur) => {
      const icon = await sharp({
        create: {
          width: 64,
          height: 64,
          channels: 4,
          background: { r: 200, g: 40, b: 40, alpha: 0.5 },
        },
      })
        .webp({ lossless: true })
        .toBuffer();

      const prepared = await prepareAsset(image(icon), {
        monochrome: true,
        flipped: false,
        blur,
      });

      for (const stage of prepared?.stages ?? []) {
        // eslint-disable-next-line no-await-in-loop
        expect((await sharp(stage).metadata()).hasAlpha).toBe(true);
      }
    },
  );
});

describe("flipped", () => {
  const redAt = async (stage: Buffer, fromRight: boolean) => {
    const { data, width, height } = await pixels(stage);
    const x = fromRight ? width - 12 : 12;
    const y = fromRight ? height - 12 : 12;
    const at = (y * width + x) * 3;
    return (data[at] ?? 0) > 200 && (data[at + 2] ?? 255) < 60;
  };

  it("turns the sharp picture upside down", async () => {
    const marked = await markedSource();
    const flipped = await prepareAsset(image(marked), {
      ...plain,
      flipped: true,
    });
    const upright = await prepareAsset(image(marked), plain);
    if (!flipped || !upright) throw new Error("Nothing prepared");

    const [first, last] = [
      flipped.stages[STAGES - 1],
      upright.stages[STAGES - 1],
    ];
    if (!first || !last) throw new Error("No sharp stage");
    await expect(redAt(last, false)).resolves.toBe(true);
    await expect(redAt(last, true)).resolves.toBe(false);
    await expect(redAt(first, true)).resolves.toBe(true);
    await expect(redAt(first, false)).resolves.toBe(false);
  });
});

describe("blocky blur", () => {
  // Columns where some row changes colour are the edges between blocks.
  const edges = async (stage: Buffer) => {
    const { data, width, height } = await pixels(stage);
    const columns = new Set<number>();
    const rows = new Set<number>();
    const differs = (a: number, b: number) =>
      data[a] !== data[b] ||
      data[a + 1] !== data[b + 1] ||
      data[a + 2] !== data[b + 2];
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const at = (y * width + x) * 3;
        if (x > 0 && differs(at, at - 3)) columns.add(x);
        if (y > 0 && differs(at, at - width * 3)) rows.add(y);
      }
    }
    const sorted = (set: Set<number>) => [...set].sort((a, b) => a - b);
    return { columns: sorted(columns), rows: sorted(rows), width, height };
  };

  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

  it("makes square blocks that get finer at every stage", async () => {
    const prepared = await prepareAsset(image(source), {
      ...plain,
      blur: "blocky",
    });
    if (!prepared) throw new Error("Nothing prepared");

    const counts: number[] = [];
    for (const [index, stage] of prepared.stages.entries()) {
      if (index === STAGES - 1) break;
      // eslint-disable-next-line no-await-in-loop
      const { columns, rows, width, height } = await edges(stage);
      const cell = columns.reduce(gcd, width);
      // Late stages are fine enough to be a single pixel per cell.
      if (index < 10) {
        expect(cell).toBeGreaterThan(1);
        expect(rows.reduce(gcd, height)).toBe(cell);
      }
      expect(width % cell).toBe(0);
      counts.push(width / cell);
    }
    expect(counts[0]).toBe(Math.ceil(1 / (3.5 * stageBlur(0))));
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
    expect(counts.at(-1)).toBeGreaterThan(counts[0] ?? 0);
  });

  it("ends on the sharp picture", async () => {
    const smooth = await prepareAsset(image(source), plain);
    const blocky = await prepareAsset(image(source), {
      ...plain,
      blur: "blocky",
    });
    if (!smooth || !blocky) throw new Error("Nothing prepared");

    const [a, b] = [smooth.stages[STAGES - 1], blocky.stages[STAGES - 1]];
    if (!a || !b) throw new Error("No sharp stage");
    const [sharpA, sharpB] = await Promise.all([
      sharp(a).metadata(),
      sharp(b).metadata(),
    ]);
    expect(sharpB.width).toBeGreaterThanOrEqual(400 * 0.94 - 1);
    expect(sharpB.width).toBeLessThanOrEqual(400 * 0.98);
    expect(sharpA.format).toBe(sharpB.format);
    expect((await edges(b)).columns.length).toBeGreaterThan(100);
  });

  it("combines with monochrome and flipping", async () => {
    const prepared = await prepareAsset(image(source), {
      monochrome: true,
      flipped: true,
      blur: "blocky",
    });
    if (!prepared) throw new Error("Nothing prepared");

    expect(prepared.stages).toHaveLength(STAGES);
    expect(
      colourSpread((await pixels(prepared.stages[0] ?? source)).data),
    ).toBe(0);
  });

  it("copes with a picture smaller than its cells", async () => {
    const tiny = await sharp({
      create: { width: 6, height: 4, channels: 3, background: "#c33" },
    })
      .webp({ lossless: true })
      .toBuffer();

    const prepared = await prepareAsset(image(tiny), {
      ...plain,
      blur: "blocky",
    });

    expect(prepared?.stages).toHaveLength(STAGES);
  });

  it("still has nothing to prepare without a picture", async () => {
    await expect(
      prepareAsset({ kind: "none" }, { ...plain, blur: "blocky" }),
    ).resolves.toBeNull();
  });
});
