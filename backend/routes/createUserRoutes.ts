import express from "express";
import * as userController from "../controllers/userController";
import { validateBody } from "../middleware/validateBody";
import { createUserBodySchema } from "../schemas/nickname";

const router = express.Router();

router.post(
  "/user",
  validateBody(createUserBodySchema),
  userController.createUser,
);

export default router;
