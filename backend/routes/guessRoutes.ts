import express from "express";
import * as championController from "../controllers/championController";
import * as itemController from "../controllers/itemController";
import * as oldItemController from "../controllers/oldItemController";
import { authUser } from "../middleware/authUser";

const router = express.Router();

router.post("/guess", championController.Guess);
router.get(
  "/clue/champion/splash",
  championController.GetSplashClueForChampionGame
);
router.get(
  "/clue/champion/ability",
  championController.GetAbilityClueForChampionGame
);
router.post("/splash", championController.GuessSplash);
router.get(
  "/clue/splash/ability",
  championController.GetAbilityClueForSplashGame
);

router.post("/item", authUser, itemController.GuessItem);
router.get("/item", itemController.GetItemSprite);

router.post("/oldItem", authUser, oldItemController.GuessItem);
router.get("/oldItem", oldItemController.GetItemSprite);

router.get("/splash", championController.GetSplashArt);

router.post("/ability", championController.GuessAbility);
router.get("/ability", championController.GetAbilitySprite);
router.get(
  "/clue/ability/splash",
  championController.GetSplashClueForAbilityGame
);

export default router;
