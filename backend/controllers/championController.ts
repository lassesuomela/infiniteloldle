import type { Request, Response } from "express";
import { promises as fsp } from "fs";
import path from "path";
import sharp from "sharp";
import * as champion from "../models/championModel";
import * as userV2 from "../models/v2/user";
import * as championV2 from "../models/v2/champion";
import * as ability from "../models/v2/ability";
import * as cache from "../middleware/cache";
import redisCache from "../cache/cache";
import { GuessCountKeys } from "../helpers/redisKeys";
import { GetPartialSimilarites } from "../helpers/compare";
import * as skin from "../models/v2/skin";
import clueConfig from "../configs/clues";
import * as gameTracking from "../models/v2/gameTracking";
import type { ApiErrorBody, ApiSuccessBody } from "../types/api";
import { logger } from "../configs/logger";

const requireField = (value: string | null, name: string): string => {
  if (value === null) {
    throw new Error(`Missing ${name}`);
  }
  return value;
};

type GuessRequestBody = { guess?: string } | undefined;
type ChampionListBody =
  | ApiErrorBody
  | { status: "error"; error: unknown }
  | ApiSuccessBody<{
      champions: { value: string | null; image: string | null }[];
    }>;
type ChampionGuessBody =
  | ApiErrorBody
  | ApiSuccessBody<{
      correctGuess: boolean;
      properties: unknown[];
      guessCount: number;
      title?: string | null;
    }>;
type SplashGuessBody =
  | ApiErrorBody
  | ApiSuccessBody<{
      correctGuess: boolean;
      championKey: string | null;
      name?: string | null;
      title?: string | null;
      guessCount: number;
    }>;
type AbilityGuessBody =
  | ApiErrorBody
  | ApiSuccessBody<{
      correctGuess: boolean;
      championKey: string | null;
      name: string | null;
      abilityName?: string;
      guessCount: number;
    }>;
type SpriteBody = ApiErrorBody | ApiSuccessBody<{ result: string }>;

type ClueBody =
  | ApiErrorBody
  | ApiSuccessBody<{
      clue: { type: "splash_art" | "ability"; data: string } | null;
      message?: string;
    }>;
type ClueConfigBody =
  ApiErrorBody | ApiSuccessBody<{ config: { clue: typeof clueConfig } }>;

const GetAllChampions = (
  req: Request<object, ChampionListBody>,
  res: Response<ChampionListBody>,
) => {
  const key = req.path;
  if (cache.checkCache(key)) {
    res.set("X-CACHE", "HIT");
    return res.json(cache.getCache(key) as ChampionListBody);
  }
  return champion.getAllNamesAndKeys((err, result) => {
    if (err) {
      return res.json({ status: "error", error: err });
    }

    const champions: { value: string | null; image: string | null }[] = [];
    result.forEach((champ) => {
      champions.push({
        value: champ["name"],
        image: champ["championKey"],
      });
    });

    const response: ChampionListBody = {
      status: "success",
      champions: champions,
    };
    cache.saveCache(key, response);
    cache.changeTTL(key, 3600 * 24);
    res.set("X-CACHE", "MISS");
    return res.json(response);
  });
};

