import express from "express";
import * as scoreboardController from "../controllers/scoreboardController";

const router = express.Router();


router.get("/scoreboard", scoreboardController.TopAllTime);

export default router;
