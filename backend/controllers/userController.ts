import type { Request, Response } from "express";
import * as user from "../models/userModel";
import * as champion from "../models/championModel";
import * as item from "../models/itemModel";
import * as oldItem from "../models/oldItemModel";
import crypto from "crypto";
import * as cache from "../middleware/cache";
import redisCache from "../cache/cache";
import { GuessCountKeys } from "../helpers/redisKeys";
import * as userV2 from "../models/v2/user";
import * as championV2 from "../models/v2/champion";
import * as itemV2 from "../models/v2/item";
import * as oldItemV2 from "../models/v2/oldItem";
import * as skin from "../models/v2/skin";
import * as ability from "../models/v2/ability";
import * as gameTracking from "../models/v2/gameTracking";
import { logger } from "../configs/logger";
import type { ApiErrorBody, ApiSuccessBody } from "../types/api";

type NicknameRequestBody = { nickname?: unknown } | undefined;
type CreateBody = ApiErrorBody | ApiSuccessBody<{ token: string }>;
type CheckTokenBody =
  ApiErrorBody | ApiSuccessBody<{ message: string; player: unknown }>;
type MessageBody = ApiErrorBody | ApiSuccessBody<{ message: string }>;

// null is rejected too: JSON can carry it, and mysql2 would otherwise get a non-string.
const isNicknameInput = (value: unknown): value is string | undefined =>
  value === undefined || typeof value === "string";

const INVALID_NICKNAME_BODY: ApiErrorBody = {
  status: "error",
  message: "Nickname must be a string",
};

const GetNickname = (nick: string | undefined): string => {
  let nickname = nick ? nick.trim() : "";
  if (nick && nick.length > 30) {
    nickname = nick.substring(0, 30);
  }

  if (!nick) {
    const randomStr = Math.random().toString(36).slice(-5).toUpperCase();
    nickname = `Teemo#${randomStr}`;
  }

  return nickname;
};

const Create = (
  req: Request<object, CreateBody, NicknameRequestBody>,
  res: Response<CreateBody>,
): void => {
  const rawNickname = (req.body ?? {}).nickname;
  if (!isNicknameInput(rawNickname)) {
    return void res.status(400).json(INVALID_NICKNAME_BODY);
  }

  crypto.randomBytes(46, (err, tokenBuffer) => {
    if (err) {
      logger.error({ err }, "Error on token creation");
      return void res.json({
        status: "error",
        message: "Error on token creation",
      });
    }

    const token = tokenBuffer.toString("base64");

    const nickname = GetNickname(rawNickname);

    const country = req.get("cf-ipcountry");

    champion.getAllIds((err, data) => {
      if (err) {
        logger.error({ err }, "Error on fetching champion ids");
        return void res.json({
          status: "error",
          message: "Error on fetching champion ids",
        });
      }

      const random = Math.floor(Math.random() * data.length);

      const currentChampion = data[random];

      const randomSplash = Math.floor(Math.random() * data.length);

      const currentSplashChampion = data[randomSplash];

      if (!currentChampion || !currentSplashChampion) {
        return void res.status(500).json({
          status: "error",
          message: "Error on creating user",
        });
      }

      item.getAllIds(async (err, itemData) => {
        if (err) {
          logger.error({ err }, "Error on fetching item ids");
          return void res.json({
            status: "error",
            message: "Error on fetching item ids",
          });
        }

        const randomItemIdx = Math.floor(Math.random() * itemData.length);

        const currentItemId = itemData[randomItemIdx];

        if (!currentItemId) {
          return void res.status(500).json({
            status: "error",
            message: "Error on fetching item ids",
          });
        }

        try {
          const skins = await skin.findByChampionId(
            currentSplashChampion["id"],
          );

          if (skins.length === 0) {
            logger.error(
              { championId: currentSplashChampion["id"] },
              "No skins found for champion",
            );
            return void res.json({
              status: "error",
              message: "No skins found for this champion",
            });
          }

          const randomSkinIndex = Math.floor(Math.random() * skins.length);
          const randomSkin = skins[randomSkinIndex];
          if (!randomSkin) {
            throw new Error("No skin selected");
          }

          oldItem.getAllIds(async (err, oldItemData) => {
            if (err) {
              logger.error({ err }, "Error on fetching old item ids");
              return void res.json({
                status: "error",
                message: "Error on fetching old item ids",
              });
            }

            const randomOldItemIdx = Math.floor(
              Math.random() * oldItemData.length,
            );

            const currentOldItemId = oldItemData[randomOldItemIdx];

            const abilityIds = await ability.findAllIds();
            const randomAbilityId =
              abilityIds[Math.floor(Math.random() * abilityIds.length)];

            if (!currentOldItemId) {
              return void res.status(500).json({
                status: "error",
                message: "Error on creating user",
              });
            }

            const userData = {
              nickname: nickname,
              token: token,
              currentChampion: currentChampion["id"],
              timestamp: new Date().toLocaleDateString("en"),
              country: country,
              currentItemId: currentItemId["itemId"],
              currentOldItemId: currentOldItemId["id"],
              currentSplashSkinId: randomSkin.id,
              currentAbilityId: randomAbilityId,
            };

            await userV2.create(userData);

            res.json({ status: "success", token: token });
          });
        } catch (error) {
          logger.error({ err: error }, "Error on creating user");
          return void res.status(500).json({
            status: "error",
            message: "Error on creating user",
          });
        }
      });
    });
  });
};

