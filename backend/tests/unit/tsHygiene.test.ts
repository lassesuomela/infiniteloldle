import { existsSync, readFileSync } from "fs";
import { join, relative } from "path";
import ts from "typescript";

interface HygieneResult {
  missing: string[];
  strictErrors: string[];
  explicitAny: string[];
  commonJs: string[];
}

const root = join(__dirname, "..", "..");
let program: ts.Program;

beforeAll(() => {
  const configPath = join(root, "tsconfig.json");
  const read = ts.readConfigFile(configPath, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, root);
  program = ts.createProgram(parsed.fileNames, {
    ...parsed.options,
    strict: true,
    noImplicitAny: true,
    noEmit: true,
  });
}, 60000);

const position = (sf: ts.SourceFile, node: ts.Node): string => {
  const { line, character } = sf.getLineAndCharacterOfPosition(
    node.getStart(sf),
  );
  return `${relative(root, sf.fileName)}(${line + 1},${character + 1})`;
};

const emptyResult = (): HygieneResult => ({
  missing: [],
  strictErrors: [],
  explicitAny: [],
  commonJs: [],
});

const inspect = (
  file: string,
  sf: ts.SourceFile,
  inScope: (pos: number) => boolean,
  result: HygieneResult,
): void => {
  for (const d of ts.getPreEmitDiagnostics(program, sf)) {
    if (d.file && d.start !== undefined && !inScope(d.start)) {
      continue;
    }
    const where =
      d.file && d.start !== undefined
        ? (() => {
            const lc = d.file.getLineAndCharacterOfPosition(d.start);
            return `${file}(${lc.line + 1},${lc.character + 1})`;
          })()
        : file;
    result.strictErrors.push(
      `${where}: TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, " ")}`,
    );
  }
  const visit = (node: ts.Node): void => {
    const counts = inScope(node.getStart(sf));
    if (counts && node.kind === ts.SyntaxKind.AnyKeyword) {
      result.explicitAny.push(position(sf, node));
    }
    if (
      counts &&
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "require"
    ) {
      result.commonJs.push(position(sf, node));
    }
    if (
      counts &&
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      result.commonJs.push(position(sf, node));
    }
    if (counts && ts.isPropertyAccessExpression(node)) {
      const text = node.getText(sf);
      if (text === "module.exports") {
        result.commonJs.push(position(sf, node));
      } else if (
        ts.isIdentifier(node.expression) &&
        node.expression.text === "exports" &&
        node.parent &&
        ts.isBinaryExpression(node.parent) &&
        node.parent.left === node &&
        node.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken
      ) {
        result.commonJs.push(position(sf, node));
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
};

const check = (files: string[]): HygieneResult => {
  const result = emptyResult();
  for (const file of files) {
    const sf = program.getSourceFile(join(root, file));
    if (!sf) {
      result.missing.push(file);
      continue;
    }
    inspect(file, sf, () => true, result);
  }
  return result;
};

const containsRequireCall = (node: ts.Node): boolean =>
  (ts.isCallExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === "require") ||
  ts.forEachChild(node, containsRequireCall) === true;

const checkScoped = (file: string, names: string[]): HygieneResult => {
  const result = emptyResult();
  const sf = program.getSourceFile(join(root, file));
  if (!sf) {
    result.missing.push(file);
    return result;
  }
  const ranges: { start: number; end: number }[] = [];
  const declared = new Set<string>();
  for (const statement of sf.statements) {
    let inScope =
      ts.isImportDeclaration(statement) ||
      ts.isImportEqualsDeclaration(statement);
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (
          ts.isIdentifier(declaration.name) &&
          names.includes(declaration.name.text)
        ) {
          declared.add(declaration.name.text);
          inScope = true;
        }
        if (
          declaration.initializer &&
          containsRequireCall(declaration.initializer)
        ) {
          inScope = true;
        }
      }
    }
    if (
      ts.isFunctionDeclaration(statement) &&
      statement.name &&
      names.includes(statement.name.text)
    ) {
      declared.add(statement.name.text);
      inScope = true;
    }
    if (inScope) {
      ranges.push({ start: statement.getStart(sf), end: statement.end });
    }
  }
  result.missing.push(...names.filter((name) => !declared.has(name)));
  inspect(
    file,
    sf,
    (pos) => ranges.some((range) => pos >= range.start && pos < range.end),
    result,
  );
  return result;
};

const clean = emptyResult();

describe("strict ES module hygiene", () => {
  it("helpers, clue config and Redis cache are strict-clean ES modules", () => {
    expect(
      check([
        "helpers/compare.ts",
        "helpers/redisKeys.ts",
        "configs/clues.ts",
        "cache/cache.ts",
      ]),
    ).toEqual(clean);
  });

  it("shared Prisma client and user, skin, ability repositories are strict-clean ES modules", () => {
    expect(
      check([
        "models/v2/prismaClient.ts",
        "models/v2/user.ts",
        "models/v2/skin.ts",
        "models/v2/ability.ts",
      ]),
    ).toEqual(clean);
  });

  it("champion, item, oldItem and gameTracking repositories are strict-clean ES modules", () => {
    expect(
      check([
        "models/v2/champion.ts",
        "models/v2/item.ts",
        "models/v2/oldItem.ts",
        "models/v2/gameTracking.ts",
      ]),
    ).toEqual(clean);
  });

  it("mysql2 pool and legacy models are strict-clean ES modules", () => {
    expect(
      check([
        "configs/db.ts",
        "models/championModel.ts",
        "models/itemModel.ts",
        "models/oldItemModel.ts",
        "models/scoreboardModel.ts",
        "models/statsModel.ts",
        "models/userModel.ts",
      ]),
    ).toEqual(clean);
  });

  it("unused models/userModelTest.ts is removed", () => {
    expect(existsSync(join(root, "models", "userModelTest.ts"))).toBe(false);
  });

  it("request typing and middleware are strict-clean ES modules", () => {
    expect(
      check([
        "types/express.d.ts",
        "middleware/cache.ts",
        "middleware/ipParser.ts",
        "middleware/requestTracker.ts",
        "middleware/token.ts",
        "middleware/waf.ts",
      ]),
    ).toEqual(clean);
  });

  it("API body types and scoreboard, stats, item, oldItem controllers are strict-clean ES modules", () => {
    expect(
      check([
        "types/api.ts",
        "controllers/scoreboardController.ts",
        "controllers/statsController.ts",
        "controllers/itemController.ts",
        "controllers/oldItemController.ts",
      ]),
    ).toEqual(clean);
  });

  it("userController is a strict-clean ES module", () => {
    expect(check(["controllers/userController.ts"])).toEqual(clean);
  });

  it("championController imports and champion, splash and ability game handlers are strict-clean", () => {
    expect(
      checkScoped("controllers/championController.ts", [
        "GetAllChampions",
        "Guess",
        "GuessSplash",
        "GetSplashArt",
        "GuessAbility",
        "GetAbilitySprite",
      ]),
    ).toEqual(clean);
  });

  it("championController is a strict-clean ES module", () => {
    expect(check(["controllers/championController.ts"])).toEqual(clean);
  });

  it("app, server, instrumentation and routes are strict-clean ES modules", () => {
    expect(
      check([
        "app.ts",
        "server.ts",
        "instrument.ts",
        "routes/createUserRoutes.ts",
        "routes/gameRoutes.ts",
        "routes/guessRoutes.ts",
        "routes/scoreboardRoutes.ts",
        "routes/statsRoutes.ts",
        "routes/userRoutes.ts",
      ]),
    ).toEqual(clean);
  });

  it("no Sentry DSN is hard-coded in backend sources", () => {
    const withDsn = program
      .getRootFileNames()
      .filter((fileName) => /sentry\.io/i.test(readFileSync(fileName, "utf8")))
      .map((fileName) => relative(root, fileName));
    expect(withDsn).toEqual([]);
  });

  it("backend/.env.example documents SENTRY_DSN", () => {
    const example = readFileSync(join(root, ".env.example"), "utf8");
    expect(example).toMatch(/^SENTRY_DSN=$/m);
  });

  it("creates exactly one PrismaClient, in models/v2/prismaClient.ts", () => {
    const constructing: string[] = [];
    for (const fileName of program.getRootFileNames()) {
      const sf = program.getSourceFile(fileName);
      if (!sf) {
        continue;
      }
      const visit = (node: ts.Node): void => {
        if (
          ts.isNewExpression(node) &&
          node.expression.getText(sf) === "PrismaClient"
        ) {
          constructing.push(relative(root, sf.fileName));
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }
    expect(constructing.sort()).toEqual(["models/v2/prismaClient.ts"]);
  });
});

describe("committed backend tsconfig", () => {
  const parseCommitted = (): ts.ParsedCommandLine => {
    const read = ts.readConfigFile(
      join(root, "tsconfig.json"),
      ts.sys.readFile,
    );
    return ts.parseJsonConfigFileContent(read.config, ts.sys, root);
  };

  it("tsconfig.json enables strict mode without JS escape hatches", () => {
    const { options } = parseCommitted();
    expect(options.strict).toBe(true);
    expect(options.noImplicitAny).not.toBe(false);
    expect(options.allowJs).not.toBe(true);
  });

  it("the whole backend compiles with the committed tsconfig", () => {
    const parsed = parseCommitted();
    const committed = ts.createProgram(parsed.fileNames, {
      ...parsed.options,
      noEmit: true,
    });
    const messages = ts
      .getPreEmitDiagnostics(committed)
      .map((d) => ts.flattenDiagnosticMessageText(d.messageText, " "));
    expect(messages).toEqual([]);
  }, 60000);

  it("no CommonJS or explicit any remains in backend sources", () => {
    const parsed = parseCommitted();
    const files = parsed.fileNames
      .map((fileName) => relative(root, fileName))
      .filter((file) => file !== "jest.config.ts" && file !== "jest.setup.ts");
    const result = emptyResult();
    for (const file of files) {
      const sf = program.getSourceFile(join(root, file));
      if (sf) {
        inspect(file, sf, () => true, result);
      }
    }
    expect({
      commonJs: result.commonJs,
      explicitAny: result.explicitAny,
    }).toEqual({ commonJs: [], explicitAny: [] });
  }, 60000);
});
