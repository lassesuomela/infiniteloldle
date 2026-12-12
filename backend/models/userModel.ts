import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { QueryCallback } from "../configs/db";
import db from "../configs/db";

export const fetchByTokenForUserDataAPI = (
  token: string,
  cb: QueryCallback<RowDataPacket[][]>,
) => {
  return db.query(
    "SELECT nickname, timestamp, prestige, score, country FROM users WHERE token = ?; SELECT user_rank FROM (SELECT token, DENSE_RANK() OVER (ORDER BY score DESC) AS user_rank FROM users WHERE score > 0) AS ranked_users WHERE token = ?;",
    [token, token],
    cb,
  );
};
export const changeNickname = (
  data: { nickname: string; token: string },
  cb: QueryCallback<ResultSetHeader>,
) => {
  return db.query(
    "UPDATE users SET nickname = ? WHERE token = ?",
    [data.nickname, data.token],
    cb,
  );
};
export const deleteUser = (
  token: string,
  cb: QueryCallback<ResultSetHeader>,
) => {
  return db.query("DELETE FROM users WHERE token = ?", [token], cb);
};
export const setCountry = (
  data: { country: string | undefined; token: string },
  cb: QueryCallback<ResultSetHeader>,
) => {
  return db.query(
    "UPDATE users SET country = ? WHERE token = ?",
    [data.country, data.token],
    cb,
  );
};
