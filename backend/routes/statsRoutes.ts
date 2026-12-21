import express from "express";
import * as statsController from "../controllers/statsController";

const router = express.Router();

router.get("/stats", statsController.getStatistics);
router.get("/stats/versus", statsController.getVersusStatistics);

export default router;
