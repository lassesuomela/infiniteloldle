import { type FormEvent, useEffect, useRef, useState } from "react";
import type {
  VersusChatEntry,
  VersusRoomView,
  VersusSend,
} from "../../types/versus";
import { chatMessage, joinNames, systemLine } from "./messages";
import { Icon } from "./ui";
import { useIsMobile } from "./useIsMobile";

export type ChatProps = {
  view: VersusRoomView;
  send: VersusSend;
  variant: "lobby" | "game";
};

const NICK_COLOURS = 6;

function Entry({
  entry,
  hasSolved,
}: {
  entry: VersusChatEntry;
  hasSolved: boolean;
}) {
  if (entry.kind === "system") {
    return <li className="vs-chat__system">{systemLine(entry)}</li>;
  }
  return (
    <li>
      <b className={`vs-nick vs-nick--${entry.playerId % NICK_COLOURS}`}>
        {entry.nickname}
      </b>
      {hasSolved && <Icon name="check" />} <span>{entry.text}</span>
    </li>
  );
}

export default function Chat({ view, send, variant }: ChatProps) {
  const isMobile = useIsMobile();
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [choice, setChoice] = useState<{ on: boolean; open: boolean }>();
  const [seenId, setSeenId] = useState(0);
  const list = useRef<HTMLUListElement>(null);

  const isRoundOn =
    view.phase === "in_round" || view.phase === "preparing_round";
  const hasSolved = view.me.answer !== null;
  // Folded during a round until solved; a closed sheet between rounds on phones.
  const opensByDefault =
    variant === "lobby" || (isRoundOn ? hasSolved : !isMobile);
  // A choice holds only while the default it overrode still applies.
  const isOpen = choice?.on === opensByDefault ? choice.open : opensByDefault;

  const latestId = view.chat[view.chat.length - 1]?.id ?? 0;
  if (isOpen && seenId !== latestId) {
    setSeenId(latestId);
  }
  const unread = view.chat.filter((entry) => entry.id > seenId).length;

  useEffect(() => {
    const element = list.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [isOpen, latestId]);

  const solvers = new Set(
    view.players
      .filter((player) => player.solvedInMs !== null)
      .map((player) => player.id),
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const message = text.trim();
    if (!message) return;
    void send("chat:send", { text: message }).then((reply) => {
      if (reply.ok) {
        setText("");
        setError("");
      } else {
        setError(chatMessage(reply.error));
      }
    });
  };

  const { hiddenChatters } = view;

  return (
    <section
      className={`vs-chat vs-chat--${variant}${isOpen ? " is-open" : ""}`}
    >
      {variant === "game" ? (
        <button
          type="button"
          className="vs-chat__toggle"
          aria-expanded={isOpen}
          onClick={() => setChoice({ on: opensByDefault, open: !isOpen })}
        >
          <Icon name="chat_bubble" />
          <span>Chat</span>
          {!isOpen && unread > 0 && <span className="vs-badge">{unread}</span>}
          <Icon name={isOpen ? "expand_more" : "expand_less"} />
        </button>
      ) : (
        <h2 className="vs-chat__title">Chat</h2>
      )}

      {isOpen && (
        <>
          {hasSolved && view.phase === "in_round" && (
            <p className="vs-chat__open">You see all messages</p>
          )}
          <ul className="vs-chat__log" ref={list}>
            {view.chat.length === 0 && (
              <li className="vs-chat__system">No messages yet.</li>
            )}
            {view.chat.map((entry) => (
              <Entry
                key={entry.id}
                entry={entry}
                hasSolved={
                  view.phase === "in_round" &&
                  entry.kind === "message" &&
                  solvers.has(entry.playerId)
                }
              />
            ))}
          </ul>
          {hiddenChatters.length > 0 && (
            <p className="vs-chat__hidden">
              {`${joinNames(hiddenChatters)} ${hiddenChatters.length === 1 ? "is" : "are"} chatting. Solve to read along.`}
            </p>
          )}
          <form className="vs-chat__form" onSubmit={submit}>
            <input
              className="vs-input"
              aria-label="Message"
              placeholder="Message"
              maxLength={200}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <button type="submit" className="vs-btn">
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
