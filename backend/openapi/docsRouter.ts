import express from "express";
import swaggerUi from "swagger-ui-express";
import { openApiDocument } from "./document";

const router = express.Router();

router.get("/openapi.json", (_req, res) => {
  res.json(openApiDocument);
});
router.use(
  "/",
  swaggerUi.serve,
  swaggerUi.setup(openApiDocument, {
    customSiteTitle: "Infiniteloldle API docs",
    swaggerOptions: { persistAuthorization: true },
  }),
);

export default router;