const Guess = async (
  req: Request<object, ChampionGuessBody, GuessRequestBody>,
  res: Response<ChampionGuessBody>,
) => {
  try {
    const { guess } = req.body ?? {};
    if (!guess)
      return res.json({ status: "error", message: "Guess is required" });

    const token = req.token;
    if (!token)
      return res.json({ status: "error", message: "Token is invalid" });
    const user = await userV2.findByToken(token);
    if (!user)
      return res.json({ status: "error", message: "Token is invalid" });

    const correctChampion = await championV2.findById(user.currentChampion);
    if (!correctChampion)
      return res.json({ status: "error", message: "Token is invalid" });

    const guessChampion = await championV2.findByName(guess);

    if (!guessChampion) {
      return res.json({
        status: "error",
        message: "Nothing found with that champion name",
      });
    }

    // Increment guess count in Redis
    const guessCountKey = GuessCountKeys.champion(user.id);
    await redisCache.increment(guessCountKey);
    const isCorrectGuess = guess === correctChampion.name;
    logger.debug(
      {
        game: "champion",
        userId: user.id,
        guess,
        guessId: guessChampion.id,
        target: correctChampion.name,
        targetId: correctChampion.id,
        correct: isCorrectGuess,
      },
      "Guess evaluated",
    );
    const correctReleased = correctChampion.released ?? "";
    const guessReleased = guessChampion.released ?? "";

    await gameTracking.recordGuess({
      userId: user.id,
      gameType: gameTracking.GameTypes.champion,
      targetId: correctChampion.id,
      guessId: guessChampion.id,
      isCorrect: isCorrectGuess,
    });

    const champData = {
      guessedChampion: guessChampion.name,
      championKey: guessChampion.championKey,
      resource: guessChampion.resource,
      gender: guessChampion.gender,
      position: guessChampion.position,
      rangeType: guessChampion.rangeType,
      region: guessChampion.region,
      releaseYear: guessChampion.released,
      genre: guessChampion.genre,
      damageType: guessChampion.damageType,
    };

    const guessPosition = requireField(guessChampion.position, "position");
    const correctPosition = requireField(correctChampion.position, "position");
    const guessRangeType = requireField(guessChampion.rangeType, "rangeType");
    const correctRangeType = requireField(
      correctChampion.rangeType,
      "rangeType",
    );
    const guessRegion = requireField(guessChampion.region, "region");
    const correctRegion = requireField(correctChampion.region, "region");
    const guessGenre = requireField(guessChampion.genre, "genre");
    const correctGenre = requireField(correctChampion.genre, "genre");
    const guessDamageType = requireField(
      guessChampion.damageType,
      "damageType",
    );
    const correctDamageType = requireField(
      correctChampion.damageType,
      "damageType",
    );

    const similarites = {
      sameResource: guessChampion.resource === correctChampion.resource,
      sameGender: guessChampion.gender === correctChampion.gender,
      sameReleaseYear:
        correctReleased === guessReleased
          ? "="
          : correctReleased > guessReleased
            ? ">"
            : "<",
      samePosition: GetPartialSimilarites(guessPosition, correctPosition),
      sameRangeType: GetPartialSimilarites(guessRangeType, correctRangeType),
      sameRegion: GetPartialSimilarites(guessRegion, correctRegion),
      sameGenre: GetPartialSimilarites(guessGenre, correctGenre),
      sameDamageType: GetPartialSimilarites(guessDamageType, correctDamageType),
    };
    if (!isCorrectGuess) {
      // Get current guess count to return to frontend
      const currentGuessCount = await redisCache.getGuessCount(guessCountKey);

      return res.json({
        status: "success",
        correctGuess: false,
        properties: [champData, similarites],
        guessCount: currentGuessCount,
      });
    }

    // correct guess
    // Get guess count from Redis and save to database
    const guessCount = await redisCache.getGuessCount(guessCountKey);

    // Get all champion IDs
    const allChampionIds = await championV2.findAllIds();

    // Get solved champion IDs for this user
    const solvedRows = await userV2.getSolvedChampionIds(user.id);

    // Add the just-solved champion if not already present
    if (!solvedRows.includes(correctChampion.id)) {
      await userV2.addSolvedChampion(user.id, correctChampion.id, guessCount);
      solvedRows.push(correctChampion.id);
    }

    // Delete the guess count from Redis after saving to database
    await redisCache.delete(guessCountKey);

    // Prestige logic
    let prestige = user.prestige;
    let solvedChamps = solvedRows;
    if (solvedRows.length >= allChampionIds.length) {
      // All solved, reset
      await userV2.clearSolvedChampions(user.id);
      solvedChamps = [];
      prestige += 1;
    }

    // Pick a new champion not yet solved
    const unsolvedIds = allChampionIds.filter(
      (id) => !solvedChamps.includes(id),
    );
    const newChampionId =
      unsolvedIds[Math.floor(Math.random() * unsolvedIds.length)];
    if (newChampionId === undefined) {
      throw new Error("No unsolved champion available");
    }
    // Update user
    await userV2.updateById(user.id, {
      currentChampion: newChampionId,
      prestige,
      score: { increment: 1 },
    });
    await gameTracking.startRound({
      userId: user.id,
      gameType: gameTracking.GameTypes.champion,
      targetId: newChampionId,
    });

    cache.deleteCache("/user:" + token);

    return res.json({
      status: "success",
      correctGuess: true,
      properties: [champData, similarites],
      title: correctChampion.title,
      guessCount: guessCount,
    });
  } catch (error) {
    logger.error({ err: error }, "Error in Guess");
    return res
      .status(500)
      .json({ status: "error", message: "Internal server error" });
  }
};

