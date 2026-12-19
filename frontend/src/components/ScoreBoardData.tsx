import axios from "axios";
import { useEffect, useState } from "react";
import ReactCountryFlag from "react-country-flag";
import { Tooltip } from "react-tooltip";

import Config from "../configs/config";
import type {
  CheckUserResponse,
  MessageResponse,
  Player,
  ScoreboardResponse,
} from "../types/api";
import { getCountryName } from "../utils/resolveCountryCode";
import { saveScore } from "../utils/saveStats";

export default function ScoreBoardData() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [playerData, setPlayerData] = useState<Player | null>(null);
  const [playerCount, setPlayerCount] = useState(0);
  const [registeredCount, setRegisteredCount] = useState(0);

  useEffect(() => {
    axios
      .get<ScoreboardResponse>(Config.url + "/scoreboard")
      .then((response) => {
        setPlayers(response.data.scores);

        if (response.data.status === "success") {
          setPlayerCount(response.data.player_count);
          setRegisteredCount(response.data.registered_count);
        }
      })
      .catch((error) => {
        console.log(error);
      });

    if (!localStorage.getItem("token")) {
      return;
    }

    axios
      .get<CheckUserResponse>(Config.url + "/user", {
        headers: { authorization: "Bearer " + localStorage.getItem("token") },
      })
      .then((response) => {
        if (response.data.status === "success") {
          const data = response.data.player;

          saveScore(response.data.player.score);
          setPlayerData(data);

          if (!data.country) {
            // do put request to server to update country code

            axios
              .put<MessageResponse>(
                Config.url + "/user/country",
                {},
                {
                  headers: {
                    authorization: "Bearer " + localStorage.getItem("token"),
                  },
                },
              )
              .catch((err) => {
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
      <h3 className="text-center pb-3 pt-4">Leaderboard</h3>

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
            <h5>
              Players: <span>{playerCount}</span>
            </h5>
            <h5>
              Registered: <span>{registeredCount}</span>
            </h5>
          </div>
        </div>
      </div>
    </>
  );
}
