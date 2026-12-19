// Declaration merging needs interfaces, a type alias would break it.
/* oxlint-disable typescript/consistent-type-definitions */
declare module "*.css";

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