const GuessSplash = async (
  req: Request<object, SplashGuessBody, GuessRequestBody>,
  res: Response<SplashGuessBody>,
) => {
  try {
    const { guess } = req.body ?? {};
    if (!guess) {
      return res.json({ status: "error", message: "Guess is required" });
    }

    const token = req.token;
    if (!token) {
      return res.json({ status: "error", message: "Token is invalid" });
    }
    const userObj = await userV2.findByToken(token);
    if (!userObj) {
      return res.json({ status: "error", message: "Token is invalid" });
    }

    // Get the correct champion for the user's current splash
    if (userObj.currentSplashSkinId === null) {
      throw new Error("User has no current splash");
    }
    const correctSkinData = await skin.findById(userObj.currentSplashSkinId);
    if (!correctSkinData) {
      return res.json({ status: "error", message: "Token is invalid" });
    }

    // Get the guessed champion
    const guessChampion = await championV2.findByName(guess);
    if (!guessChampion) {
      return res.json({
        status: "error",
        message: "Nothing found with that champion name",
      });
    }

    // Increment guess count in Redis
    const guessCountKey = GuessCountKeys.splash(userObj.id);
    await redisCache.increment(guessCountKey);
    const isCorrectGuess = guess === correctSkinData.champion.name;
    logger.debug(
      {
        game: "splash",
        userId: userObj.id,
        guess,
        guessId: guessChampion.id,
        target: correctSkinData.champion.name,
        targetId: correctSkinData.champion.id,
        targetVariantId: correctSkinData.id,
        skin: correctSkinData.name,
        correct: isCorrectGuess,
      },
      "Guess evaluated",
    );

    await gameTracking.recordGuess({
      userId: userObj.id,
      gameType: gameTracking.GameTypes.splash,
      targetId: correctSkinData.champion.id,
      targetVariantId: correctSkinData.id,
      guessId: guessChampion.id,
      isCorrect: isCorrectGuess,
    });

    if (!isCorrectGuess) {
      // Get current guess count to return to frontend
      const currentGuessCount = await redisCache.getGuessCount(guessCountKey);

      return res.json({
        status: "success",
        correctGuess: false,
        championKey: guessChampion.championKey,
        name: guessChampion.name,
        guessCount: currentGuessCount,
      });
    }

    // correct guess
    // Get guess count from Redis and save to database
    const guessCount = await redisCache.getGuessCount(guessCountKey);

    const allIds = await championV2.findAllIds();
    const solvedIds = await userV2.getSolvedSplashChampionIds(userObj.id);

    // Add the just-solved splash if not already present
    if (!solvedIds.includes(correctSkinData.champion.id)) {
      await userV2.addSolvedSplash(
        userObj.id,
        correctSkinData.champion.id,
        guessCount,
      );
      solvedIds.push(correctSkinData.champion.id);
    }

    // Delete the guess count from Redis after saving to database
    await redisCache.delete(guessCountKey);

    // Prestige logic
    let prestige = userObj.prestige;
    let solvedChamps = solvedIds;
    if (solvedIds.length >= allIds.length) {
      await userV2.clearSolvedSplashes(userObj.id);
      solvedChamps = [];
      prestige += 1;
    }

    // Pick a new champion not yet solved
    const unsolvedIds = allIds.filter((id) => !solvedChamps.includes(id));
    const newChampionId =
      unsolvedIds[Math.floor(Math.random() * unsolvedIds.length)];
    if (newChampionId === undefined) {
      throw new Error("No unsolved champion available");
    }

    // Pick a random splash sprite

    const skins = await skin.findByChampionId(newChampionId);

    if (skins.length === 0) {
      logger.error(
        { championId: newChampionId },
        "No skins found for champion",
      );
      return res.json({
        status: "error",
        message: "No skins found for this champion",
      });
    }

    const randomSkinIndex = Math.floor(Math.random() * skins.length);
    const randomSkin = skins[randomSkinIndex];
    if (!randomSkin) {
      throw new Error("No skin selected");
    }

    // Update user splash info
    await userV2.updateById(userObj.id, {
      currentSplashSkinId: randomSkin.id,
      prestige,
      score: { increment: 1 },
    });
    await gameTracking.startRound({
      userId: userObj.id,
      gameType: gameTracking.GameTypes.splash,
      targetId: newChampionId,
      targetVariantId: randomSkin.id,
    });

    cache.deleteCache("/user:" + token);

    return res.json({
      status: "success",
      correctGuess: true,
      championKey: guessChampion.championKey,
      title: correctSkinData.champion.title,
      guessCount: guessCount,
    });
  } catch (error) {
    logger.error({ err: error }, "Error in Splash Guess");
    return res
      .status(500)
      .json({ status: "error", message: "Internal server error" });
  }
};

