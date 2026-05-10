import { Router, type IRouter } from "express";
import healthRouter from "./health";
import dnaRouter from "./dna";

const router: IRouter = Router();

router.use(healthRouter);
router.use(dnaRouter);

export default router;
