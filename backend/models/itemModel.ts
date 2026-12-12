import type { QueryCallback } from "../configs/db";
import db from "../configs/db";

export const getAllIds = (cb: QueryCallback) => {
  db.query("SELECT itemId FROM items", cb);
};
export const getAllNames = (cb: QueryCallback) => {
  db.query("SELECT name FROM items", cb);
};
export const getItemByToken = (token: string, cb: QueryCallback) => {
  db.query(
    "SELECT itemId, name FROM items JOIN users ON items.itemId = users.currentItemId WHERE users.token = ?",
    [token],
    cb,
  );
};
export const getIdByName = (name: string, cb: QueryCallback) => {
  db.query("SELECT itemId FROM items WHERE name = ?", [name], cb);
};
export const getNameById = (id: number, cb: QueryCallback) => {
  db.query("SELECT name FROM items WHERE itemId = ?", [id], cb);
};