const GetSplashArt = async (
  req: Request<object, SpriteBody>,
  res: Response<SpriteBody>,
) => {
  const token = req.token;
  if (!token) {
    return res.json({ status: "error", message: "Token is invalid" });
  }
  try {
    const userObj = await userV2.findByToken(token);
    if (!userObj) {
      return res.json({ status: "error", message: "Token is invalid" });
    }

    if (!userObj.currentSplashSkinId) {
      return res.json({
        status: "error",
        message: "No current splash art set for this user",
      });
    }

    // Fetch the splash art from the database
    const currentSplashSkinId = userObj.currentSplashSkinId;

    const skinData = await skin.findById(currentSplashSkinId);
    if (!skinData) {
      return res.json({
        status: "error",
        message: "Splash art not found for this user",
      });
    }

    const imageName = `${skinData.champion.championKey}_${skinData.key}.webp`;

    const cachedData = cache.checkCache(imageName)
      ? cache.getCache(imageName)
      : undefined;
    const cachedTtl = cache.getTtl(imageName);
    if (typeof cachedData === "string" && cachedTtl !== undefined) {
      res.set("X-CACHE", "HIT");
      res.set("X-CACHE-REMAINING", new Date(cachedTtl).toISOString());
      return res.json({
        status: "success",
        result: cachedData,
      });
    }

    const imagePath = path.join(
      __dirname,
      "../images/champions/splash",
      imageName,
    );

    const file = await fsp.readFile(imagePath);
    if (!file) {
      logger.error({ imageName }, "Splash image is missing");
      return res.status(404).json({
        status: "error",
        message: "File not found",
      });
    }

    const base64 = file.toString("base64");
    cache.saveCache(imageName, base64);
    cache.changeTTL(imageName, 3600 * 6);

    return res.json({
      status: "success",
      result: base64,
    });
  } catch (error) {
    logger.error({ err: error }, "Error in GetSplashArt");
    return res
      .status(500)
      .json({ status: "error", message: "Internal server error" });
  }
};

const GuessAbility = async (
  req: Request<object, AbilityGuessBody, GuessRequestBody>,
  res: Response<AbilityGuessBody>,
) => {
  try {
    const { guess } = req.body ?? {};
    if (!guess) {
      return res.json({ status: "error", message: "Guess is required" });
    }

    const token = req.token;
    if (!token) {
      return res.json({ status: "error", message: "Token is invalid" });
    }
    const userObj = await userV2.findByToken(token);
    if (!userObj) {
      return res.json({ status: "error", message: "Token is invalid" });
    }

    // Get the correct ability
    if (userObj.currentAbilityId === null) {
      throw new Error("User has no current ability");
    }
    const correctAbility = await ability.findById(userObj.currentAbilityId);
    if (!correctAbility) {
      return res.json({ status: "error", message: "Token is invalid" });
    }

    const guessedChampion = await championV2.findByName(guess);

    if (!guessedChampion) {
      return res.json({
        status: "error",
        message: "Nothing found with that champion name",
      });
    }

    // Increment guess count in Redis
    const guessCountKey = GuessCountKeys.ability(userObj.id);
    await redisCache.increment(guessCountKey);
    const correctAbilityName = requireField(
      correctAbility.champion.name,
      "champion name",
    );
    const isCorrectGuess =
      guess.toLowerCase() === correctAbilityName.toLowerCase();
    logger.debug(
      {
        game: "ability",
        userId: userObj.id,
        guess,
        guessId: guessedChampion.id,
        target: correctAbilityName,
        targetId: correctAbility.id,
        ability: correctAbility.name,
        abilityKey: correctAbility.key,
        correct: isCorrectGuess,
      },
      "Guess evaluated",
    );

    await gameTracking.recordGuess({
      userId: userObj.id,
      gameType: gameTracking.GameTypes.ability,
      targetId: correctAbility.id,
      guessId: guessedChampion.id,
      isCorrect: isCorrectGuess,
    });

    if (!isCorrectGuess) {
      // Get current guess count to return to frontend
      const currentGuessCount = await redisCache.getGuessCount(guessCountKey);

      return res.json({
        status: "success",
        correctGuess: false,
        name: guessedChampion.name,
        championKey: guessedChampion.championKey,
        guessCount: currentGuessCount,
      });
    }

    // ===== Correct guess =====
    // Get guess count from Redis and save to database
    const guessCount = await redisCache.getGuessCount(guessCountKey);

    // Get all ability IDs
    const allIds = await ability.findAllIds();
    const solvedIds = await userV2.getSolvedAbilityIds(userObj.id);

    // Add the just-solved ability if not already present
    if (!solvedIds.includes(correctAbility.id)) {
      await userV2.addSolvedAbility(userObj.id, correctAbility.id, guessCount);
      solvedIds.push(correctAbility.id);
    }

    // Delete the guess count from Redis after saving to database
    await redisCache.delete(guessCountKey);

    // Prestige logic
    let prestige = userObj.prestige;
    let solved = solvedIds;
    if (solved.length >= allIds.length) {
      await userV2.clearSolvedAbilities(userObj.id);
      solved = [];
      prestige += 1;
    }

    // Pick a new ability not yet solved
    const unsolvedIds = allIds.filter((id) => !solved.includes(id));
    const newAbilityId =
      unsolvedIds[Math.floor(Math.random() * unsolvedIds.length)];
    if (newAbilityId === undefined) {
      throw new Error("No unsolved ability available");
    }

    // Update user
    await userV2.updateById(userObj.id, {
      currentAbilityId: newAbilityId,
      prestige,
      score: { increment: 1 },
    });
    await gameTracking.startRound({
      userId: userObj.id,
      gameType: gameTracking.GameTypes.ability,
      targetId: newAbilityId,
    });

    cache.deleteCache("/user:" + token);

    return res.json({
      status: "success",
      correctGuess: true,
      abilityName: correctAbility.name,
      name: correctAbility.champion.name,
      championKey: correctAbility.champion.championKey,
      guessCount: guessCount,
    });
  } catch (error) {
    logger.error({ err: error }, "Error in GuessAbility");
    return res
      .status(500)
      .json({ status: "error", message: "Internal server error" });
  }
};

