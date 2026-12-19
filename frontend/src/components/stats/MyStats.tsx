import { useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { initValues } from "../../utils/saveStats";

type StatPoint = { Dates: string; Value: number };
type ParsedStats = [StatPoint[], number];

const StatsTooltip = ({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: StatPoint }>;
}) => {
  if (active && payload && payload.length) {
    const { Dates, Value } = payload[0]?.payload ?? { Dates: "", Value: 0 };
    return (
      <div
        style={{
          backgroundColor: "#181a1c",
          padding: "8px",
          border: "1px solid #353739",
          borderRadius: "0.2rem",
        }}
      >
        <p style={{ margin: 0, color: "#fff" }}>Date: {Dates}</p>
        <p style={{ margin: 0, color: "#fff" }}>Value: {Value}</p>
      </div>
    );
  }
  return null;
};

function parse(data: string | null): ParsedStats {
  if (data === null) {
    return [[], 0];
  }
  const parsedData = JSON.parse(data);
  const days = Object.keys(parsedData);

  const dataPoints: StatPoint[] = [];
  let total = 0;

  for (const day of days) {
    dataPoints.push({
      Dates: new Date(day).toLocaleDateString(navigator.language, {
        dateStyle: "short",
      }),
      Value: parsedData[day].value,
    });
    total += parsedData[day].value;
  }
  return [dataPoints, total];
}

function loadStats() {
  if (!localStorage.getItem("token")) {
    return null;
  }

  const gamesPlayedData = localStorage.getItem("gamesPlayed");
  const triesPerDayData = localStorage.getItem("triesPerDay");
  const firstTriesPerDayData = localStorage.getItem("firstTriesPerDay");
  const scoresPerDayData = localStorage.getItem("scorePerDay");

  const today = new Date().toISOString().split("T")[0] ?? "";

  if (
    gamesPlayedData === null ||
    triesPerDayData === null ||
    firstTriesPerDayData === null ||
    scoresPerDayData === null ||
    JSON.parse(gamesPlayedData)[today] === undefined ||
    JSON.parse(triesPerDayData)[today] === undefined ||
    JSON.parse(firstTriesPerDayData)[today] === undefined ||
    JSON.parse(scoresPerDayData)[today] === undefined
  ) {
    initValues();
  }

  const [gamesPerDay, totalGames] = parse(gamesPlayedData);
  const [triesPerDay, totalGuesses] = parse(triesPerDayData);
  const [firstTriesPerDay, totalFirstTries] = parse(firstTriesPerDayData);
  const [scoresPerDay] = parse(scoresPerDayData);

  return {
    gamesPerDay,
    triesPerDay,
    firstTriesPerDay,
    scoresPerDay,
    totalGames,
    totalGuesses,
    totalFirstTries,
  };
}

export default function StatsData() {
  const [stats] = useState(loadStats);

  if (!stats) {
    return (
      <div className="d-flex justify-content-center">
        <h2>No data available</h2>
      </div>
    );
  }

  const {
    gamesPerDay,
    triesPerDay,
    firstTriesPerDay,
    scoresPerDay,
    totalGames,
    totalGuesses,
    totalFirstTries,
  } = stats;
  return (
    <div className="statsWrapper">
      <div className="d-flex justify-content-between pb-4 gap-4">
        <div>
          <h5>Total games played</h5>
          <p>{totalGames}</p>
        </div>
        <div>
          <h5>Total guesses</h5>
          <p>{totalGuesses}</p>
        </div>
        <div>
          <h5>Average guesses per game</h5>
          <p>{totalGames !== 0 ? (totalGuesses / totalGames).toFixed(0) : 0}</p>
        </div>
        <div>
          <h5>Total first tries</h5>
          <p>{totalFirstTries}</p>
        </div>
        <div>
          <h5>First tries rate</h5>
          <p>
            {totalGames !== 0
              ? ((totalFirstTries / totalGames) * 100).toFixed(0)
              : 0}{" "}
            %
          </p>
        </div>
      </div>
      <div className="d-flex gap-3 flex-column">
        <h4>Games won per day</h4>
        <ResponsiveContainer width={"100%"} height={500}>
          <LineChart data={gamesPerDay}>
            <CartesianGrid strokeDasharray="2 2" />
            <XAxis dataKey="Dates" />
            <YAxis />
            <Tooltip content={<StatsTooltip />} />
            <Line type="monotone" dataKey="Value" stroke="#4C9AFF" />
          </LineChart>
        </ResponsiveContainer>
        <h4>Score development per day</h4>
        <ResponsiveContainer width={"100%"} height={500}>
          <LineChart data={scoresPerDay}>
            <CartesianGrid strokeDasharray="2 2" />
            <XAxis dataKey="Dates" />
            <YAxis />
            <Tooltip content={<StatsTooltip />} />
            <Line type="monotone" dataKey="Value" stroke="#4C9AFF" />
          </LineChart>
        </ResponsiveContainer>
        <h4>Guesses per day</h4>
        <ResponsiveContainer width={"100%"} height={500}>
          <LineChart data={triesPerDay}>
            <CartesianGrid strokeDasharray="2 2" />
            <XAxis dataKey="Dates" />
            <YAxis />
            <Tooltip content={<StatsTooltip />} />
            <Line type="monotone" dataKey="Value" stroke="#4C9AFF" />
          </LineChart>
        </ResponsiveContainer>
        <h4>First tries per day</h4>
        <ResponsiveContainer width={"100%"} height={500}>
          <LineChart data={firstTriesPerDay}>
            <CartesianGrid strokeDasharray="2 2" />
            <XAxis dataKey="Dates" />
            <YAxis />
            <Tooltip content={<StatsTooltip />} />
            <Line type="monotone" dataKey="Value" stroke="#4C9AFF" />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
