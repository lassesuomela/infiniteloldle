import { LazyLoadImage } from "react-lazy-load-image-component";
import {
  customFilterOptionChamps,
  customFilterOptionItems,
  HoverSelectStyles,
  SelectStyles,
} from "../styles/selectStyles";
import type { ChampionOption } from "./champion/championOptions";
import type { GuessOption, GuessSelectProps } from "./ui/GuessForm";

export const championSelect: GuessSelectProps<ChampionOption> = {
  placeholder: "Type a champion's name",
  styles: SelectStyles,
  filterOption: customFilterOptionChamps,
  formatOptionLabel: (option) => (
    <div className="select-option">
      <LazyLoadImage
        src={"/40_40/champions/" + option.image + ".webp"}
        alt="Champion icon"
        threshold={200}
      />
      <span>{option.label}</span>
    </div>
  ),
};

export const itemSelect: GuessSelectProps<GuessOption> = {
  placeholder: "Type an item's name",
  styles: HoverSelectStyles,
  filterOption: customFilterOptionItems,
  formatOptionLabel: (option) => (
    <div className="select-option">
      <span>{option.label}</span>
    </div>
  ),
};