const GetAbilitySprite = async (
  req: Request<object, SpriteBody>,
  res: Response<SpriteBody>,
) => {
  const token = req.token;
  if (!token) {
    return res.json({ status: "error", message: "Token is invalid" });
  }
  try {
    let userObj = await userV2.findByToken(token);
    if (!userObj) {
      return res.json({ status: "error", message: "Token is invalid" });
    }

    if (!userObj.currentAbilityId) {
      // No current ability set for this user
      // Set ability to a random one if not set
      const abilityIds = await ability.findAllIds();
      const randomAbilityId =
        abilityIds[Math.floor(Math.random() * abilityIds.length)];
      if (randomAbilityId === undefined) {
        throw new Error("No abilities available");
      }

      userObj = await userV2.updateById(userObj.id, {
        currentAbilityId: randomAbilityId,
      });
      await gameTracking.startRound({
        userId: userObj.id,
        gameType: gameTracking.GameTypes.ability,
        targetId: randomAbilityId,
      });
    }

    if (userObj.currentAbilityId === null) {
      throw new Error("User has no current ability");
    }
    const abilityData = await ability.findById(userObj.currentAbilityId);
    if (!abilityData) {
      return res.json({
        status: "error",
        message: "Ability not found for this user",
      });
    }

    // Compose image filename, e.g. championKey_abilityKey.webp
    const imageName = `${abilityData.champion.championKey}_${abilityData.key}.webp`;

    const cachedData = cache.checkCache(imageName)
      ? cache.getCache(imageName)
      : undefined;
    const cachedTtl = cache.getTtl(imageName);
    if (typeof cachedData === "string" && cachedTtl !== undefined) {
      res.set("X-CACHE", "HIT");
      res.set("X-CACHE-REMAINING", new Date(cachedTtl).toISOString());
      return res.json({
        status: "success",
        result: cachedData,
      });
    }

    const imagePath = path.join(
      __dirname,
      "../images/champions/abilities",
      imageName,
    );

    const file = await fsp.readFile(imagePath);
    if (!file) {
      logger.error({ imageName }, "Ability sprite is missing");
      return res.status(404).json({
        status: "error",
        message: "File not found",
      });
    }

    const base64 = file.toString("base64");
    cache.saveCache(imageName, base64);
    cache.changeTTL(imageName, 3600 * 6);

    return res.json({
      status: "success",
      result: base64,
    });
  } catch (error) {
    logger.error({ err: error }, "Error in GetAbilitySprite");
    return res
      .status(500)
      .json({ status: "error", message: "Internal server error" });
  }
};

