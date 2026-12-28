import request from "supertest";
import app from "../../app";
import cache from "../../cache/cache";
import {
  createVersusStatsRecorder,
  setVersusStatsSource,
} from "../../services/versus/stats";

const BROWSER = "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36";
const nothing = { connections: 0, players: 0, rooms: 0, playing: 0 };
const noPeak = { value: 0, at: null };

const get = () =>
  request(app).get("/api/stats/versus").set("User-Agent", BROWSER);

beforeEach(async () => {
  await cache.flush();
});

afterEach(() => {
  setVersusStatsSource(null);
});

describe("GET /api/stats/versus", () => {
  it("answers with zeros when there is no versus server and no history", async () => {
    const res = await get();

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: "success",
      live: { ...nothing, lobbies: 0, finished: 0 },
      limits: { rooms: 500, connections: 2000 },
      peaks: {
        connections: noPeak,
        players: noPeak,
        rooms: noPeak,
        playing: noPeak,
      },
    });
    expect(res.body.hourly).toHaveLength(168);
  });

  it("answers with the versus server's numbers", async () => {
    const live = { connections: 5, players: 4, rooms: 3, playing: 2 };
    const recorder = createVersusStatsRecorder(() => live);
    recorder.sample();
    setVersusStatsSource({
      live: () => ({ ...live, lobbies: 1, finished: 0 }),
      history: () => recorder.history(),
    });

    const res = await get();

    expect(res.body.live).toEqual({ ...live, lobbies: 1, finished: 0 });
    expect(res.body.peaks.connections.value).toBe(5);
    expect(res.body.hourly.at(-1)).toMatchObject(live);
  });
});
