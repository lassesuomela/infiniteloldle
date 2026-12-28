import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Page, WebSocketRoute } from "@playwright/test";
import { waitForApi } from "./fixtures";

// Only ever the throwaway stack's API.
const API_CONTAINER = "loldle-agent-api";

export type Line = { cut: () => Promise<void>; restore: () => void };

// Lets a test drop a player's connection. Call it before the page's first navigation.
export async function controlLine(page: Page): Promise<Line> {
  let isCut = false;
  let ends: WebSocketRoute[] = [];
  // Leaves Vite's own websocket alone.
  await page.routeWebSocket(/\/socket\.io\//, async (socket) => {
    if (isCut) {
      await socket.close();
      return;
    }
    ends.push(socket, socket.connectToServer());
  });
  return {
    cut: async () => {
      isCut = true;
      const open = ends;
      ends = [];
      // Closing one end from here doesn't close the other.
      await Promise.all(open.map((end) => end.close()));
    },
    restore: () => {
      isCut = false;
    },
  };
}

export async function restartApi(apiUrl: string): Promise<void> {
  // Not the sync version, which would hold up the browser's events.
  await promisify(execFile)("docker", ["restart", API_CONTAINER]);
  await waitForApi(apiUrl);
}
