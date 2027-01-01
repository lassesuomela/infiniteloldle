import { Link } from "react-router-dom";
import { useAppSelector } from "../../../../store/hooks";
import type { RerollType } from "../../../../utils/reroll";

// The clue numbers repeat backend/configs/clues.ts.
const MODES: Record<
  RerollType,
  { path: string; link: string; getText: (wrongColor: string) => string[] }
> = {
  champion: {
    path: "/",
    link: "Guess champions",
    getText: (wrongColor) => [
      `Guess the League of Legends champion. Each guess shows how its gender, resource, range type, genre, position, release year, region and damage type compare with the answer: green is right, yellow is partly right and ${wrongColor} is wrong. The arrow beside the year tells you whether the answer was released earlier or later.`,
      `An ability clue unlocks after 5 guesses and a splash art clue after 12. Solve it and a new champion is ready, as many times as you like.`,
    ],
  },
  splash: {
    path: "/game/splash",
    link: "Guess splash arts",
    getText: () => [
      "Guess the champion from a blurred splash art. The picture gets sharper with every wrong guess, and an ability clue unlocks after 8 guesses.",
    ],
  },
  ability: {
    path: "/game/ability",
    link: "Guess abilities",
    getText: () => [
      "Guess which champion an ability icon belongs to. The icon gets sharper with every wrong guess, and a splash art clue unlocks after 8 guesses.",
    ],
  },
  item: {
    path: "/game/item",
    link: "Guess items",
    getText: () => [
      "Guess the League of Legends item from its blurred icon. It gets sharper with every wrong guess.",
    ],
  },
  oldItem: {
    path: "/game/item/legacy",
    link: "Guess legacy items",
    getText: () => [
      "Guess an item that is no longer in League of Legends from its blurred icon. It gets sharper with every wrong guess.",
    ],
  },
};

export default function HowToPlay({ mode }: { mode: RerollType }) {
  const isColorBlindMode = useAppSelector(
    (state) => state.colorBlindReducer.isColorBlindMode,
  );
  const links = [
    ...Object.entries(MODES)
      .filter(([other]) => other !== mode)
      .map(([, { path, link }]) => ({ path, link })),
    { path: "/game/versus", link: "Play versus with friends" },
  ];

  return (
    <section className="how-to-play">
      <h2 className="h4">How to play</h2>
      {MODES[mode].getText(isColorBlindMode ? "purple" : "red").map((text) => (
        <p key={text}>{text}</p>
      ))}
      <ul>
        {links.map(({ path, link }) => (
          <li key={path}>
            <Link to={path}>{link}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
