import { Router } from "express";
import { createProject, deleteProject, getProject, getPublicProject, listProjects, publishProject, updateProjectFiles, saveProjectVersion, listProjectVersions, restoreProjectVersion, retryProjectGeneration } from "../controllers/projectController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { chat } from "../controllers/chatController.js";

const projectRouter=Router();

//Public Route
projectRouter.get("/public/:id",getPublicProject)


//Protect all folowing routes
projectRouter.use(authMiddleware)
projectRouter.post("/",createProject)
projectRouter.get("/",listProjects)
projectRouter.get("/:id",getProject)
projectRouter.delete("/:id",deleteProject)
projectRouter.put("/:id/files",updateProjectFiles)
projectRouter.get("/:id/versions",listProjectVersions)
projectRouter.post("/:id/versions",saveProjectVersion)
projectRouter.post("/:id/versions/:versionId/restore",restoreProjectVersion)
projectRouter.post("/:id/retry",retryProjectGeneration)
projectRouter.post("/:id/publish",publishProject)

//Chat
projectRouter.post("/:id/chat",chat)

export default projectRouter;


