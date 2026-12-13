import type { Request, Response } from "express";
import * as oldItemModel from "../models/oldItemModel";
import * as cache from "../middleware/cache";
import redisCache from "../cache/cache";
import { GuessCountKeys } from "../helpers/redisKeys";
import fs from "fs";
import path from "path";
import * as oldItemV2 from "../models/v2/oldItem";
import * as userV2 from "../models/v2/user";
import * as gameTracking from "../models/v2/gameTracking";
import type { ApiErrorBody, ApiSuccessBody } from "../types/api";
import { logger } from "../configs/logger";

type GuessItemRequestBody = { guess?: string } | undefined;
type GuessItemBody =
  | ApiErrorBody
  | ApiSuccessBody<{
      correctGuess: boolean;
      itemId: string | null;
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
    if (user.currentOldItemId === null) {
      throw new Error("User has no current item");
    }

    const correctOldItem = await oldItemV2.findById(user.currentOldItemId);
    if (!correctOldItem) {
      return res.json({ status: "error", message: "Token is invalid" });
    }

    const guessOldItem = await oldItemV2.findByName(guess);
    if (!guessOldItem) {
      return res.json({
        status: "error",
        message: "Nothing found with that item name",
      });
    }

    // Increment guess count in Redis
    const guessCountKey = GuessCountKeys.oldItem(user.id);
    await redisCache.increment(guessCountKey);
    const isCorrectGuess = guess === correctOldItem.name;

    await gameTracking.recordGuess({
      userId: user.id,
      gameType: gameTracking.GameTypes.oldItem,
      targetId: correctOldItem.id,
      guessId: guessOldItem.id,
      isCorrect: isCorrectGuess,
    });
    logger.debug(
      {
        game: "oldItem",
        userId: user.id,
        guess,
        guessId: guessOldItem.id,
        target: correctOldItem.name,
        targetId: correctOldItem.id,
        correct: isCorrectGuess,
      },
      "Guess evaluated",
    );

    const guessCount = await redisCache.getGuessCount(guessCountKey);

    if (!isCorrectGuess) {
      return res.json({
        status: "success",
        correctGuess: false,
        itemId: guessOldItem.old_item_key,
        name: guessOldItem.name,
        guessCount: guessCount,
      });
    }

    // Correct guess
    // Get guess count from Redis and save to database
    const allIds = await oldItemV2.findAllIds();
    let solvedIds = await userV2.getSolvedOldItemIds(user.id);

    // Add the just-solved old item if not already present
    if (!solvedIds.includes(correctOldItem.id)) {
      await userV2.addSolvedOldItem(user.id, correctOldItem.id, guessCount);
      solvedIds.push(correctOldItem.id);
    }

    // Delete the guess count from Redis after saving to database
    await redisCache.delete(guessCountKey);

    // Prestige logic
    let prestige = user.prestige;
    let solvedItems = solvedIds;
    if (solvedIds.length >= allIds.length) {
      await userV2.clearSolvedOldItems(user.id);
      solvedItems = [];
      prestige += 1;
    }

    // Filter out solved items
    const unsolvedIds = allIds.filter((id) => !solvedItems.includes(id));
    const newOldItemId =
      unsolvedIds[Math.floor(Math.random() * unsolvedIds.length)];
    if (newOldItemId === undefined) {
      throw new Error("No unsolved items available");
    }
    await userV2.updateById(user.id, {
      currentOldItemId: newOldItemId,
      prestige,
      score: { increment: 1 },
    });
    await gameTracking.startRound({
      userId: user.id,
      gameType: gameTracking.GameTypes.oldItem,
      targetId: newOldItemId,
    });

    cache.deleteCache("/user:" + token);

    res.json({
      status: "success",
      correctGuess: true,
      itemId: guessOldItem.old_item_key,
      name: correctOldItem.name,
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

  oldItemModel.getItemByToken(token, (err, result): Response | void => {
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

    const imageName = row["old_item_key"] + ".webp";

    if (cache.checkCache(imageName)) {
      const data = cache.getCache(imageName);
      res.set("X-CACHE", "HIT");
      return res.json({
        status: "success",
        result: data,
      });
    }

    const imagePath = path.join(__dirname, "../old_items", imageName);

    fs.readFile(imagePath, (err, data): Response | void => {
      if (err) {
        logger.error({ err, imageName }, "Old item image is missing");
        return res.status(404).json({
          status: "error",
          message: "File not found",
        });
      }

      const base64 = data.toString("base64");

      cache.saveCache(imageName, base64);
      cache.changeTTL(imageName, 3600 * 6);
      res.set("X-CACHE", "MISS");

      return res.json({
        status: "success",
        result: base64,
      });
    });
  });
};

const GetAllItems = (
  req: Request,
  res: Response<AllItemsBody>,
): Response | void => {
  const key = req.path;
  if (cache.checkCache(key)) {
    res.set("X-CACHE", "HIT");
    res.set(
      "X-CACHE-REMAINING",
      new Date(cache.getTtl(key) ?? 0).toISOString(),
    );
    return res.json(cache.getCache(key) as AllItemsBody);
  }
  oldItemModel.getAllNames((err, result): Response | void => {
    if (err) {
      return res.json({ status: "error", error: err });
    }

    const items: { value: string }[] = [];
    result.forEach((item) => {
      items.push({ value: item["name"] });
    });

    const response: AllItemsBody = { status: "success", items: items };
    cache.saveCache(key, response);
    cache.changeTTL(key, 3600 * 6);

    res.json(response);
  });
};

export { GuessItem, GetItemSprite, GetAllItems };
