export type E2EEnv = {
  apiUrl: string;
  webPort: number;
  webUrl: string;
  mysqlContainer: string;
  mysqlPassword: string;
};

export function resolveE2EEnv(env: Record<string, string | undefined>): E2EEnv {
  void env;
  throw new Error("not implemented");
}
