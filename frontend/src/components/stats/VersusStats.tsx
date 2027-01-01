import "../../styles/VersusStats.css";

import { useEffect, useState } from "react";
import type { VersusStatsResponse } from "../../types/api";
import api from "../../utils/api";
import VersusCharts from "./VersusCharts";

const REFRESH_MS = 30_000;
const BUSY_FROM = 0.8;

const LEVELS = {
  ok: { icon: "✓", label: "OK" },
  busy: { icon: "!", label: "Busy" },
  full: { icon: "✕", label: "At capacity" },
};

const levelOf = (used: number, limit: number): keyof typeof LEVELS => {
  if (used >= limit) return "full";
  return used >= limit * BUSY_FROM ? "busy" : "ok";
};

const when = (time: string): string =>
  new Date(time).toLocaleString(undefined, {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

type Peak = VersusStatsResponse["peaks"]["rooms"];

function Tile({
  label,
  value,
  peak,
}: {
  label: string;
  value: number;
  peak: Peak;
}) {
  return (
    <section className="versusStats__tile" aria-label={label}>
      <h3 className="h5">{label}</h3>
      <p className="versusStats__value">{value}</p>
      <p className="versusStats__muted">
        {peak.at === null
          ? "No peak yet"
          : `Peak ${peak.value}, ${when(peak.at)}`}
      </p>
    </section>
  );
}

function Meter({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number;
}) {
  return (
    <div className="versusStats__meter">
      <p>
        {label}: {used} of {limit}
      </p>
      <meter
        className={`versusStats__bar versusStats--${levelOf(used, limit)}`}
        aria-label={label}
        min={0}
        max={limit}
        value={used}
      />
    </div>
  );
}

function Numbers({ stats }: { stats: VersusStatsResponse }) {
  const { live, limits, peaks, hourly } = stats;
  const level = levelOf(
    Math.max(live.rooms / limits.rooms, live.connections / limits.connections),
    1,
  );
  const refused = hourly.reduce((sum, hour) => sum + hour.refused, 0);

  return (
    <>
      <output className={`versusStats__status versusStats--${level}`}>
        <span aria-hidden="true">{LEVELS[level].icon}</span>
        {LEVELS[level].label}
      </output>
      <Meter label="Rooms" used={live.rooms} limit={limits.rooms} />
      <Meter
        label="Connections"
        used={live.connections}
        limit={limits.connections}
      />
      <p className="versusStats__muted">
        Refused because the server was full (last 7 days): {refused}
      </p>

      <div className="versusStats__tiles">
        <Tile
          label="Connections"
          value={live.connections}
          peak={peaks.connections}
        />
        <Tile
          label="Players in rooms"
          value={live.players}
          peak={peaks.players}
        />
        <Tile label="Open rooms" value={live.rooms} peak={peaks.rooms} />
        <Tile label="Rooms in play" value={live.playing} peak={peaks.playing} />
      </div>
      <p className="versusStats__muted">
        {live.lobbies} in the lobby, {live.finished} showing results
      </p>

      <VersusCharts hourly={hourly} />
    </>
  );
}

export default function VersusStats() {
  const [stats, setStats] = useState<VersusStatsResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const load = () => {
      api
        .get<VersusStatsResponse>("/stats/versus")
        .then(({ data }) => {
          if (!active) return;
          if (data.status === "success") setStats(data);
          setFailed(data.status !== "success");
        })
        .catch(() => {
          if (active) setFailed(true);
        });
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <div className="versusStats">
      <h2 className="h4">Versus mode</h2>
      {failed && (
        <p className="versusStats__muted">
          {stats
            ? "Could not refresh. These are the last numbers."
            : "Versus statistics are not available."}
        </p>
      )}
      {stats && <Numbers stats={stats} />}
    </div>
  );
}
