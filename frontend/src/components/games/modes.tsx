import type {
  ChampionComparisonResult,
  ItemResult,
  OldItemResult,
} from "../../types/api";
import { useAppSelector } from "../../store/hooks";
import ChampionDetails from "./components/champion/ChampionDetails";
import {
  championRow,
  championVictory,
} from "./components/champion/championRow";
import GameTitle from "./components/champion/GameTitle";
import {
  fetchChampionOptions,
  itemOptionsLoader,
} from "./components/core/loaders";
import { championSelect, itemSelect } from "./components/selectPresets";
import ResultTile from "./components/ui/ResultTile";

// How each mode looks, shared by the solo games and versus.

export function ChampionRows({
  rows,
  ignoreOwnSettings = false,
}: {
  rows: ChampionComparisonResult[];
  // Versus rooms simplify the resource for everyone, on the server.
  ignoreOwnSettings?: boolean;
}) {
  const isColorBlindMode = useAppSelector(
    (state) => state.colorBlindReducer.isColorBlindMode,
  );
  const hideResource = useAppSelector(
    (state) => state.hideResourceReducer.hideResource,
  );

  return (
    <div className="scroll-container">
      {rows.length > 0 && <GameTitle />}

      <div id="champions">
        {rows.map(([champion, similarites]) => (
          <ChampionDetails
            key={champion.championKey}
            championKey={champion.championKey}
            gender={champion.gender}
            genre={champion.genre}
            resource={champion.resource}
            rangeTypes={champion.rangeType}
            positions={champion.position}
            releaseYear={champion.releaseYear}
            regions={champion.region}
            damageType={champion.damageType}
            similarites={similarites}
            isColorBlindMode={isColorBlindMode}
            hideResource={hideResource && !ignoreOwnSettings}
            name={champion.guessedChampion}
          />
        ))}
      </div>
    </div>
  );
}

export const championPresentation = {
  heading: "Start guessing your champion",
  selectProps: championSelect,
  fetchOptions: fetchChampionOptions,
  getVictory: championVictory,
};

export const splashPresentation = {
  heading: "Whose splash art is this?",
  image: {
    containerId: "spriteContainer",
    id: "spriteImg",
    alt: "Champion splash art.",
  },
  selectProps: championSelect,
  fetchOptions: fetchChampionOptions,
  renderRow: championRow,
  getVictory: championVictory,
};

export const abilityPresentation = {
  heading: "Whose ability is this?",
  image: {
    containerId: "itemContainer",
    id: "abilityImg",
    alt: "Ability to guess",
  },
  selectProps: championSelect,
  fetchOptions: fetchChampionOptions,
  renderRow: championRow,
  getVictory: championVictory,
};

const itemImage = {
  containerId: "itemContainer",
  id: "spriteImg",
  alt: "Item sprite.",
};

export const itemSrc = (itemId: number) => `/items/${itemId}.webp`;

export const itemPresentation = {
  heading: "Which item is this?",
  image: itemImage,
  selectProps: itemSelect,
  fetchOptions: itemOptionsLoader("/items"),
  renderRow: (
    result: ItemResult,
    isColorBlindMode: boolean,
    hasCaption = false,
  ) => (
    <ResultTile
      key={result.itemId}
      id={`itemImg-${result.itemId}`}
      imageSrc={itemSrc(result.itemId)}
      alt={result.name}
      tooltip={result.name}
      isCorrect={result.isCorrect}
      isColorBlindMode={isColorBlindMode}
      {...(hasCaption ? { caption: result.name } : {})}
    />
  ),
  getVictory: (result: ItemResult) => ({
    name: result.name,
    imageSrc: itemSrc(result.itemId),
    imageClassName: "itemImg",
  }),
};

export const oldItemSrc = (id: string) => `/old_items/${id}.webp`;

export const oldItemPresentation = {
  heading: "Which legacy item is this?",
  image: itemImage,
  selectProps: itemSelect,
  fetchOptions: itemOptionsLoader("/oldItems"),
  renderRow: (
    result: OldItemResult,
    isColorBlindMode: boolean,
    hasCaption = false,
  ) => (
    <ResultTile
      key={result.id}
      id={`itemImg-${result.id}`}
      imageSrc={oldItemSrc(result.id)}
      alt={result.name}
      tooltip={result.name}
      isCorrect={result.isCorrect}
      isColorBlindMode={isColorBlindMode}
      {...(hasCaption ? { caption: result.name } : {})}
    />
  ),
  getVictory: (result: OldItemResult) => ({
    name: result.name,
    imageSrc: oldItemSrc(result.id),
    imageClassName: "itemImg",
  }),
};
