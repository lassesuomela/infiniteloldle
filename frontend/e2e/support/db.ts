export type UserRow = {
  id: number;
  nickname: string;
  currentChampion: number;
  currentSplashSkinId: number | null;
  currentAbilityId: number | null;
  currentItemId: number | null;
  currentOldItemId: number | null;
};

export function querySql(
  sql: string,
  options?: { container?: string; password?: string },
): string[][] {
  void sql;
  void options;
  throw new Error("not implemented");
}

export function findUserByToken(token: string): UserRow | null {
  void token;
  throw new Error("not implemented");
}
