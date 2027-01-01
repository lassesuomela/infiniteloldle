import {
  createRenderQueue,
  type RenderJob,
} from "../../../services/versus/renderQueue";

const settle = () => new Promise((resolve) => setImmediate(resolve));

function setup() {
  const queue = createRenderQueue({ slots: 2, earlySlots: 1 });
  const started: string[] = [];
  const finish = new Map<string, () => void>();
  const add = (name: string, isUrgent: boolean) => {
    const job: RenderJob = { isUrgent };
    const result = queue.run(job, () => {
      started.push(name);
      return new Promise<string>((resolve) => {
        finish.set(name, () => resolve(name));
      });
    });
    return { job, result };
  };
  const end = async (name: string) => {
    finish.get(name)?.();
    await settle();
  };
  return { queue, started, add, end };
}

describe("the render queue", () => {
  it("runs as many urgent pictures as there are slots, in order", async () => {
    const { started, add, end } = setup();
    const first = add("a", true);
    add("b", true);
    add("c", true);
    expect(started).toEqual(["a", "b"]);

    await end("a");
    await expect(first.result).resolves.toBe("a");
    expect(started).toEqual(["a", "b", "c"]);
  });

  it("keeps a slot free of early pictures", async () => {
    const { started, add, end } = setup();
    add("early 1", false);
    add("early 2", false);
    expect(started).toEqual(["early 1"]);

    add("urgent", true);
    expect(started).toEqual(["early 1", "urgent"]);
    await end("early 1");
    expect(started).toEqual(["early 1", "urgent", "early 2"]);
  });

  it("starts a waiting urgent picture before older early ones", async () => {
    const { started, add, end } = setup();
    add("a", true);
    add("b", true);
    add("early", false);
    add("urgent", true);

    await end("a");
    expect(started).toEqual(["a", "b", "urgent"]);
  });

  it("moves an early picture up when its round is due", async () => {
    const { queue, started, add } = setup();
    add("early 1", false);
    const { job } = add("early 2", false);

    queue.hurry(job);
    expect(started).toEqual(["early 1", "early 2"]);
  });

  it("goes on after a picture that fails", async () => {
    const queue = createRenderQueue({ slots: 1, earlySlots: 1 });
    const failed = queue.run({ isUrgent: true }, async () => {
      throw new Error("bad picture");
    });
    const next = queue.run({ isUrgent: true }, async () => "next");

    await expect(failed).rejects.toThrow("bad picture");
    await expect(next).resolves.toBe("next");
  });
});
