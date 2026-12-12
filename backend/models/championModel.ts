import type { QueryCallback } from "../configs/db";
import db from "../configs/db";

export const getAllIds = (cb: QueryCallback) => {
  db.query("SELECT id FROM champions", cb);
};
export const getAllNames = (cb: QueryCallback) => {
  db.query("SELECT name FROM champions", cb);
};
export const getAllNamesAndKeys = (cb: QueryCallback) => {
  db.query("SELECT name, championKey FROM champions", cb);
};
export const getByToken = (token: string, cb: QueryCallback) => {
  db.query(
    "SELECT users.currentChampion, champions.id, champions.name, champions.title, champions.resource, champions.position, champions.gender, champions.rangeType, champions.released, champions.region, champions.genre, champions.damageType FROM users JOIN champions ON champions.id = users.currentChampion WHERE users.token = ?",
    [token],
    cb,
  );
};
export const getByName = (name: string, cb: QueryCallback) => {
  db.query("SELECT * FROM champions WHERE name = ?", [name], cb);
};
export const getNameById = (id: number, cb: QueryCallback) => {
  db.query("SELECT name FROM champions WHERE id = ?", [id], cb);
};