const CheckToken = (
  req: Request<object, CheckTokenBody>,
  res: Response<CheckTokenBody>,
): void => {
  const token = req.token;
  if (!token) {
    return void res.json({ status: "error", message: "Token is not valid" });
  }

  const key = req.path + ":" + token;

  if (cache.checkCache(key)) {
    res.set("X-CACHE", "HIT");
    res.set(
      "X-CACHE-REMAINING",
      new Date(cache.getTtl(key) ?? 0).toISOString(),
    );
    return void res.json(cache.getCache(key) as CheckTokenBody);
  }

  user.fetchByTokenForUserDataAPI(token, (err, result) => {
    const player = result?.[0]?.[0];
    if (result && player) {
      player["user_rank"] = result[1]?.[0] ? result[1][0]["user_rank"] : "n/a";
      const response: CheckTokenBody = {
        status: "success",
        message: "Token is valid",
        player,
      };

      cache.saveCache(key, response);
      cache.changeTTL(key, 30);
      res.set("X-CACHE", "MISS");

      res.json(response);
    } else {
      if (err?.errno === -111) {
        return void res
          .status(500)
          .json({ status: "error", message: "Error on fetching user" });
      } else if (!err && !result) {
        res.json({ status: "error", message: "Token is not valid" });
      } else {
        logger.error({ err }, "Error on fetching user");
        return void res.status(500).json({
          status: "error",
          message: "Error on fetching user",
        });
      }
    }
  });
};

const ChangeCountry = (
  req: Request<object, MessageBody>,
  res: Response<MessageBody>,
): void => {
  const token = req.token;
  if (!token) {
    return void res.json({
      status: "error",
      message: "No user was found with that token",
    });
  }

  const country = req.get("cf-ipcountry");

  const data = {
    country: country,
    token: token,
  };

  user.setCountry(data, (err, result) => {
    if (err) {
      logger.error({ err }, "Error on setting country");
      return void res.json({
        status: "error",
        message: "Error on setting country",
      });
    }

    if (result.affectedRows !== 0) {
      return void res.json({ status: "success", message: "Country updated" });
    } else {
      return void res.json({
        status: "error",
        message: "No user was found with that token",
      });
    }
  });
};

const ChangeNickname = (
  req: Request<object, MessageBody, NicknameRequestBody>,
  res: Response<MessageBody>,
): void => {
  const rawNickname = (req.body ?? {}).nickname;
  if (!isNicknameInput(rawNickname)) {
    return void res.status(400).json(INVALID_NICKNAME_BODY);
  }

  let nickname = rawNickname;

  if (!nickname) {
    return void res.json({ status: "error", message: "Nickname is required" });
  }

  const token = req.token;
  if (!token) {
    return void res.json({
      status: "error",
      message: "No user was found with that token",
    });
  }

  if (nickname.length > 30) {
    nickname = nickname.substring(0, 30);
  }

  const data = {
    nickname: nickname,
    token: token,
  };

  user.changeNickname(data, (err, result) => {
    if (err) {
      logger.error({ err }, "Error on changing nickname");
      return void res.json({
        status: "error",
        message: "Error on changing nickname",
      });
    }

    if (result.affectedRows !== 0) {
      return void res.json({ status: "success", message: "Nickname updated" });
    } else {
      return void res.json({
        status: "error",
        message: "No user was found with that token",
      });
    }
  });
};

