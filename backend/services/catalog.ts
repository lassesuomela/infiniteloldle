import * as championRepo from "../models/v2/champion";
import * as itemRepo from "../models/v2/item";
import * as oldItemRepo from "../models/v2/oldItem";
import { remember } from "./responseCache";

const DAY = 3600 * 24;

const named = (names: string[]) => names.map((value) => ({ value }));

export const listChampions = () =>
  remember("/champions", DAY, async () =>
    (await championRepo.findAllNamesAndKeys()).map((champion) => ({
      value: champion.name,
      image: champion.championKey,
    })),
  );

export const listItems = () =>
  remember("/items", DAY, async () => named(await itemRepo.findAllNames()));

export const listOldItems = () =>
  remember("/oldItems", 3600 * 6, async () =>
    named(await oldItemRepo.findAllNames()),
  );
