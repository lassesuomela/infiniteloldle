import express from "express";
import * as championController from "../controllers/championController";
import * as itemController from "../controllers/itemController";
import * as oldItemController from "../controllers/oldItemController";
import { authUser } from "../middleware/authUser";

const router = express.Router();

router.post("/guess", authUser, championController.Guess);
router.get(
  "/clue/champion/splash",
  authUser,
  championController.GetSplashClueForChampionGame,
);
router.get(
  "/clue/champion/ability",
  authUser,
  championController.GetAbilityClueForChampionGame,
);
router.post("/splash", authUser, championController.GuessSplash);
router.get(
  "/clue/splash/ability",
  authUser,
  championController.GetAbilityClueForSplashGame,
);

router.post("/item", authUser, itemController.GuessItem);
router.get("/item", itemController.GetItemSprite);

router.post("/oldItem", authUser, oldItemController.GuessItem);
router.get("/oldItem", oldItemController.GetItemSprite);

router.get("/splash", authUser, championController.GetSplashArt);

router.post("/ability", authUser, championController.GuessAbility);
router.get("/ability", authUser, championController.GetAbilitySprite);
router.get(
  "/clue/ability/splash",
  authUser,
  championController.GetSplashClueForAbilityGame,
);

export default router;
