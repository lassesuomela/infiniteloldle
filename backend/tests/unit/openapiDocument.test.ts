import app from "../../app";
import { authUser } from "../../middleware/authUser";
import token from "../../middleware/token";
import { endpoints } from "../../openapi/endpoints";
import { openApiDocument } from "../../openapi/document";
import { guessBodySchema } from "../../schemas/guess";
import {
  changeNicknameBodySchema,
  createUserBodySchema,
} from "../../schemas/nickname";

type Layer = {
  handle: unknown;
  route?: {
    path: string;
    methods: Record<string, boolean>;
    stack: { handle: unknown }[];
  };
};

const stackOf = (handle: unknown): Layer[] =>
  (handle as { stack?: Layer[] }).stack ?? [];

// Read from the app itself, so a new or re-mounted route can't stay undocumented.
function registeredRoutes(): {
  operation: string;
  needsToken: boolean;
  usesAuthUser: boolean;
}[] {
  const layers = (app as unknown as { router: { stack: Layer[] } }).router
    .stack;
  const tokenAt = layers.findIndex((layer) => layer.handle === token);

  return layers.flatMap((layer, index) =>
    stackOf(layer.handle).flatMap(({ route }) =>
      route
        ? Object.keys(route.methods).map((method) => ({
            operation: `${method} ${route.path}`,
            needsToken: index > tokenAt,
            usesAuthUser: route.stack.some(({ handle }) => handle === authUser),
          }))
        : [],
    ),
  );
}

type Operation = {
  tags?: string[];
  summary?: string;
  description?: string;
  security?: Record<string, string[]>[];
};

const documented = Object.entries(openApiDocument.paths).flatMap(
  ([path, item]) =>
    Object.entries(item as Record<string, Operation>).map(
      ([method, operation]) => ({
        operation: `${method} ${path}`,
        definition: operation,
      }),
    ),
);

const sorted = (values: string[]) => [...values].sort();

describe("OpenAPI document", () => {
  it("documents exactly the registered routes", () => {
    expect(registeredRoutes()).toHaveLength(29);
    expect(sorted(documented.map((d) => d.operation))).toEqual(
      sorted(registeredRoutes().map((r) => r.operation)),
    );
  });

  it("gives every operation a tag, summary and description", () => {
    for (const { definition } of documented) {
      expect(definition.tags?.length).toBe(1);
      expect(definition.summary).toBeTruthy();
      expect(definition.description).toBeTruthy();
    }
  });

  it("requires bearer auth on exactly the routes behind the token middleware", () => {
    expect(openApiDocument.components.securitySchemes).toEqual({
      bearerAuth: expect.objectContaining({ type: "http", scheme: "bearer" }),
    });

    const guarded = documented.filter((d) => d.definition.security);
    expect(sorted(guarded.map((d) => d.operation))).toEqual(
      sorted(
        registeredRoutes()
          .filter((r) => r.needsToken)
          .map((r) => r.operation),
      ),
    );
    for (const { definition } of guarded) {
      expect(definition.security).toEqual([{ bearerAuth: [] }]);
    }
  });

  it("takes request bodies from the zod schemas the routes validate with", () => {
    const bodies = Object.fromEntries(
      endpoints.flatMap((e) =>
        e.body ? [[`${e.method} ${e.path}`, e.body.schema]] : [],
      ),
    );

    expect(bodies).toEqual({
      "post /user": createUserBodySchema,
      "put /user/nickname": changeNicknameBodySchema,
      "post /guess": guessBodySchema,
      "post /splash": guessBodySchema,
      "post /item": guessBodySchema,
      "post /oldItem": guessBodySchema,
      "post /ability": guessBodySchema,
    });
    for (const endpoint of endpoints) {
      if (endpoint.body) {
        expect(
          endpoint.body.schema.safeParse(endpoint.body.example).error,
        ).toBe(undefined);
      }
    }
  });

  it("converts the guess limits into the request schema", () => {
    expect(openApiDocument.paths["/guess"]).toMatchObject({
      post: {
        requestBody: {
          content: {
            "application/json": {
              schema: {
                required: ["guess"],
                properties: {
                  guess: { type: "string", minLength: 1, maxLength: 100 },
                },
              },
            },
          },
        },
      },
    });
  });

  it("has a success example and the relevant errors on every operation", () => {
    for (const endpoint of endpoints) {
      const name = `${endpoint.method} ${endpoint.path}`;
      const statuses = Object.keys(endpoint.responses);
      const examples = Object.values(endpoint.responses).flatMap((r) =>
        Object.values(r.examples),
      );

      expect({ name, statuses }).toEqual({
        name,
        statuses: expect.arrayContaining(["200", "429"]),
      });
      expect(examples).toContainEqual(
        expect.objectContaining({ status: "success" }),
      );
      if (endpoint.body) expect(statuses).toContain("400");
      if (endpoint.auth) {
        expect(examples).toContainEqual({
          status: "error",
          message: "No authorization header found",
        });
      }
    }
  });

  it("answers 401 for an unknown token on exactly the routes that use authUser", () => {
    const with401 = endpoints
      .filter((e) => e.responses["401"])
      .map((e) => `${e.method} ${e.path}`);
    const usingAuthUser = registeredRoutes()
      .filter((r) => r.usesAuthUser)
      .map((r) => r.operation);

    expect(usingAuthUser).toHaveLength(16);
    expect(sorted(with401)).toEqual(sorted(usingAuthUser));
  });

  it("only has examples that match their response schema", () => {
    for (const endpoint of endpoints) {
      for (const [status, response] of Object.entries(endpoint.responses)) {
        expect(Object.keys(response.examples).length).toBeGreaterThan(0);
        for (const [example, value] of Object.entries(response.examples)) {
          const where = `${endpoint.method} ${endpoint.path} ${status} ${example}`;
          const error = response.schema.safeParse(value).error?.message;

          expect({ where, error }).toEqual({ where, error: undefined });
        }
      }
    }
  });
});
