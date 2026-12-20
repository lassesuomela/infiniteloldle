import type { VersusAck } from "../../../types/versus";

type Handler = (...args: unknown[]) => void;

export type Sent = {
  event: string;
  body: unknown;
  // socket.io passes the timeout error first.
  ack: (error: Error | null, reply?: VersusAck<{ roomCode?: string }>) => void;
};

// Stands in for a socket.io client socket in tests.
export class FakeSocket {
  private handlers = new Map<string, Handler[]>();
  private managerHandlers = new Map<string, Handler[]>();
  sent: Sent[] = [];
  active = true;
  connected = false;
  connects = 0;
  disconnects = 0;

  io = {
    on: (event: string, handler: Handler) => {
      this.managerHandlers.set(event, [
        ...(this.managerHandlers.get(event) ?? []),
        handler,
      ]);
    },
    off: (event: string) => {
      this.managerHandlers.delete(event);
    },
  };

  on(event: string, handler: Handler): this {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
    return this;
  }

  removeAllListeners(): this {
    this.handlers.clear();
    return this;
  }

  timeout() {
    return {
      emit: (event: string, body: unknown, ack: Sent["ack"]) => {
        this.sent.push({ event, body, ack });
      },
    };
  }

  connect(): this {
    this.connects += 1;
    return this;
  }

  disconnect(): this {
    this.disconnects += 1;
    this.connected = false;
    return this;
  }

  // What the server or the network does.
  fire(event: string, ...args: unknown[]): void {
    if (event === "connect") this.connected = true;
    if (event === "disconnect") this.connected = false;
    for (const handler of this.handlers.get(event) ?? []) handler(...args);
  }

  fireManager(event: string, ...args: unknown[]): void {
    for (const handler of this.managerHandlers.get(event) ?? []) {
      handler(...args);
    }
  }

  of(event: string): Sent[] {
    return this.sent.filter((message) => message.event === event);
  }

  reply(event: string, reply: VersusAck<{ roomCode?: string }>): void {
    const messages = this.of(event);
    const message = messages[messages.length - 1];
    if (!message) throw new Error(`Nothing sent as ${event}`);
    message.ack(null, reply);
  }
}
