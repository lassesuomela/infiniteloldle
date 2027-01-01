// The first sign-up date (UTC) in the test of the extra help. Unset or unreadable, nobody gets any.
export function readHelpTestStart(values: NodeJS.ProcessEnv): string | null {
  const start = values["NEW_PLAYER_HELP_SINCE"]?.trim() ?? "";
  return /^\d{4}-\d{2}-\d{2}$/.test(start) && !Number.isNaN(Date.parse(start))
    ? start
    : null;
}