const GetSplashClueForChampionGame = async (
  req: Request<object, ClueBody>,
  res: Response<ClueBody>,
) => {
  const token = req.token;
  if (!token) {
    return res.json({ status: "error", message: "Token is invalid" });
  }
  try {
    const userObj = await userV2.findByToken(token);
    if (!userObj) {
      return res.json({ status: "error", message: "Token is invalid" });
    }

    // Get guess count from Redis
    const guessCountKey = GuessCountKeys.champion(userObj.id);
    const guessCount = await redisCache.getGuessCount(guessCountKey);

    if (guessCount < clueConfig.champion.splashClueThreshold) {
      return res.json({
        status: "success",
        clue: null,
        message: "Not enough guesses to unlock clue",
      });
    }

    // Get the current champion for this user
    const currentChampion = await championV2.findById(userObj.currentChampion);
    if (!currentChampion) {
      return res.json({ status: "error", message: "Champion not found" });
    }

    // Get skin data to determine available splash arts
    const skins = await skin.findByChampionId(currentChampion.id);
    if (skins.length === 0) {
      return res.json({
        status: "error",
        message: "No skins found for this champion",
      });
    }

    // Omit default skin (id='0') from clue splashes
    const clueSkins = skins.filter((s) => s.key !== "0");

    // Or if no other skins, use default
    const skinToUse = clueSkins[0] ?? skins.find((s) => s.key === "0");
    if (!skinToUse) {
      throw new Error("No default skin");
    }

    // Use splash art with id 0 (first splash art)
    const splashId = skinToUse.key;
    const imageName = `${currentChampion.championKey}_${splashId}.webp`;
    const imageKey = `clue_skin_${imageName}`;

    // Check if clue image is cached
    const cachedData = cache.checkCache(imageKey)
      ? cache.getCache(imageKey)
      : undefined;
    const cachedTtl = cache.getTtl(imageKey);
    if (typeof cachedData === "string" && cachedTtl !== undefined) {
      res.set("X-CACHE", "HIT");
      res.set("X-CACHE-REMAINING", new Date(cachedTtl).toISOString());
      return res.json({
        status: "success",
        clue: {
          type: "splash_art",
          data: cachedData,
        },
      });
    }

    // Read the original image
    const imagePath = path.join(
      __dirname,
      "../images/champions/splash",
      imageName,
    );

    try {
      const image = sharp(imagePath);
      const metadata = await image.metadata();

      const { width, height } = metadata;
      if (width === undefined || height === undefined) {
        throw new Error(`No dimensions for ${imageName}`);
      }

      const cropWidth = Math.floor(width * 0.5);
      const cropHeight = Math.floor(height * 0.5);

      const left = Math.floor((width - cropWidth) / 2);
      const top = Math.floor((height - cropHeight) / 2);

      const imageBuffer = await image
        .extract({
          left,
          top,
          width: cropWidth,
          height: cropHeight,
        })
        .toBuffer();

      const base64 = imageBuffer.toString("base64");

      cache.saveCache(imageKey, base64);
      cache.changeTTL(imageKey, 3600 * 12);

      res.set("X-CACHE", "MISS");
      return res.json({
        status: "success",
        clue: {
          type: "splash_art",
          data: base64,
        },
      });
    } catch (error) {
      logger.error({ err: error, imageName }, "Error processing image");
      return res.status(404).json({
        status: "error",
        message: "Splash art not found",
      });
    }
  } catch (error) {
    logger.error({ err: error }, "Error in GetChampionClue");
    return res
      .status(500)
      .json({ status: "error", message: "Internal server error" });
  }
};

const GetAbilityClueForChampionGame = async (
  req: Request<object, ClueBody>,
  res: Response<ClueBody>,
) => {
  const token = req.token;
  if (!token) {
    return res.json({ status: "error", message: "Token is invalid" });
  }
  try {
    const userObj = await userV2.findByToken(token);
    if (!userObj) {
      return res.json({ status: "error", message: "Token is invalid" });
    }

    // Get guess count from Redis
    const guessCountKey = GuessCountKeys.champion(userObj.id);
    const guessCount = await redisCache.getGuessCount(guessCountKey);

    // Ability clue unlocks at threshold defined in config (easier than splash)
    if (guessCount < clueConfig.champion.abilityClueThreshold) {
      return res.json({
        status: "success",
        clue: null,
        message: "Not enough guesses to unlock clue",
      });
    }

    // Get the current champion for this user
    const currentChampion = await championV2.findById(userObj.currentChampion);
    if (!currentChampion) {
      return res.json({ status: "error", message: "Champion not found" });
    }

    // Get all abilities for this champion
    const abilities = await ability.findByChampionId(currentChampion.id);
    if (abilities.length === 0) {
      return res.json({
        status: "error",
        message: "No abilities found for this champion",
      });
    }

    // Make it somewhat different on what the key will be each day
    // Use week day to pick ability

    // Get current day of week (0-6)
    const dayOfWeek = new Date().getDay();
    // Mon = 1 -> Q, Tue = 2 -> W, Wed = 3 -> E, Thu = 4 -> R, Fri = 5 -> Q, Sat = 6 -> W, Sun = 0 -> E

    // Map day of week to ability key
    const dayToAbilityKey: Record<number, string> = {
      1: "Q",
      2: "W",
      3: "E",
      4: "R",
      5: "Q",
      6: "W",
      0: "E",
    };
    const abilityToUse =
      abilities.find((ab) => ab.key === dayToAbilityKey[dayOfWeek]) ??
      abilities[0];
    if (!abilityToUse) {
      throw new Error("No ability");
    }
    const imageName = `${currentChampion.championKey}_${abilityToUse.key}.webp`;
    const imageKey = `clue_ability_${imageName}`;

    // Check if image is cached
    const cachedData = cache.checkCache(imageKey)
      ? cache.getCache(imageKey)
      : undefined;
    const cachedTtl = cache.getTtl(imageKey);
    if (typeof cachedData === "string" && cachedTtl !== undefined) {
      res.set("X-CACHE", "HIT");
      res.set("X-CACHE-REMAINING", new Date(cachedTtl).toISOString());
      return res.json({
        status: "success",
        clue: {
          type: "ability",
          data: cachedData,
        },
      });
    }

    // Read the original image
    const imagePath = path.join(
      __dirname,
      "../images/champions/abilities",
      imageName,
    );

    try {
      const image = sharp(imagePath);
      const imageBuffer = await image.toBuffer();

      const base64 = imageBuffer.toString("base64");

      cache.saveCache(imageKey, base64);
      cache.changeTTL(imageKey, 3600 * 12);

      res.set("X-CACHE", "MISS");
      return res.json({
        status: "success",
        clue: {
          type: "ability",
          data: base64,
        },
      });
    } catch (error) {
      logger.error({ err: error, imageName }, "Error processing image");
      return res.status(404).json({
        status: "error",
        message: "Ability image not found",
      });
    }
  } catch (error) {
    logger.error({ err: error }, "Error in GetAbilityClue");
    return res
      .status(500)
      .json({ status: "error", message: "Internal server error" });
  }
};

