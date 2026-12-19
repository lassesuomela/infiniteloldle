import express from "express";
import * as clueController from "../controllers/clueController";
import * as guessController from "../controllers/guessController";
import * as spriteController from "../controllers/spriteController";
import { authUser } from "../middleware/authUser";
import { validateBody } from "../middleware/validateBody";
import { guessBodySchema } from "../schemas/guess";

const router = express.Router();
const validateGuess = validateBody(guessBodySchema);

router.post("/guess", authUser, validateGuess, guessController.guessChampion);
router.get(
  "/clue/champion/splash",
  authUser,
  clueController.getChampionSplashClue,
);
router.get(
  "/clue/champion/ability",
  authUser,
  clueController.getChampionAbilityClue,
);
router.post("/splash", authUser, validateGuess, guessController.guessSplash);
router.get(
  "/clue/splash/ability",
  authUser,
  clueController.getSplashAbilityClue,
);

router.post("/item", authUser, validateGuess, guessController.guessItem);
router.get("/item", spriteController.getItem);

router.post("/oldItem", authUser, validateGuess, guessController.guessOldItem);
router.get("/oldItem", spriteController.getOldItem);

router.get("/splash", authUser, spriteController.getSplash);

router.post("/ability", authUser, validateGuess, guessController.guessAbility);
router.get("/ability", authUser, spriteController.getAbility);
router.get(
  "/clue/ability/splash",
  authUser,
  clueController.getAbilitySplashClue,
);

export default router;
