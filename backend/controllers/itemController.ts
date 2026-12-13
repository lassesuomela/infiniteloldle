import type { Request, Response } from "express";
import * as item from "../models/itemModel";
import * as cache from "../middleware/cache";
import redisCache from "../cache/cache";
import { GuessCountKeys } from "../helpers/redisKeys";
import * as itemV2 from "../models/v2/item";
import * as userV2 from "../models/v2/user";
import * as gameTracking from "../models/v2/gameTracking";
import type { ApiErrorBody, ApiSuccessBody } from "../types/api";
import { logger } from "../configs/logger";

type GuessItemRequestBody = { guess?: string } | undefined;
type GuessItemBody =
  | ApiErrorBody
  | ApiSuccessBody<{
      correctGuess: boolean;
      itemId: number;
      name: string;
      guessCount: number;
    }>;
type ItemSpriteBody = ApiErrorBody | ApiSuccessBody<{ result: unknown }>;
type AllItemsBody =
  | { status: "error"; error: unknown }
  | ApiSuccessBody<{ items: { value: string }[] }>;

const GuessItem = async (
  req: Request<object, GuessItemBody, GuessItemRequestBody>,
  res: Response<GuessItemBody>,
): Promise<Response | void> => {
  try {
    const { guess } = req.body ?? {};

    if (!guess) {
      return res.json({ status: "error", message: "Guess is required" });
    }

    const token = req.token;
    if (!token) {
      return res.json({ status: "error", message: "Token is invalid" });
    }
    const user = await userV2.findByToken(token);
    if (!user) {
      return res.json({ status: "error", message: "Token is invalid" });
    }
    if (user.currentItemId === null) {
      throw new Error("User has no current item");
    }

    const correctItem = await itemV2.findByItemId(user.currentItemId);
    if (!correctItem) {
      return res.json({ status: "error", message: "Token is invalid" });
    }

    const guessItemObj = await itemV2.findByName(guess);
    if (!guessItemObj) {
      return res.json({
        status: "error",
        message: "No item with that name",
      });
    }

    // Increment guess count in Redis
    const guessCountKey = GuessCountKeys.item(user.id);
    await redisCache.increment(guessCountKey);
    const isCorrectGuess = guess === correctItem.name;
    logger.debug(
      {
        game: "item",
        userId: user.id,
        guess,
        guessId: guessItemObj.itemId,
        target: correctItem.name,
        targetId: correctItem.itemId,
        correct: isCorrectGuess,
      },
      "Guess evaluated",
    );

    await gameTracking.recordGuess({
      userId: user.id,
      gameType: gameTracking.GameTypes.item,
      targetId: correctItem.itemId,
      guessId: guessItemObj.itemId,
      isCorrect: isCorrectGuess,
    });

    const guessCount = await redisCache.getGuessCount(guessCountKey);

    if (!isCorrectGuess) {
      return res.json({
        status: "success",
        correctGuess: false,
        itemId: guessItemObj.itemId,
        name: guessItemObj.name,
        guessCount: guessCount,
      });
    }

    // Correct guess
    // Get guess count from Redis and save to database

    const allIds = await itemV2.findAllItemIds();
    let solvedIds = await userV2.getSolvedItemIds(user.id);

    // Add the just-solved item if not already present
    if (!solvedIds.includes(correctItem.itemId)) {
      await userV2.addSolvedItem(user.id, correctItem.itemId, guessCount);
      solvedIds.push(correctItem.itemId);
    }

    // Delete the guess count from Redis after saving to database
    await redisCache.delete(guessCountKey);

    // Prestige logic
    let prestige = user.prestige;
    let solvedItems = solvedIds;
    if (solvedIds.length >= allIds.length) {
      await userV2.clearSolvedItems(user.id);
      solvedItems = [];
      prestige += 1;
    }

    // Pick a new item not yet solved
    const unsolvedIds = allIds.filter((id) => !solvedItems.includes(id));
    const newItemId =
      unsolvedIds[Math.floor(Math.random() * unsolvedIds.length)];
    if (newItemId === undefined) {
      throw new Error("No unsolved items available");
    }
    await userV2.updateById(user.id, {
      currentItemId: newItemId,
      prestige,
      score: { increment: 1 },
    });
    await gameTracking.startRound({
      userId: user.id,
      gameType: gameTracking.GameTypes.item,
      targetId: newItemId,
    });

    cache.deleteCache("/user:" + token);

    res.json({
      status: "success",
      correctGuess: true,
      name: correctItem.name,
      itemId: correctItem.itemId,
      guessCount: guessCount,
    });
  } catch (error) {
    logger.error({ err: error }, "Error in GuessItem");
    return res
      .status(500)
      .json({ status: "error", message: "Internal server error" });
  }
};

const GetItemSprite = (
  req: Request,
  res: Response<ItemSpriteBody>,
): Response | void => {
  const token = req.token;
  if (!token) {
    return res.json({
      status: "error",
      message: "Item was not found for that token",
    });
  }

  item.getItemByToken(token, (err, result): Response | void => {
    if (err) {
      logger.error({ err }, "Error fetching item by token");
      return res.json({ status: "error", message: "Error on fetching item" });
    }

    const row = result[0];
    if (!row) {
      return res.json({
        status: "error",
        message: "Item was not found for that token",
      });
    }

    res.json({ status: "success", result: row["itemId"] });
  });
};

const GetAllItems = (
  req: Request,
  res: Response<AllItemsBody>,
): Response | void => {
  const key = req.path;
  if (cache.checkCache(key)) {
    res.set("X-CACHE", "HIT");
    return res.json(cache.getCache(key) as AllItemsBody);
  }
  item.getAllNames((err, result): Response | void => {
    if (err) {
      return res.json({ status: "error", error: err });
    }

    const items: { value: string }[] = [];
    result.forEach((item) => {
      items.push({ value: item["name"] });
    });

    const response: AllItemsBody = { status: "success", items: items };
    cache.saveCache(key, response);
    cache.changeTTL(key, 3600 * 24);
    res.set("X-CACHE", "MISS");

    res.json(response);
  });
};

export { GuessItem, GetItemSprite, GetAllItems };