const GetAbilityClueForSplashGame = async (
  req: Request<object, ClueBody>,
  res: Response<ClueBody>,
) => {
  const token = req.token;
  if (!token) {
    return res.json({ status: "error", message: "Token is invalid" });
  }
  try {
    const userObj = await userV2.findByToken(token);
    if (!userObj) {
      return res.json({ status: "error", message: "Token is invalid" });
    }

    // Get guess count from Redis for splash game
    const guessCountKey = GuessCountKeys.splash(userObj.id);
    const guessCount = await redisCache.getGuessCount(guessCountKey);

    // Ability clue for splash game unlocks at threshold defined in config
    if (guessCount < clueConfig.splash.abilityClueThreshold) {
      return res.json({
        status: "success",
        clue: null,
        message: "Not enough guesses to unlock clue",
      });
    }

    // Get the current splash skin for this user
    const currentSplashSkinId = userObj.currentSplashSkinId;
    if (!currentSplashSkinId) {
      return res.json({
        status: "error",
        message: "No current splash art set for this user",
      });
    }

    const skinData = await skin.findById(currentSplashSkinId);
    if (!skinData) {
      return res.json({
        status: "error",
        message: "Splash art not found for this user",
      });
    }

    // Get abilities for this champion
    const abilities = await ability.findByChampionId(skinData.champion.id);
    if (abilities.length === 0) {
      return res.json({
        status: "error",
        message: "No abilities found for this champion",
      });
    }

    // Make it somewhat different on what the key will be each day
    // Use week day to pick ability

    // Get current day of week (0-6)
    const dayOfWeek = new Date().getDay();
    // Mon = 1 -> Q, Tue = 2 -> W, Wed = 3 -> E, Thu = 4 -> R, Fri = 5 -> Q, Sat = 6 -> W, Sun = 0 -> E

    // Map day of week to ability key
    const dayToAbilityKey: Record<number, string> = {
      1: "Q",
      2: "W",
      3: "E",
      4: "R",
      5: "Q",
      6: "W",
      0: "E",
    };
    const abilityToUse =
      abilities.find((ab) => ab.key === dayToAbilityKey[dayOfWeek]) ??
      abilities[0];
    if (!abilityToUse) {
      throw new Error("No ability");
    }

    const imageName = `${skinData.champion.championKey}_${abilityToUse.key}.webp`;
    const imageKey = `clue_ability_${imageName}`;

    // Check if cropped image is cached
    const cachedData = cache.checkCache(imageKey)
      ? cache.getCache(imageKey)
      : undefined;
    const cachedTtl = cache.getTtl(imageKey);
    if (typeof cachedData === "string" && cachedTtl !== undefined) {
      res.set("X-CACHE", "HIT");
      res.set("X-CACHE-REMAINING", new Date(cachedTtl).toISOString());
      return res.json({
        status: "success",
        clue: {
          type: "ability",
          data: cachedData,
        },
      });
    }

    // Read the original image
    const imagePath = path.join(
      __dirname,
      "../images/champions/abilities",
      imageName,
    );

    try {
      const image = sharp(imagePath);

      const imageBuffer = await image.toBuffer();

      const base64 = imageBuffer.toString("base64");

      cache.saveCache(imageKey, base64);
      cache.changeTTL(imageKey, 3600 * 12);

      res.set("X-CACHE", "MISS");
      return res.json({
        status: "success",
        clue: {
          type: "ability",
          data: base64,
        },
      });
    } catch (error) {
      logger.error({ err: error, imageName }, "Error processing image");
      return res.status(404).json({
        status: "error",
        message: "Ability image not found",
      });
    }
  } catch (error) {
    logger.error({ err: error }, "Error in GetSplashGameClue");
    return res
      .status(500)
      .json({ status: "error", message: "Internal server error" });
  }
};

