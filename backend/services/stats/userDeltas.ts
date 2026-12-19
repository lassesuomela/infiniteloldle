type Totals = { users: number; players: number; date: Date };

// Takes the totals newest first and returns the daily growth oldest first.
export const userDeltas = (newestFirst: readonly Totals[]): Totals[] => {
  const oldestFirst = newestFirst.toReversed();
  return oldestFirst.slice(1).map((day, index) => {
    const previous = oldestFirst[index] ?? day;
    return {
      users: day.users - previous.users,
      players: day.players - previous.players,
      date: day.date,
    };
  });
};
