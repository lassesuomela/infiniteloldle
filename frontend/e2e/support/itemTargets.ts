import { findUserByToken, querySql } from "./db";

export type ItemTargetMode = "item" | "oldItem";

export function currentItemTargetName(
  token: string,
  mode: ItemTargetMode,
): string {
  const user = findUserByToken(token);
  if (user === null) {
    throw new Error("no user row for this token");
  }
  const id = mode === "item" ? user.currentItemId : user.currentOldItemId;
  if (id === null || !Number.isInteger(id)) {
    throw new Error(`user ${user.id} has no current ${mode} target`);
  }
  const sql =
    mode === "item"
      ? `SELECT name FROM items WHERE itemId = ${id}`
      : `SELECT name FROM old_items WHERE id = ${id}`;
  const name = querySql(sql)[0]?.[0];
  if (name === undefined || name === "NULL") {
    throw new Error(
      `the current ${mode} target ${id} of user ${user.id} has no name`,
    );
  }
  return name;
}