const GetSplashClueForAbilityGame = async (
  req: Request<object, ClueBody>,
  res: Response<ClueBody>,
) => {
  const token = req.token;
  if (!token) {
    return res.json({ status: "error", message: "Token is invalid" });
  }
  try {
    const userObj = await userV2.findByToken(token);
    if (!userObj) {
      return res.json({ status: "error", message: "Token is invalid" });
    }

    // Get guess count from Redis for ability game
    const guessCountKey = GuessCountKeys.ability(userObj.id);
    const guessCount = await redisCache.getGuessCount(guessCountKey);

    // Splash clue for ability game unlocks at threshold defined in config
    if (guessCount < clueConfig.ability.splashClueThreshold) {
      return res.json({
        status: "success",
        clue: null,
        message: "Not enough guesses to unlock clue",
      });
    }

    // Get the current ability for this user
    const currentAbilityId = userObj.currentAbilityId;
    if (!currentAbilityId) {
      return res.json({
        status: "error",
        message: "No current ability set for this user",
      });
    }

    const abilityData = await ability.findById(currentAbilityId);
    if (!abilityData) {
      return res.json({
        status: "error",
        message: "Ability not found for this user",
      });
    }

    // Get skin data to determine available splash arts
    const skins = await skin.findByChampionId(abilityData.champion.id);
    if (skins.length === 0) {
      return res.json({
        status: "error",
        message: "No skins found for this champion",
      });
    }

    // Omit default skin (id='0') from clue splashes
    const clueSkins = skins.filter((s) => s.key !== "0");

    // Or if no other skins, use default
    const skinToUse = clueSkins[0] ?? skins.find((s) => s.key === "0");
    if (!skinToUse) {
      throw new Error("No default skin");
    }

    const splashId = skinToUse.key;
    const imageName = `${abilityData.champion.championKey}_${splashId}.webp`;
    const imageKey = `clue_skin_${imageName}`;

    // Check if cropped image is cached
    const cachedData = cache.checkCache(imageKey)
      ? cache.getCache(imageKey)
      : undefined;
    const cachedTtl = cache.getTtl(imageKey);
    if (typeof cachedData === "string" && cachedTtl !== undefined) {
      res.set("X-CACHE", "HIT");
      res.set("X-CACHE-REMAINING", new Date(cachedTtl).toISOString());
      return res.json({
        status: "success",
        clue: {
          type: "splash_art",
          data: cachedData,
        },
      });
    }

    // Read the original image
    const imagePath = path.join(
      __dirname,
      "../images/champions/splash",
      imageName,
    );

    try {
      const image = sharp(imagePath);
      const metadata = await image.metadata();

      const { width, height } = metadata;
      if (width === undefined || height === undefined) {
        throw new Error(`No dimensions for ${imageName}`);
      }

      const cropWidth = Math.floor(width * 0.5);
      const cropHeight = Math.floor(height * 0.5);

      const left = Math.floor((width - cropWidth) / 2);
      const top = Math.floor((height - cropHeight) / 2);

      const imageBuffer = await image
        .extract({
          left,
          top,
          width: cropWidth,
          height: cropHeight,
        })
        .toBuffer();

      const base64 = imageBuffer.toString("base64");

      cache.saveCache(imageKey, base64);
      cache.changeTTL(imageKey, 3600 * 12);

      res.set("X-CACHE", "MISS");
      return res.json({
        status: "success",
        clue: {
          type: "splash_art",
          data: base64,
        },
      });
    } catch (error) {
      logger.error({ err: error, imageName }, "Error processing image");
      return res.status(404).json({
        status: "error",
        message: "Splash art not found",
      });
    }
  } catch (error) {
    logger.error({ err: error }, "Error in GetAbilityGameClue");
    return res
      .status(500)
      .json({ status: "error", message: "Internal server error" });
  }
};

const GetClueConfig = async (
  _req: Request<object, ClueConfigBody>,
  res: Response<ClueConfigBody>,
) => {
  try {
    return res.json({
      status: "success",
      config: {
        clue: clueConfig,
      },
    });
  } catch (error) {
    logger.error({ err: error }, "Error in GetClueConfig");
    return res
      .status(500)
      .json({ status: "error", message: "Internal server error" });
  }
};

export {
  GetAllChampions,
  Guess,
  GuessSplash,
  GetSplashArt,
  GuessAbility,
  GetAbilitySprite,
  GetClueConfig,
  GetSplashClueForChampionGame,
  GetAbilityClueForChampionGame,
  GetAbilityClueForSplashGame,
  GetSplashClueForAbilityGame,
};
