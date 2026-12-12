import type { RowDataPacket } from "mysql2";
import type { QueryCallback } from "../configs/db";
import db from "../configs/db";

export const getByScoreCount = (cb: QueryCallback<RowDataPacket[][]>) => {
  return db.query(
    "SELECT nickname, timestamp, score, prestige, country FROM users ORDER BY score DESC limit 10; SELECT COUNT(id) AS registered_count FROM users; SELECT count(id) as player_count FROM users WHERE score > 0",
    cb,
  );
};
