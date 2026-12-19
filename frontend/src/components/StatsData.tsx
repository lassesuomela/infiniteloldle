import axios from "axios";
import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import Config from "../configs/config";

import { getCountryName } from "../utils/resolveCountryCode";
import {
  tooltipContainerStyle,
  tooltipTextStyle,
} from "./styles/tooltipStyles";

type ChartPayload = {
  payload: Record<string, string | number>;
  dataKey?: string;
  value?: string | number;
};
type TooltipProps = {
  active?: boolean;
  payload?: ChartPayload[];
  label?: string;
};
type UserDataPoint = { date: string; users: number; players: number };
type DailyStat = { date: string; dau: number; requests: number };
type ChartRow = Record<string, string | number>;
type OtherStats = {
  register_count: number;
  player_count: number;
  item_count: number;
  champion_count: number;
  global_skin_count: number;
  player_stats: Record<string, string | number>[];
  todays_player_count: number;
  yesterdays_player_count: number;
  user_data: UserDataPoint[];
  dau: number;
  mau: number;
  old_item_count: number;
  score_count_graph: Record<string, string | number>[];
};

export default function StatsData() {
  const [otherStat, setOtherStat] = useState<OtherStats | null>(null);
  const [newPlayers, setNewPlayers] = useState<ChartRow[]>([]);
  const [playerCountries, setPlayerCountries] = useState<ChartRow[]>([]);
  const [userData, setUserData] = useState<ChartRow[]>([]);
  const [data, setData] = useState<ChartRow[]>([]);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    axios
      .get(Config.url + "/stats")
      .then((response) => {
        setNewPlayers(response.data.todays_players);
        setPlayerCountries(response.data.top_countries);

        const otherStats: OtherStats = {
          register_count: response.data.register_count,
          player_count: response.data.player_count,
          item_count: response.data.item_count,
          champion_count: response.data.champion_count,
          global_skin_count: response.data.global_skin_count,
          player_stats: response.data.player_stats,
          todays_player_count: response.data.todays_player_count,
          yesterdays_player_count: response.data.yesterdays_player_count,
          user_data: response.data.user_data,
          dau: response.data.dau,
          mau: response.data.mau,
          old_item_count: response.data.old_item_count,
          score_count_graph: response.data.score_count_graph,
        };

        setOtherStat(otherStats);

        const dailyStats = response.data.stats
          .reverse()
          .map((stat: DailyStat) => {
            return {
              date: new Date(stat.date).toLocaleDateString(undefined, {
                month: "numeric",
                day: "numeric",
              }),
              DAU: stat.dau,
              Requests: stat.requests,
            };
          });

        setData(dailyStats);

        const userSeries = otherStats.user_data.map((stat: UserDataPoint) => {
          return {
            date: new Date(stat.date).toLocaleDateString(undefined, {
              month: "numeric",
              day: "numeric",
            }),
            Users: stat.users,
            Players: stat.players,
          };
        });

        setUserData(userSeries);
      })
      .catch((error) => {
        console.log(error);
        if (error.response.data.error) {
          setMsg(error.response.data.error);
        }
      });
  }, []);

  if (msg.length > 0) {
    return (
      <>
        <h3 className="text-center">{msg}</h3>
      </>
    );
  }

  const PlayerCountryTooltip = ({ active, payload }: TooltipProps) => {
    if (active && payload && payload.length) {
      const { Country, Players } = payload[0]?.payload ?? {};
      return (
        <div style={tooltipContainerStyle}>
          <p style={tooltipTextStyle}>{getCountryName(String(Country))}</p>
          <p style={tooltipTextStyle}>Players: {Players}</p>
        </div>
      );
    }
    return null;
  };

  const ScoreDistrTooltip = ({ active, payload }: TooltipProps) => {
    if (active && payload && payload.length) {
      const { score_range, Players } = payload[0]?.payload ?? {};
      return (
        <div style={tooltipContainerStyle}>
          <p style={tooltipTextStyle}>Scores: {score_range}</p>
          <p style={tooltipTextStyle}>Players: {Players}</p>
        </div>
      );
    }
    return null;
  };

  const PlayerTooltip = ({ active, payload }: TooltipProps) => {
    if (active && payload && payload.length) {
      const { nickname, score } = payload[0]?.payload ?? {};

      return (
        <div style={tooltipContainerStyle}>
          <p style={tooltipTextStyle}>{nickname}</p>
          <p style={tooltipTextStyle}>Score: {score}</p>
        </div>
      );
    }
    return null;
  };

  const DauTooltip = ({ active, payload, label }: TooltipProps) => {
    if (active && payload && payload.length) {
      const dauData = payload.find((entry) => entry.dataKey === "DAU");
      const requestsData = payload.find(
        (entry) => entry.dataKey === "Requests",
      );

      return (
        <div style={tooltipContainerStyle}>
          <p style={tooltipTextStyle}>Date: {label}</p>
          {dauData && <p style={tooltipTextStyle}>DAU: {dauData.value}</p>}
          {requestsData && (
            <p style={tooltipTextStyle}>Requests: {requestsData.value}</p>
          )}
        </div>
      );
    }
    return null;
  };

  const UsersTooltip = ({ active, payload, label }: TooltipProps) => {
    if (active && payload && payload.length) {
      const usersData = payload.find((entry) => entry.dataKey === "Users");
      const playersData = payload.find((entry) => entry.dataKey === "Players");

      return (
        <div style={tooltipContainerStyle}>
          <p style={tooltipTextStyle}>Date: {label}</p>
          {usersData && (
            <p style={tooltipTextStyle}>Users: {usersData.value}</p>
          )}
          {playersData && (
            <p style={tooltipTextStyle}>Players: {playersData.value}</p>
          )}
        </div>
      );
    }
    return null;
  };

  if (!otherStat) {
    return null;
  }

  return (
    <div className="statsWrapper">
      <div className="d-flex justify-content-between">
        <div>
          <h5>Registered users</h5>
          <p>{otherStat.register_count}</p>
        </div>
        <div>
          <h5>Actual players</h5>
          <p>{otherStat.player_count}</p>
        </div>
        <div>
          <h5>Registered today</h5>
          <p>{otherStat.todays_player_count}</p>
        </div>
        <div>
          <h5>Registered yesterday</h5>
          <p>{otherStat.yesterdays_player_count}</p>
        </div>
        <div>
          <h5>MAU</h5>
          <p>{otherStat.mau}</p>
        </div>
        <div>
          <h5>DAU/MAU</h5>
          <p>{((otherStat.dau / otherStat.mau) * 100).toFixed(2)} %</p>
        </div>
      </div>
      <div className="d-flex justify-content-between pt-4 pb-4">
        <div>
          <h5>Champion count</h5>
          <p>{otherStat.champion_count}</p>
        </div>
        <div>
          <h5>Item count</h5>
          <p>{otherStat.item_count}</p>
        </div>
        <div>
          <h5>Old item count</h5>
          <p>{otherStat.old_item_count}</p>
        </div>
        <div>
          <h5>Skin count</h5>
          <p>{otherStat.global_skin_count}</p>
        </div>
      </div>
      <div className="d-flex gap-3 flex-column">
        <h4>Score distribution graph</h4>
        <ResponsiveContainer width={"100%"} height={500}>
          <BarChart data={otherStat.score_count_graph}>
            <CartesianGrid strokeDasharray="2 2" stroke="#A9B3B9" />
            <Legend wrapperStyle={{ color: "#A9B3B9" }} />
            <XAxis dataKey="score_range" type="category" stroke="#A9B3B9" />
            <YAxis dataKey="Players" type="number" stroke="#A9B3B9" />
            <Tooltip
              content={<ScoreDistrTooltip />}
              cursor={{ fill: "var(--secondary-color)", opacity: 0.5 }}
            />
            <Bar dataKey="Players" fill="#4C9AFF" />
          </BarChart>
        </ResponsiveContainer>

        <h4>Top 50 players</h4>
        <ResponsiveContainer width={"100%"} height={500}>
          <LineChart data={otherStat.player_stats}>
            <CartesianGrid strokeDasharray="2 2" stroke="#A9B3B9" />
            <XAxis dataKey="nickname" stroke="#A9B3B9" />
            <YAxis stroke="#A9B3B9" />
            <Tooltip content={<PlayerTooltip />} />
            <Line
              strokeWidth={2}
              type="monotone"
              dataKey="score"
              stroke="#4C9AFF"
            />
          </LineChart>
        </ResponsiveContainer>

        <h4>Top 50 newest players from today</h4>
        <ResponsiveContainer width={"100%"} height={500}>
          <LineChart data={newPlayers}>
            <CartesianGrid strokeDasharray="2 2" stroke="#A9B3B9" />
            <XAxis dataKey="nickname" stroke="#A9B3B9" />
            <YAxis stroke="#A9B3B9" />
            <Tooltip content={<PlayerTooltip />} />
            <Line
              strokeWidth={2}
              type="monotone"
              dataKey="score"
              stroke="#4C9AFF"
            />
          </LineChart>
        </ResponsiveContainer>

        <h4>Gaining of users and players from past 30 days</h4>

        <ResponsiveContainer width={"100%"} height={500}>
          <LineChart data={userData}>
            <CartesianGrid strokeDasharray="2 2" stroke="#A9B3B9" />
            <XAxis dataKey="date" stroke="#A9B3B9" />
            <YAxis stroke="#A9B3B9" />
            <Tooltip content={<UsersTooltip />} />
            <Line
              strokeWidth={2}
              type="monotone"
              dataKey="Players"
              stroke="#4C9AFF"
            />
            <Line
              strokeWidth={2}
              type="monotone"
              dataKey="Users"
              stroke="#2A9D8F"
            />
          </LineChart>
        </ResponsiveContainer>

        <h4>Top 20 countries</h4>
        <ResponsiveContainer width={"100%"} height={500}>
          <BarChart data={playerCountries} layout="vertical">
            <CartesianGrid strokeDasharray="2 2" stroke="#A9B3B9" />
            <XAxis type="number" stroke="#A9B3B9" />
            <YAxis dataKey="Country" type="category" stroke="#A9B3B9" />
            <Tooltip
              content={<PlayerCountryTooltip />}
              cursor={{ fill: "var(--secondary-color)", opacity: 0.5 }}
            />
            <Bar dataKey="Players" fill="#2A9D8F" />
          </BarChart>
        </ResponsiveContainer>

        <h4>Requests per day and daily active users</h4>
        <ResponsiveContainer width={"100%"} height={500}>
          <ComposedChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#A9B3B9" />
            <XAxis dataKey="date" stroke="#A9B3B9" />
            <Tooltip content={<DauTooltip />} />
            <Legend wrapperStyle={{ color: "#A9B3B9" }} />

            <YAxis
              yAxisId="left"
              type="number"
              dataKey="Requests"
              name="Requests"
              stroke="#4C9AFF"
            />
            <YAxis
              yAxisId="right"
              type="number"
              dataKey="DAU"
              name="DAU"
              orientation="right"
              stroke="#2A9D8F"
            />

            <Bar
              yAxisId="right"
              dataKey="DAU"
              fill="#2A9D8F"
              fillOpacity={0.75}
            />

            <Line
              yAxisId="left"
              type="monotone"
              dataKey="Requests"
              stroke="#4C9AFF"
              strokeWidth={2}
              dot={{ fill: "#4C9AFF" }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
