import { readFileSync } from "fs";
import path from "path";

interface PackageJson {
  version?: string;
  dependencies: Record<string, string>;
}

describe("express 5 upgrade", () => {
  it("runs on Express 5", () => {
    const pkg: PackageJson = JSON.parse(
      readFileSync(require.resolve("express/package.json"), "utf8")
    );
    expect(pkg.version).toMatch(/^5\./);
  });

  it("declares express ^5 and drops jsonwebtoken and semver", () => {
    const pkg: PackageJson = JSON.parse(
      readFileSync(path.join(__dirname, "../../package.json"), "utf8")
    );
    expect(pkg.dependencies.express).toMatch(/^\^5\./);
    expect(pkg.dependencies).not.toHaveProperty("jsonwebtoken");
    expect(pkg.dependencies).not.toHaveProperty("semver");
  });
});
