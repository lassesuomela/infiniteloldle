import "../../../../styles/Tutorial.css";

import { useState } from "react";
import { useAppSelector } from "../../../../store/hooks";
import { resultClass, type ResultMatch } from "../ui/resultClass";

// What the game answers to Ahri when the champion is Lux, by colour instead of in column order.
const HINTS: {
  match: ResultMatch;
  tiles: { field: string; value: string; mark?: string }[];
  verdict: string;
  text: string;
}[] = [
  {
    match: true,
    tiles: [
      { field: "Gender", value: "Female" },
      { field: "Resource", value: "Mana" },
      { field: "Range type", value: "Ranged" },
      { field: "Damage type", value: "Magic" },
    ],
    verdict: "Right.",
    text: "The hidden champion has all four of these too.",
  },
  {
    match: "partial",
    tiles: [
      { field: "Genre", value: "Mage Assassin" },
      { field: "Position", value: "Middle" },
    ],
    verdict: "Partly right.",
    text: "Each fits only in part.",
  },
  {
    match: false,
    tiles: [{ field: "Region", value: "Ionia" }],
    verdict: "Wrong.",
    text: "Not from Ionia.",
  },
  {
    match: "<",
    tiles: [{ field: "Released", value: "2011", mark: "▼" }],
    verdict: "Earlier.",
    text: "Out before 2011. ▲ means later.",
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
          <img src="/champions/Ahri.webp" alt="" />
          <h2 className="h4">New here? Try one round</h2>
          <button
            type="button"
            className="btn btn-outline-dark"
            onClick={onClose}
          >
            Skip
          </button>
          <p>Someone guessed Ahri. The colours show how close she is.</p>
        </header>

        <ul>
          {HINTS.map(({ match, tiles, verdict, text }) => (
            <li key={verdict}>
              <dl>
                {tiles.map(({ field, value, mark }) => (
                  <div key={field}>
                    <dt>{field}</dt>
                    <dd className={resultClass(match, isColorBlindMode)}>
                      <div>
                        {value}
                        {mark && <i aria-hidden="true">{mark}</i>}
                      </div>
                    </dd>
                  </div>
                ))}
              </dl>
              <p>
                <strong>{verdict}</strong> {text}
              </p>
            </li>
          ))}
        </ul>

        <div className="tutorial__answer">
          {!isSolved && <h3 className="h5">So who is it?</h3>}
          <output>
            {isSolved ? (
              <>
                <strong>Yes, {ANSWER}!</strong> Now find your own champion.
                Start with anyone: every guess gives you new hints.
              </>
            ) : (
              (WHY_NOT[tried[tried.length - 1] ?? ""] ??
              "Pick the one that fits every hint.")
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
