import express from "express";
import * as userController from "../controllers/userController";
import { authUser } from "../middleware/authUser";
import { validateBody } from "../middleware/validateBody";
import { changeNicknameBodySchema } from "../schemas/nickname";

const router = express.Router();

router.get("/user", userController.CheckToken);

router.put(
  "/user/nickname",
  validateBody(changeNicknameBodySchema),
  userController.ChangeNickname,
);
router.put("/user/country", userController.ChangeCountry);
router.put("/user/champion", authUser, userController.ChangeChampionGuess);
router.put("/user/splash", authUser, userController.ChangeSplashGuess);
router.put("/user/item", authUser, userController.ChangeItemGuess);
router.put("/user/oldItem", authUser, userController.ChangeOldItemGuess);
router.put("/user/ability", authUser, userController.ChangeAbilityGuess);

router.delete("/user", userController.DeleteUser);

export default router;
