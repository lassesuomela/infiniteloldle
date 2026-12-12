import express from "express";
import * as statsController from "../controllers/statsController";

const router = express.Router();


router.get("/stats", statsController.GetAll);

export default router;
