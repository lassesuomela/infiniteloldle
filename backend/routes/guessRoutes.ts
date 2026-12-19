import express from "express";
import * as championController from "../controllers/championController";
import * as itemController from "../controllers/itemController";
import * as oldItemController from "../controllers/oldItemController";
import { authUser } from "../middleware/authUser";
import { validateBody } from "../middleware/validateBody";
import { guessBodySchema } from "../schemas/guess";

const router = express.Router();
const validateGuess = validateBody(guessBodySchema);

router.post("/guess", authUser, validateGuess, championController.Guess);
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
router.post("/splash", authUser, validateGuess, championController.GuessSplash);
router.get(
  "/clue/splash/ability",
  authUser,
  championController.GetAbilityClueForSplashGame,
);

router.post("/item", authUser, validateGuess, itemController.GuessItem);
router.get("/item", itemController.GetItemSprite);

router.post("/oldItem", authUser, validateGuess, oldItemController.GuessItem);
router.get("/oldItem", oldItemController.GetItemSprite);

router.get("/splash", authUser, championController.GetSplashArt);

router.post(
  "/ability",
  authUser,
  validateGuess,
  championController.GuessAbility,
);
router.get("/ability", authUser, championController.GetAbilitySprite);
router.get(
  "/clue/ability/splash",
  authUser,
  championController.GetSplashClueForAbilityGame,
);

export default router;
