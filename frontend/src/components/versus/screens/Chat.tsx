import { type FormEvent, useEffect, useRef, useState } from "react";
import {
  MAX_PLAYERS,
  type VersusChatEntry,
  type VersusRoomView,
  type VersusSend,
} from "../../../types/versus";
import { markChatSeen, setChatHidden } from "../../../store/chatSlice";
import { useAppDispatch, useAppSelector } from "../../../store/hooks";
import { chatMessage, systemLine } from "../logic/messages";
import { Icon } from "../ui/ui";
import { useIsMobile } from "../ui/useIsMobile";

export type ChatProps = {
  view: VersusRoomView;
  send: VersusSend;
  variant: "lobby" | "game";
};

// One per seat, so a full room never shares a colour.
const NICK_COLOURS = MAX_PLAYERS;

// Seats, not user ids, are what keep the colours apart. Someone who has left
// falls back to their id.
const colourOf = (view: VersusRoomView, entry: VersusChatEntry): number => {
  if (entry.kind === "system") return 0;
  const seat = view.players.findIndex(({ id }) => id === entry.playerId);
  return (seat >= 0 ? seat : entry.playerId) % NICK_COLOURS;
};

function Entry({ entry, colour }: { entry: VersusChatEntry; colour: number }) {
  if (entry.kind === "system") {
    return <li className="vs-chat__system">{systemLine(entry)}</li>;
  }
  return (
    <li>
      <b className={`vs-nick vs-nick--${colour}`}>{entry.nickname}</b>{" "}
      <span>{entry.text}</span>
    </li>
  );
}

export default function Chat({ view, send, variant }: ChatProps) {
  const isMobile = useIsMobile();
  const dispatch = useAppDispatch();
  const isKeptHidden = useAppSelector((state) => state.chatReducer.isHidden);
  const seen = useAppSelector((state) => state.chatReducer.seen);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [choice, setChoice] = useState<boolean>();
  const list = useRef<HTMLUListElement>(null);

  // Stays mounted while away, so a draft survives a round.
  const isAway =
    variant === "game" &&
    view.phase !== "round_end" &&
    view.phase !== "game_end";
  // A closed sheet on phones, so it doesn't cover the result.
  const opensByDefault = !isKeptHidden && (variant === "lobby" || !isMobile);
  if (isAway && choice !== undefined) {
    setChoice(undefined);
  }
  const isOpen = !isAway && (choice ?? opensByDefault);

  const latestId = view.chat[view.chat.length - 1]?.id ?? 0;
  const seenId = seen.room === view.code ? seen.id : 0;
  const unread = view.chat.filter((entry) => entry.id > seenId).length;

  useEffect(() => {
    if (isOpen && seenId !== latestId) {
      dispatch(markChatSeen({ room: view.code, id: latestId }));
    }
  }, [isOpen, seenId, latestId, view.code, dispatch]);

  const toggle = () => {
    setChoice(!isOpen);
    dispatch(setChatHidden(isOpen));
    localStorage.setItem("isChatHidden", String(isOpen));
  };

  useEffect(() => {
    const element = list.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [isOpen, latestId]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const message = text.trim();
    // A second Enter before the answer would send the same message twice.
    if (!message || isSending) return;
    setIsSending(true);
    void send("chat:send", { text: message }).then((reply) => {
      setIsSending(false);
      if (reply.ok) {
        // Typing on during the wait stays.
        setText((current) => (current.trim() === message ? "" : current));
        setError("");
      } else {
        setError(chatMessage(reply.error));
      }
    });
  };

  if (isAway) return null;

  return (
    <section
      className={`vs-chat vs-chat--${variant}${isOpen ? " is-open" : ""}`}
    >
      <button
        type="button"
        className="vs-chat__toggle"
        aria-expanded={isOpen}
        onClick={toggle}
      >
        <Icon name="chat_bubble" />
        <span>Chat</span>
        {!isOpen && unread > 0 && <span className="vs-badge">{unread}</span>}
        {variant === "lobby" ? (
          <small className="vs-muted">{isOpen ? "Hide" : "Show"}</small>
        ) : (
          <Icon name={isOpen ? "expand_more" : "expand_less"} />
        )}
      </button>

      {isOpen && (
        <>
          <ul
            className="vs-chat__log"
            ref={list}
            role="log"
            aria-label="Room chat"
          >
            {view.chat.length === 0 && (
              <li className="vs-chat__system">No messages yet.</li>
            )}
            {view.chat.map((entry) => (
              <Entry
                key={entry.id}
                entry={entry}
                colour={colourOf(view, entry)}
              />
            ))}
          </ul>
          <form className="vs-chat__form" onSubmit={submit}>
            <input
              className="vs-input"
              aria-label="Message"
              placeholder="Message"
              maxLength={200}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <button type="submit" className="vs-btn" disabled={isSending}>
              Send
            </button>
          </form>
          {error && (
            <p className="vs-error" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}
