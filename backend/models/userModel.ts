import type { QueryCallback } from "../configs/db";
import db from "../configs/db";

export const update = (
  data: {
    currentChampion: number;
    prestige: number;
    score: number;
    token: string;
  },
  cb: QueryCallback,
) => {
  return db.query(
    "UPDATE users SET currentChampion = ?, prestige = ?, score = ? WHERE token = ?",
    [data.currentChampion, data.prestige, data.score, data.token],
    cb,
  );
};
export const fetchByTokenForUserDataAPI = (
  token: string,
  cb: QueryCallback,
) => {
  return db.query(
    "SELECT nickname, timestamp, prestige, score, country FROM users WHERE token = ?; SELECT user_rank FROM (SELECT token, DENSE_RANK() OVER (ORDER BY score DESC) AS user_rank FROM users WHERE score > 0) AS ranked_users WHERE token = ?;",
    [token, token],
    cb,
  );
};
export const changeNickname = (
  data: { nickname: string; token: string },
  cb: QueryCallback,
) => {
  return db.query(
    "UPDATE users SET nickname = ? WHERE token = ?",
    [data.nickname, data.token],
    cb,
  );
};
export const deleteUser = (token: string, cb: QueryCallback) => {
  return db.query("DELETE FROM users WHERE token = ?", [token], cb);
};
export const setCountry = (
  data: { country: string; token: string },
  cb: QueryCallback,
) => {
  return db.query(
    "UPDATE users SET country = ? WHERE token = ?",
    [data.country, data.token],
    cb,
  );
};
export const updateItem = (
  data: {
    currentItemId: number;
    solvedItemIds: string;
    prestige: number;
    score: number;
    token: string;
  },
  cb: QueryCallback,
) => {
  return db.query(
    "UPDATE users SET currentItemId = ?, solvedItemIds = ?, prestige = ?, score = ? WHERE token = ?",
    [
      data.currentItemId,
      data.solvedItemIds,
      data.prestige,
      data.score,
      data.token,
    ],
    cb,
  );
};
export const updateOldItem = (
  data: {
    currentOldItemId: number;
    solvedOldItemIds: string;
    prestige: number;
    score: number;
    token: string;
  },
  cb: QueryCallback,
) => {
  return db.query(
    "UPDATE users SET currentOldItemId = ?, solvedOldItemIds = ?, prestige = ?, score = ? WHERE token = ?",
    [
      data.currentOldItemId,
      data.solvedOldItemIds,
      data.prestige,
      data.score,
      data.token,
    ],
    cb,
  );
};