const DeleteUser = (
  req: Request<object, MessageBody>,
  res: Response<MessageBody>,
): void => {
  const token = req.token;
  if (!token) {
    return void res.json({
      status: "error",
      message: "No user was found with that token",
    });
  }

  user.deleteUser(token, (err, result) => {
    if (err) {
      logger.error({ err }, "Error on deleting account");
      return void res.json({
        status: "error",
        message: "Error on deleting account",
      });
    }

    if (result.affectedRows !== 0) {
      return void res.json({ status: "success", message: "Account deleted" });
    } else {
      return void res.json({
        status: "error",
        message: "No user was found with that token",
      });
    }
  });
};

const ChangeChampionGuess = async (
  req: Request<object, MessageBody>,
  res: Response<MessageBody>,
): Promise<Response | void> => {
  try {
    const token = req.token;
    if (!token) {
      return res.json({ status: "error", message: "Token is invalid" });
    }
    const userObj = await userV2.findByToken(token);
    if (!userObj) {
      return res.json({ status: "error", message: "Token is invalid" });
    }

    const allChampionIds = await championV2.findAllIds();
    const solvedIds = await userV2.getSolvedChampionIds(userObj.id);
    const champPool = allChampionIds.filter(
      (id: number) => !solvedIds.includes(id),
    );

    const random = Math.floor(Math.random() * champPool.length);
    const newChampionId = champPool[random];
    if (newChampionId === undefined) {
      throw new Error("No unsolved target left");
    }

    await gameTracking.markCurrentRoundAsGaveUp({
      userId: userObj.id,
      gameType: gameTracking.GameTypes.champion,
    });

    await userV2.updateById(userObj.id, { currentChampion: newChampionId });
    await gameTracking.startRound({
      userId: userObj.id,
      gameType: gameTracking.GameTypes.champion,
      targetId: newChampionId,
    });

    // Reset guess count in Redis
    const guessCountKey = GuessCountKeys.champion(userObj.id);
    await redisCache.delete(guessCountKey);

    res.json({
      status: "success",
      message: "Changed guess to champion game",
    });
  } catch (err) {
    logger.error({ err }, "Error in ChangeChampionGuess");
    res.json({ status: "error", message: "Error on updating user data" });
  }
};

const ChangeSplashGuess = async (
  req: Request<object, MessageBody>,
  res: Response<MessageBody>,
): Promise<Response | void> => {
  try {
    const token = req.token;
    if (!token) {
      return res.json({ status: "error", message: "Token is invalid" });
    }
    const userObj = await userV2.findByToken(token);
    if (!userObj) {
      return res.json({ status: "error", message: "Token is invalid" });
    }

    const allChampionIds = await championV2.findAllIds();
    const solvedIds = await userV2.getSolvedSplashChampionIds(userObj.id);
    const champPool = allChampionIds.filter(
      (id: number) => !solvedIds.includes(id),
    );

    const random = Math.floor(Math.random() * champPool.length);
    const newChampionId = champPool[random];
    if (newChampionId === undefined) {
      throw new Error("No unsolved target left");
    }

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

    await gameTracking.markCurrentRoundAsGaveUp({
      userId: userObj.id,
      gameType: gameTracking.GameTypes.splash,
    });

    await userV2.updateById(userObj.id, { currentSplashSkinId: randomSkin.id });
    await gameTracking.startRound({
      userId: userObj.id,
      gameType: gameTracking.GameTypes.splash,
      targetId: newChampionId,
      targetVariantId: randomSkin.id,
    });

    // Reset guess count in Redis
    const guessCountKey = GuessCountKeys.splash(userObj.id);
    await redisCache.delete(guessCountKey);

    res.json({
      status: "success",
      message: "Changed splash guess",
    });
  } catch (err) {
    logger.error({ err }, "Error in ChangeSplashGuess");
    res.json({ status: "error", message: "Error on updating user data" });
  }
};

