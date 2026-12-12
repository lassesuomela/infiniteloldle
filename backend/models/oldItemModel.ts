import type { QueryCallback } from "../configs/db";
import db from "../configs/db";

export const getAllNames = (cb: QueryCallback) => {
  db.query("SELECT name FROM old_items", cb);
};
export const getItemByToken = (token: string, cb: QueryCallback) => {
  db.query(
    "SELECT old_items.id, old_items.name, old_items.old_item_key FROM old_items JOIN users ON old_items.id = users.currentOldItemId WHERE users.token = ?",
    [token],
    cb,
  );
};
export const getAllIds = (cb: QueryCallback) => {
  db.query("SELECT id FROM old_items", cb);
};
