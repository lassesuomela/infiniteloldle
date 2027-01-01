import { useEffect, useState } from "react";
import ReactCountryFlag from "react-country-flag";
import { Tooltip } from "react-tooltip";

import api from "../../utils/api";
import type {
  CheckUserResponse,
  MessageResponse,
  Player,
  ScoreboardResponse,
} from "../../types/api";
import { getCountryName } from "../../utils/resolveCountryCode";
import { saveScore } from "../../utils/saveStats";

// As many rows as the API answers with.
const PLACEHOLDER_ROWS = Array.from({ length: 10 }, (_, i) => i + 1);

export default function ScoreBoardData() {
  const [isLoading, setIsLoading] = useState(true);
  const [players, setPlayers] = useState<Player[]>([]);
  const [playerData, setPlayerData] = useState<Player | null>(null);
  const [playerCount, setPlayerCount] = useState(0);
  const [registeredCount, setRegisteredCount] = useState(0);

  useEffect(() => {
    api
      .get<ScoreboardResponse>("/scoreboard")
      .then((response) => {
        setPlayers(response.data.scores);

        if (response.data.status === "success") {
          setPlayerCount(response.data.player_count);
          setRegisteredCount(response.data.registered_count);
        }
      })
      .catch((error) => {
        console.log(error);
      })
      .finally(() => {
        setIsLoading(false);
      });

    if (!localStorage.getItem("token")) {
      return;
    }

    api
      .get<CheckUserResponse>("/user")
      .then((response) => {
        if (response.data.status === "success") {
          const data = response.data.player;

          saveScore(response.data.player.score);
          setPlayerData(data);

          if (!data.country) {
            // do put request to server to update country code

            api.put<MessageResponse>("/user/country", {}).catch((err) => {
              console.log(err);
            });
          }
        }
      })
      .catch((error) => {
        console.log(error);
      });
  }, []);

  return (
    <>
      <h1 className="h3 text-center pb-3 pt-4">Leaderboard</h1>

      <p className="text-center pb-3">
        The top League of Legends quiz players ranked by score. Compete daily,
        climb the ranks and test your skills against players worldwide.
      </p>

      <div className="d-flex justify-content-center text-center">
        <div className="card scoreboard">
          <table className="table table-striped table-hover">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Nickname</th>
                <th>Prestige</th>
                <th>Score</th>
                <th>Country</th>
                <th>Registered</th>
              </tr>
            </thead>
            <tbody>
              {isLoading &&
                PLACEHOLDER_ROWS.map((rank) => (
                  <tr key={rank} aria-hidden="true">
                    <td colSpan={6}>&nbsp;</td>
                  </tr>
                ))}
              {players.map((player, i) => (
                // The list is replaced as a whole and nicknames are not unique.
                // oxlint-disable-next-line react/no-array-index-key
                <tr key={player.nickname + i}>
                  <td>{i + 1}</td>
                  <td>{player.nickname}</td>
                  <td>{player.prestige}</td>
                  <td>{player.score}</td>
                  <td>
                    {player.country !== "n/a" && player.country !== null ? (
                      <ReactCountryFlag
                        countryCode={player.country}
                        data-tooltip-id="country-tooltip"
                        data-tooltip-content={getCountryName(player.country)}
                        style={{ fontSize: "1.5em" }}
                        svg
                      />
                    ) : (
                      "n/a"
                    )}
                  </td>
                  <td>{player.timestamp}</td>
                </tr>
              ))}
            </tbody>

            <tbody>
              <tr>
                <td>{playerData ? playerData.user_rank : "???"}</td>
                <td>{playerData ? playerData.nickname : "-"}</td>
                <td>{playerData ? playerData.prestige : "-"}</td>
                <td>{playerData ? playerData.score : "-"}</td>
                <td>
                  {playerData &&
                  playerData.country !== "n/a" &&
                  playerData.country !== null ? (
                    <ReactCountryFlag
                      countryCode={playerData.country}
                      data-tooltip-id="country-tooltip"
                      data-tooltip-content={getCountryName(playerData.country)}
                      style={{ fontSize: "1.5em" }}
                      svg
                    />
                  ) : (
                    "-"
                  )}
                </td>
                <td>{playerData ? playerData.timestamp : "-"}</td>
              </tr>
            </tbody>
          </table>
          <Tooltip id="country-tooltip" />

          <div className="playerCount">
            <h2 className="h5">
              Players: <span>{playerCount}</span>
            </h2>
            <h2 className="h5">
              Registered: <span>{registeredCount}</span>
            </h2>
          </div>
        </div>
      </div>
    </>
  );
}
