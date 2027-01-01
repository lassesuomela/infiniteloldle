import type { VersusRoomUpdate, VersusRoomView } from "../../types/versus";

/**
 * What a client does with `room:state`: it keeps the pieces an update leaves
 * out. Written apart from the server so a test fails when the server leaves out
 * more than the client has.
 */
export function applyUpdate(
  previous: VersusRoomView | undefined,
  update: VersusRoomUpdate,
): VersusRoomView {
  const kept = previous?.code === update.code ? previous : undefined;
  return {
    ...update,
    me: { ...update.me, guesses: update.me.guesses ?? kept?.me.guesses ?? [] },
    history: update.history ?? kept?.history ?? [],
    chat: update.chat ?? kept?.chat ?? [],
    hiddenChatters: update.hiddenChatters ?? kept?.hiddenChatters ?? [],
  };
}

/** The update as the client gets it: JSON, sharing nothing with the room. */
export const overTheWire = (update: VersusRoomUpdate): VersusRoomUpdate =>
  JSON.parse(JSON.stringify(update)) as VersusRoomUpdate;
