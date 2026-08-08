import { Router, type IRouter } from "express";
import healthRouter from "./health";
import storageRouter from "./storage";
import videosRouter from "./videos";
import formTemplatesRouter from "./form-templates";
import teamRouter from "./team";
import playlistsRouter from "./playlists";

const router: IRouter = Router();

router.use(healthRouter);
router.use(videosRouter);
router.use(storageRouter);
router.use(formTemplatesRouter);
router.use(teamRouter);
router.use(playlistsRouter);

export default router;
