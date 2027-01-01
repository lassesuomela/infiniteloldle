import "../../../../styles/Tutorial.css";

import { useState } from "react";
import { useAppSelector } from "../../../../store/hooks";
import { resultClass, type ResultMatch } from "../ui/resultClass";

// Four of the columns the game answers to Ahri when the champion is Lux.
const HINTS: {
  match: ResultMatch;
  tile: string;
  mark?: string;
  verdict: string;
  text: string;
}[] = [
  {
    match: true,
    tile: "Magic",
    verdict: "Right.",
    text: "They deal magic damage too.",
  },
  {
    match: "partial",
    tile: "Mage Assassin",
    verdict: "Partly right.",
    text: "Only one of the two fits.",
  },
  {
    match: false,
    tile: "Ionia",
    verdict: "Wrong.",
    text: "They're from somewhere else.",
  },
  {
    match: "<",
    tile: "2011",
    mark: "▼",
    verdict: "Earlier.",
    text: "They came out before 2011. ▲ means later.",
  },
];

const ANSWER = "Lux";

const CHOICES = ["Darius", ANSWER, "Caitlyn"];

const WHY_NOT: Partial<Record<string, string>> = {
  Darius: "Not Darius. He came out in 2012, and ▼ says before 2011.",
  Caitlyn: "Not Caitlyn. She deals physical damage, and Magic is right.",
};

export default function Tutorial({ onClose }: { onClose: () => void }) {
  const isColorBlindMode = useAppSelector(
    (state) => state.colorBlindReducer.isColorBlindMode,
  );
  const [tried, setTried] = useState<string[]>([]);
  const isSolved = tried.includes(ANSWER);

  return (
    <section className="tutorial" aria-label="How to play">
      <div
        className={`tutorial__picture ${isSolved ? "tutorial__picture--clear" : ""}`}
        aria-hidden="true"
      >
        <img src={`/splash_arts/${ANSWER}_0.webp`} alt="" />
        <strong>{isSolved ? ANSWER : "?"}</strong>
      </div>

      <div className="tutorial__round">
        <header>
          <h4>New here? Try one round</h4>
          <button
            type="button"
            className="btn btn-outline-dark"
            onClick={onClose}
          >
            Skip
          </button>
        </header>

        <p className="tutorial__guess">
          <img src="/champions/Ahri.webp" alt="" />
          Someone guessed Ahri. The colours compare her with the hidden
          champion:
        </p>
        <ul>
          {HINTS.map(({ match, tile, mark, verdict, text }) => (
            <li key={tile}>
              <div
                className={`tutorial__tile ${resultClass(match, isColorBlindMode)}`}
              >
                {tile}
                {mark && <i aria-hidden="true">{mark}</i>}
              </div>
              <p>
                <strong>{verdict}</strong> {text}
              </p>
            </li>
          ))}
        </ul>

        <div className="tutorial__answer">
          {!isSolved && <h5>So who is it?</h5>}
          <output>
            {isSolved ? (
              <>
                <strong>Yes, {ANSWER}!</strong> Now find your own champion.
                Start with anyone: every guess gives you new hints.
              </>
            ) : (
              (WHY_NOT[tried[tried.length - 1] ?? ""] ??
              "Pick the one that fits all four hints.")
            )}
          </output>
        </div>
        {isSolved ? (
          <button type="button" className="btn btn-light" onClick={onClose}>
            Start playing
          </button>
        ) : (
          <div className="tutorial__choices">
            {CHOICES.map((name) => (
              <button
                key={name}
                type="button"
                className={
                  tried.includes(name) ? "tutorial__choice--wrong" : undefined
                }
                onClick={() => setTried([...tried, name])}
              >
                <img src={`/champions/${name}.webp`} alt="" />
                {name}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
