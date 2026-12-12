export function defined<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new Error("Expected test fixture to exist, got " + String(value));
  }
  return value;
}
