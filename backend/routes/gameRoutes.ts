import express from "express";
import * as championController from "../controllers/championController";
import * as itemController from "../controllers/itemController";
import * as oldItemController from "../controllers/oldItemController";

const router = express.Router();


router.get("/champions", championController.GetAllChampions);
router.get("/items", itemController.GetAllItems);
router.get("/oldItems", oldItemController.GetAllItems);
router.get("/config", championController.GetClueConfig);

export default router;
