import express from "express";
import * as rerollController from "../controllers/rerollController";
import * as userController from "../controllers/userController";
import { authUser } from "../middleware/authUser";
import { validateBody } from "../middleware/validateBody";
import { changeNicknameBodySchema } from "../schemas/nickname";

const router = express.Router();

router.get("/user", userController.getUser);

router.put(
  "/user/nickname",
  validateBody(changeNicknameBodySchema),
  userController.updateNickname,
);
router.put("/user/country", userController.updateCountry);
router.put("/user/champion", authUser, rerollController.rerollChampion);
router.put("/user/splash", authUser, rerollController.rerollSplash);
router.put("/user/item", authUser, rerollController.rerollItem);
router.put("/user/oldItem", authUser, rerollController.rerollOldItem);
router.put("/user/ability", authUser, rerollController.rerollAbility);

router.delete("/user", userController.deleteUser);

export default router;
