import express from "express";
import * as catalogController from "../controllers/catalogController";
import * as clueController from "../controllers/clueController";

const router = express.Router();

router.get("/champions", catalogController.getChampions);
router.get("/items", catalogController.getItems);
router.get("/oldItems", catalogController.getOldItems);
router.get("/config", clueController.getClueConfig);

export default router;
