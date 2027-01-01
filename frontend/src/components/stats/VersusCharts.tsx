import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { VersusStatsResponse } from "../../types/api";
import { tooltipContainerStyle, tooltipTextStyle } from "./tooltipStyles";

type Hour = VersusStatsResponse["hourly"][number];

const AXIS = "#A9B3B9";
const GRID = "#353739";
// Checked for colour-blind separation and contrast on the card background.
const BLUE = "#4C9AFF";
const AQUA = "#2A9D8F";
const RED = "#dc3c3d";
const HEIGHT = 300;
const DAYS = 7;

const day = (time: string): string =>
  new Date(time).toLocaleDateString(undefined, {
    month: "numeric",
    day: "numeric",
  });

const hourOfDay = (time: string): string =>
  `${day(time)} ${new Date(time).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  })}`;

const COLUMNS = [
  ["connections", "Connections"],
  ["players", "Players"],
  ["rooms", "Open rooms"],
  ["playing", "Rooms in play"],
  ["roomsCreated", "Rooms created"],
  ["gamesStarted", "Games started"],
  ["refused", "Refused"],
] as const;

const hasActivity = (hour: Hour): boolean =>
  COLUMNS.some(([key]) => hour[key] > 0);

// The window starts part way through a day, so that first one is left out.
function perDay(hourly: Hour[]) {
  const days = new Map<
    string,
    Pick<Hour, "roomsCreated" | "gamesStarted" | "refused">
  >();
  for (const { hour, roomsCreated, gamesStarted, refused } of hourly) {
    const total = days.get(day(hour));
    days.set(day(hour), {
      roomsCreated: (total?.roomsCreated ?? 0) + roomsCreated,
      gamesStarted: (total?.gamesStarted ?? 0) + gamesStarted,
      refused: (total?.refused ?? 0) + refused,
    });
  }
  return [...days].slice(-DAYS).map(([date, totals]) => ({ date, ...totals }));
}

type TooltipProps = {
  active?: boolean;
  label?: string | number;
  payload?: readonly { name?: string | number; value?: unknown }[];
  format?: (label: string) => string;
};

const ChartTooltip = ({ active, label, payload, format }: TooltipProps) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={tooltipContainerStyle}>
      <p style={tooltipTextStyle}>{format ? format(String(label)) : label}</p>
      {payload.map((entry) => (
        <p key={entry.name} style={tooltipTextStyle}>
          {entry.name}: {String(entry.value)}
        </p>
      ))}
    </div>
  );
};

const legendText = (value: string) => (
  <span style={{ color: AXIS }}>{value}</span>
);

function HourlyLines({
  hourly,
  lines,
}: {
  hourly: Hour[];
  lines: { key: keyof Hour; name: string; color: string }[];
}) {
  const midnights = hourly
    .filter(({ hour }) => new Date(hour).getHours() === 0)
    .map(({ hour }) => hour);

  return (
    <ResponsiveContainer width="100%" height={HEIGHT}>
      <LineChart data={hourly}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis
          dataKey="hour"
          ticks={midnights}
          tickFormatter={day}
          stroke={AXIS}
        />
        <YAxis allowDecimals={false} stroke={AXIS} />
        <Tooltip content={<ChartTooltip format={hourOfDay} />} />
        <Legend formatter={legendText} itemSorter={null} />
        {lines.map(({ key, name, color }) => (
          <Line
            key={key}
            dataKey={key}
            name={name}
            stroke={color}
            strokeWidth={2}
            dot={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

export default function VersusCharts({ hourly }: { hourly: Hour[] }) {
  const active = hourly.filter(hasActivity).reverse();
  if (active.length === 0) {
    return <p>No versus activity in the last 7 days.</p>;
  }

  return (
    <div className="versusStats__charts">
      <p className="versusStats__muted">
        Last 7 days. The line charts show the highest value of each hour.
      </p>
      <h3 className="h5">Players and connections</h3>
      <HourlyLines
        hourly={hourly}
        lines={[
          { key: "players", name: "Players", color: BLUE },
          { key: "connections", name: "Connections", color: AQUA },
        ]}
      />

      <h3 className="h5">Rooms</h3>
      <HourlyLines
        hourly={hourly}
        lines={[
          { key: "rooms", name: "Open rooms", color: BLUE },
          { key: "playing", name: "Rooms in play", color: AQUA },
        ]}
      />

      <h3 className="h5">Activity per day</h3>
      <ResponsiveContainer width="100%" height={HEIGHT}>
        <BarChart data={perDay(hourly)} barGap={2}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="date" stroke={AXIS} />
          <YAxis allowDecimals={false} stroke={AXIS} />
          <Tooltip
            content={<ChartTooltip />}
            cursor={{ fill: GRID, opacity: 0.5 }}
          />
          <Legend formatter={legendText} itemSorter={null} />
          {[
            { key: "roomsCreated", name: "Rooms created", color: BLUE },
            { key: "gamesStarted", name: "Games started", color: AQUA },
            { key: "refused", name: "Refused", color: RED },
          ].map(({ key, name, color }) => (
            <Bar
              key={key}
              dataKey={key}
              name={name}
              fill={color}
              maxBarSize={24}
              radius={[4, 4, 0, 0]}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>

      <details>
        <summary>Show the numbers as a table</summary>
        <div className="versusStats__table">
          <table className="table table-dark table-sm">
            <thead>
              <tr>
                <th scope="col">Hour</th>
                {COLUMNS.map(([key, name]) => (
                  <th key={key} scope="col">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {active.map((hour) => (
                <tr key={hour.hour}>
                  <th scope="row">{hourOfDay(hour.hour)}</th>
                  {COLUMNS.map(([key]) => (
                    <td key={key}>{hour[key]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
