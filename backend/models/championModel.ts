import type { QueryCallback } from "../configs/db";
import db from "../configs/db";

export const getAllIds = (cb: QueryCallback) => {
  db.query("SELECT id FROM champions", cb);
};
export const getAllNamesAndKeys = (cb: QueryCallback) => {
  db.query("SELECT name, championKey FROM champions", cb);
};