const ChangeItemGuess = async (
  req: Request<object, MessageBody>,
  res: Response<MessageBody>,
): Promise<Response | void> => {
  try {
    const token = req.token;
    if (!token) {
      return res.json({ status: "error", message: "Token is invalid" });
    }
    const userObj = await userV2.findByToken(token);
    if (!userObj) {
      return res.json({ status: "error", message: "Token is invalid" });
    }

    const allItemIds = await itemV2.findAllItemIds();
    const solvedIds = await userV2.getSolvedItemIds(userObj.id);
    const itemPool = allItemIds.filter((id: number) => !solvedIds.includes(id));

    const random = Math.floor(Math.random() * itemPool.length);
    const newItemId = itemPool[random];
    if (newItemId === undefined) {
      throw new Error("No unsolved target left");
    }

    await gameTracking.markCurrentRoundAsGaveUp({
      userId: userObj.id,
      gameType: gameTracking.GameTypes.item,
    });

    await userV2.updateById(userObj.id, {
      currentItemId: newItemId,
    });
    await gameTracking.startRound({
      userId: userObj.id,
      gameType: gameTracking.GameTypes.item,
      targetId: newItemId,
    });

    // Reset guess count in Redis
    const guessCountKey = GuessCountKeys.item(userObj.id);
    await redisCache.delete(guessCountKey);

    res.json({
      status: "success",
      message: "Changed item guess",
    });
  } catch (err) {
    logger.error({ err }, "Error in ChangeItemGuess");
    res.json({ status: "error", message: "Error on updating user data" });
  }
};

const ChangeOldItemGuess = async (
  req: Request<object, MessageBody>,
  res: Response<MessageBody>,
): Promise<Response | void> => {
  try {
    const token = req.token;
    if (!token) {
      return res.json({ status: "error", message: "Token is invalid" });
    }
    const userObj = await userV2.findByToken(token);
    if (!userObj) {
      return res.json({ status: "error", message: "Token is invalid" });
    }

    const allOldItemIds = await oldItemV2.findAllIds();
    const solvedIds = await userV2.getSolvedOldItemIds(userObj.id);
    const itemPool = allOldItemIds.filter(
      (id: number) => !solvedIds.includes(id),
    );

    const random = Math.floor(Math.random() * itemPool.length);
    const newOldItemId = itemPool[random];
    if (newOldItemId === undefined) {
      throw new Error("No unsolved target left");
    }

    await gameTracking.markCurrentRoundAsGaveUp({
      userId: userObj.id,
      gameType: gameTracking.GameTypes.oldItem,
    });

    await userV2.updateById(userObj.id, {
      currentOldItemId: newOldItemId,
    });
    await gameTracking.startRound({
      userId: userObj.id,
      gameType: gameTracking.GameTypes.oldItem,
      targetId: newOldItemId,
    });

    // Reset guess count in Redis
    const guessCountKey = GuessCountKeys.oldItem(userObj.id);
    await redisCache.delete(guessCountKey);

    res.json({
      status: "success",
      message: "Changed old item guess",
    });
  } catch (err) {
    logger.error({ err }, "Error in ChangeOldItemGuess");
    res.json({ status: "error", message: "Error on updating user data" });
  }
};

const ChangeAbilityGuess = async (
  req: Request<object, MessageBody>,
  res: Response<MessageBody>,
): Promise<Response | void> => {
  try {
    const token = req.token;
    if (!token) {
      return res.json({ status: "error", message: "Token is invalid" });
    }
    const userObj = await userV2.findByToken(token);
    if (!userObj) {
      return res.json({ status: "error", message: "Token is invalid" });
    }

    const allAbilityIds = await ability.findAllIds();
    const solvedIds = await userV2.getSolvedAbilityIds(userObj.id);
    const abilityPool = allAbilityIds.filter(
      (id: number) => !solvedIds.includes(id),
    );

    const random = Math.floor(Math.random() * abilityPool.length);
    const newAbilityId = abilityPool[random];
    if (newAbilityId === undefined) {
      throw new Error("No unsolved target left");
    }

    await gameTracking.markCurrentRoundAsGaveUp({
      userId: userObj.id,
      gameType: gameTracking.GameTypes.ability,
    });

    await userV2.updateById(userObj.id, {
      currentAbilityId: newAbilityId,
    });
    await gameTracking.startRound({
      userId: userObj.id,
      gameType: gameTracking.GameTypes.ability,
      targetId: newAbilityId,
    });

    // Reset guess count in Redis
    const guessCountKey = GuessCountKeys.ability(userObj.id);
    await redisCache.delete(guessCountKey);

    res.json({
      status: "success",
      message: "Changed ability guess",
    });
  } catch (err) {
    logger.error({ err }, "Error in ChangeAbilityGuess");
    res.json({ status: "error", message: "Error on updating user data" });
  }
};

export {
  Create,
  CheckToken,
  ChangeNickname,
  DeleteUser,
  ChangeCountry,
  ChangeChampionGuess,
  ChangeSplashGuess,
  ChangeItemGuess,
  ChangeOldItemGuess,
  ChangeAbilityGuess,
};
