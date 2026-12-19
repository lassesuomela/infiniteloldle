import { z } from "zod";
import { endpoints, type Endpoint } from "./endpoints";
import * as responses from "./responses";

const toSchema = (schema: z.ZodType, io: "input" | "output") =>
  z.toJSONSchema(schema, { target: "openapi-3.0", io });

const countryHeader = {
  name: "cf-ipcountry",
  in: "header",
  required: false,
  description: "Two-letter country code, set by Cloudflare in production",
  schema: { type: "string" },
  example: "FI",
};

function content(
  schema: z.ZodType,
  examples: Record<string, unknown>,
): Record<string, object> {
  const type =
    schema === responses.rateLimited ? "text/html" : "application/json";
  return {
    [type]: {
      schema: toSchema(schema, "output"),
      examples: Object.fromEntries(
        Object.entries(examples).map(([name, value]) => [name, { value }]),
      ),
    },
  };
}

function operation(endpoint: Endpoint) {
  const { tag, summary, description, auth, body } = endpoint;
  return {
    tags: [tag],
    summary,
    description,
    ...(auth && { security: [{ bearerAuth: [] }] }),
    ...(endpoint.countryHeader && { parameters: [countryHeader] }),
    ...(body && {
      requestBody: {
        required: body.required,
        content: {
          "application/json": {
            schema: toSchema(body.schema, "input"),
            example: body.example,
          },
        },
      },
    }),
    responses: Object.fromEntries(
      Object.entries(endpoint.responses).map(([status, response]) => [
        status,
        {
          description: response.description,
          content: content(response.schema, response.examples),
        },
      ]),
    ),
  };
}

const paths: Record<string, Record<string, object>> = {};
for (const endpoint of endpoints) {
  (paths[endpoint.path] ??= {})[endpoint.method] = operation(endpoint);
}

export const openApiDocument = {
  openapi: "3.0.3",
  info: {
    title: "Infiniteloldle API",
    version: "1.0.0",
    description:
      "Backend of the endless League of Legends guessing game. Served only in development. Create a player with `POST /user`, then paste the token into **Authorize**.",
  },
  servers: [{ url: "/api" }],
  tags: [
    { name: "Player", description: "Accounts and giving up rounds" },
    { name: "Champion game", description: "Guess a champion by its traits" },
    { name: "Splash game", description: "Guess a champion by splash art" },
    { name: "Ability game", description: "Guess a champion by an ability" },
    { name: "Item game", description: "Guess a current item" },
    { name: "Old item game", description: "Guess a removed item" },
    { name: "Game data", description: "Lists and configuration" },
    { name: "Statistics", description: "Scoreboard and site statistics" },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        description: "The token returned by `POST /user`",
      },
    },
  },
  paths,
};
