import express from "express";
import * as userController from "../controllers/userController";

const router = express.Router();

router.post("/user", userController.Create);

export default router;
