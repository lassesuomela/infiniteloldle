import { Tooltip } from "react-tooltip";
import { resultClass } from "./resultClass";

export type ResultTileProps = {
  id: string;
  imageSrc: string;
  alt: string;
  tooltip: string;
  isCorrect: boolean;
  isColorBlindMode: boolean;
};

export default function ResultTile(props: ResultTileProps) {
  return (
    <div
      className={`container text-center mb-2 p-2 ${resultClass(props.isCorrect, props.isColorBlindMode)}`}
    >
      <img
        id={props.id}
        src={props.imageSrc}
        alt={props.alt}
        className="championData mx-auto"
      />
      <Tooltip anchorSelect={`#${props.id}`} place="bottom">
        {props.tooltip}
      </Tooltip>
    </div>
  );
}
