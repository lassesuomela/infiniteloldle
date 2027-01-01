import type { users } from "../../generated/prisma";
import { prisma } from "../../models/v2/prismaClient";
import {
  abilityProgress,
  championProgress,
  itemProgress,
  oldItemProgress,
  splashProgress,
} from "../../services/modes/progress";
import type { Progress } from "../../services/modes/types";
import { defined } from "./defined";

type Target = {
  targetId: number;
  targetVariantId: number | null;
  answer: string;
  answerId: number;
  miss: string;
  missId: number;
};

type Mode = {
  gameType: string;
  progress: Progress;
  guessRoute: string;
  rerollRoute: string;
  target: (player: users) => Promise<Target>;
};

const otherChampion = async (championId: number) => {
  const other = defined(
    await prisma.champions.findFirst({ where: { id: { not: championId } } }),
  );
  return { miss: defined(other.name), missId: other.id };
};

const championAnswer = async (championId: number) => {
  const champion = defined(
    await prisma.champions.findUnique({ where: { id: championId } }),
  );
  return {
    answer: defined(champion.name),
    answerId: champion.id,
    ...(await otherChampion(champion.id)),
  };
};

export const modes: Mode[] = [
  {
    gameType: "champion",
    progress: championProgress,
    guessRoute: "/api/guess",
    rerollRoute: "/api/user/champion",
    target: async (player) => ({
      targetId: player.currentChampion,
      targetVariantId: null,
      ...(await championAnswer(player.currentChampion)),
    }),
  },
  {
    gameType: "splash",
    progress: splashProgress,
    guessRoute: "/api/splash",
    rerollRoute: "/api/user/splash",
    target: async (player) => {
      const skin = defined(
        await prisma.skins.findUnique({
          where: { id: defined(player.currentSplashSkinId) },
        }),
      );
      return {
        targetId: skin.championId,
        targetVariantId: skin.id,
        ...(await championAnswer(skin.championId)),
      };
    },
  },
  {
    gameType: "ability",
    progress: abilityProgress,
    guessRoute: "/api/ability",
    rerollRoute: "/api/user/ability",
    target: async (player) => {
      const ability = defined(
        await prisma.abilities.findUnique({
          where: { id: defined(player.currentAbilityId) },
        }),
      );
      return {
        targetId: ability.id,
        targetVariantId: null,
        ...(await championAnswer(ability.championId)),
      };
    },
  },
  {
    gameType: "item",
    progress: itemProgress,
    guessRoute: "/api/item",
    rerollRoute: "/api/user/item",
    target: async (player) => {
      const item = defined(
        await prisma.items.findUnique({
          where: { itemId: defined(player.currentItemId) },
        }),
      );
      const other = defined(
        await prisma.items.findFirst({
          where: { itemId: { not: item.itemId } },
        }),
      );
      return {
        targetId: item.itemId,
        targetVariantId: null,
        answer: item.name,
        answerId: item.itemId,
        miss: other.name,
        missId: other.itemId,
      };
    },
  },
  {
    gameType: "oldItem",
    progress: oldItemProgress,
    guessRoute: "/api/oldItem",
    rerollRoute: "/api/user/oldItem",
    target: async (player) => {
      const item = defined(
        await prisma.old_items.findUnique({
          where: { id: defined(player.currentOldItemId) },
        }),
      );
      const other = defined(
        await prisma.old_items.findFirst({ where: { id: { not: item.id } } }),
      );
      return {
        targetId: item.id,
        targetVariantId: null,
        answer: item.name,
        answerId: item.id,
        miss: other.name,
        missId: other.id,
      };
    },
  },
];
