import { logger } from "../../configs/logger";

/** One picture to render. `isUrgent` when players are already waiting for it. */
export type RenderJob = { isUrgent: boolean };

type Waiting = {
  job: RenderJob;
  queuedAt: number;
  start: () => Promise<void>;
};

// A picture players are waiting for that sat in the queue this long is worth a warning.
const SLOW_WAIT_MS = 5000;

/**
 * Decides which round picture is rendered next. One picture already fills Node's
 * default four worker threads, so starting more at once only makes all of them
 * late. `earlySlots` is how many may be rendered before anyone needs them; the
 * rest stay free for a room that is starting.
 */
export function createRenderQueue({ slots = 2, earlySlots = 1 } = {}) {
  const waiting: Waiting[] = [];
  let running = 0;
  let runningEarly = 0;

  function next(): Waiting | undefined {
    if (running >= slots) return undefined;
    const urgent = waiting.findIndex(({ job }) => job.isUrgent);
    if (urgent !== -1) return waiting.splice(urgent, 1)[0];
    return runningEarly < earlySlots ? waiting.shift() : undefined;
  }

  function pump(): void {
    for (let item = next(); item; item = next()) {
      // A job can turn urgent while it runs, but it gives back what it took.
      const isEarly = !item.job.isUrgent;
      running += 1;
      if (isEarly) runningEarly += 1;
      const startedAt = Date.now();
      const waitedMs = startedAt - item.queuedAt;
      const fields = {
        isUrgent: item.job.isUrgent,
        waitedMs,
        running,
        runningEarly,
        waiting: waiting.length,
      };
      if (item.job.isUrgent && waitedMs >= SLOW_WAIT_MS) {
        logger.warn(fields, "A versus picture waited long for the renderer");
      } else {
        logger.debug(fields, "Versus picture render started");
      }
      void item.start().finally(() => {
        running -= 1;
        if (isEarly) runningEarly -= 1;
        logger.debug(
          {
            renderMs: Date.now() - startedAt,
            running,
            waiting: waiting.length,
          },
          "Versus picture render finished",
        );
        pump();
      });
    }
  }

  return {
    run<T>(job: RenderJob, render: () => Promise<T>): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        waiting.push({
          job,
          queuedAt: Date.now(),
          start: () => render().then(resolve, reject),
        });
        pump();
      });
    },
    /** Its round is due now, so it stops giving way to others. */
    hurry(job: RenderJob): void {
      if (!job.isUrgent && waiting.some((item) => item.job === job)) {
        logger.debug(
          { waiting: waiting.length },
          "Queued versus picture hurried",
        );
      }
      job.isUrgent = true;
      pump();
    },
    isIdle: () => running === 0 && waiting.length === 0,
  };
}
