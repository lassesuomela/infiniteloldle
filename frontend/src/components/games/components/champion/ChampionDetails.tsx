import { Tooltip } from "react-tooltip";

import type { ChampionComparison } from "../../../../types/api";
import { releaseMark } from "./releaseMark";
import { resultClass, type ResultMatch } from "../ui/resultClass";

type ChampionDetailsProps = {
  championKey: string;
  name: string;
  gender: number;
  genre: string;
  resource: string;
  rangeTypes: string;
  positions: string;
  releaseYear: string;
  regions: string;
  damageType: string;
  similarites: ChampionComparison;
  isColorBlindMode: boolean;
  hideResource: boolean;
};

export default function ChampionDetails(props: ChampionDetailsProps) {
  const { similarites } = props;
  const resource = props.hideResource
    ? props.resource === "Mana"
      ? "Mana"
      : "Manaless"
    : props.resource;

  const mark = releaseMark(similarites.sameReleaseYear);

  const cells: {
    trait: keyof ChampionComparison;
    id: string;
    column: "col-1" | "col-2";
    match: ResultMatch;
    text: string;
    textClass?: string;
  }[] = [
    {
      trait: "sameGender",
      id: "gender",
      column: "col-1",
      match: similarites.sameGender,
      text:
        props.gender === 1 ? "Male" : props.gender === 2 ? "Female" : "Other",
    },
    {
      trait: "sameResource",
      id: "resource",
      column: "col-1",
      match: similarites.sameResource,
      text: resource,
    },
    {
      trait: "sameRangeType",
      id: "range",
      column: "col-1",
      match: similarites.sameRangeType,
      text: props.rangeTypes.replace(/,/g, " "),
      textClass: "breakWord",
    },
    {
      trait: "sameGenre",
      id: "genre",
      column: "col-2",
      match: similarites.sameGenre,
      text: props.genre.replace(/,/g, " "),
      textClass: "breakWord",
    },
    {
      trait: "samePosition",
      id: "position",
      column: "col-2",
      match: similarites.samePosition,
      text: props.positions.replace(/,/g, " "),
      textClass: "breakWord",
    },
    {
      trait: "sameReleaseYear",
      id: "released",
      column: "col-1",
      match: similarites.sameReleaseYear,
      text: props.releaseYear,
    },
    {
      trait: "sameRegion",
      id: "region",
      column: "col-2",
      match: similarites.sameRegion,
      text: props.regions.replace(/,/g, "\n"),
      textClass: "regionText",
    },
    {
      // The damage type cell has always shared the region id.
      trait: "sameDamageType",
      id: "region",
      column: "col-1",
      match: similarites.sameDamageType,
      text: props.damageType.replace(/,/g, " "),
      textClass: "breakWord",
    },
  ];

  return (
    <div className="container text-center mb-2 champion-container">
      <div className="row">
        <div className="col-1">
          <img
            id={`championImg-${props.championKey}`}
            src={"/champions/" + props.championKey + ".webp"}
            alt={props.championKey}
            className="championData mx-auto"
          />
          <Tooltip
            anchorSelect={`#championImg-${props.championKey}`}
            place="bottom"
          >
            {props.name}
          </Tooltip>
        </div>
        {cells.map((cell) => (
          <div
            key={cell.trait}
            className={`${cell.column} championData ${resultClass(cell.match, props.isColorBlindMode)}`}
            id={cell.id}
          >
            <span
              className={
                cell.textClass
                  ? `align-center ${cell.textClass}`
                  : "align-center"
              }
            >
              {cell.text}
              {mark && cell.trait === "sameReleaseYear" && (
                <>
                  <span className="releaseMark" aria-hidden="true">
                    {mark.symbol}
                  </span>
                  <span className="visually-hidden">, {mark.meaning}</span>
                </>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
