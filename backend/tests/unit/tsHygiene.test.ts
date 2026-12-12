import { existsSync } from "fs";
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

const check = (files: string[]): HygieneResult => {
  const result: HygieneResult = {
    missing: [],
    strictErrors: [],
    explicitAny: [],
    commonJs: [],
  };
  for (const file of files) {
    const sf = program.getSourceFile(join(root, file));
    if (!sf) {
      result.missing.push(file);
      continue;
    }
    for (const d of ts.getPreEmitDiagnostics(program, sf)) {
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
      if (node.kind === ts.SyntaxKind.AnyKeyword) {
        result.explicitAny.push(position(sf, node));
      }
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "require"
      ) {
        result.commonJs.push(position(sf, node));
      }
      if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
        result.commonJs.push(position(sf, node));
      }
      if (ts.isPropertyAccessExpression(node)) {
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
  }
  return result;
};

const clean: HygieneResult = {
  missing: [],
  strictErrors: [],
  explicitAny: [],
  commonJs: [],
};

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

  it(
    "shared Prisma client and user, skin, ability repositories are strict-clean ES modules",
    () => {
      expect(
        check([
          "models/v2/prismaClient.ts",
          "models/v2/user.ts",
          "models/v2/skin.ts",
          "models/v2/ability.ts",
        ]),
      ).toEqual(clean);
    },
  );

  it(
    "champion, item, oldItem and gameTracking repositories are strict-clean ES modules",
    () => {
      expect(
        check([
          "models/v2/champion.ts",
          "models/v2/item.ts",
          "models/v2/oldItem.ts",
          "models/v2/gameTracking.ts",
        ]),
      ).toEqual(clean);
    },
  );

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

  it(
    "API body types and scoreboard, stats, item, oldItem controllers are strict-clean ES modules",
    () => {
      expect(
        check([
          "types/api.ts",
          "controllers/scoreboardController.ts",
          "controllers/statsController.ts",
          "controllers/itemController.ts",
          "controllers/oldItemController.ts",
        ]),
      ).toEqual(clean);
    },
  );

  it("userController is a strict-clean ES module", () => {
    expect(check(["controllers/userController.ts"])).toEqual(clean);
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
