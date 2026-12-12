import express from "express";
import { getSalud, updateSalud, getRecorridos, postRecorridos, deleteRecorrido } from "../controllers/saludController.js";
import { requireAuth } from "../middlewares/authJwt.js";

const router = express.Router();

router.get("/", requireAuth, getSalud);
router.get("/recorridos", requireAuth, getRecorridos);
router.post("/recorridos", requireAuth, postRecorridos);
router.delete("/recorridos", requireAuth, deleteRecorrido);
router.put("/", requireAuth, updateSalud);

export default router;
