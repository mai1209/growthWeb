import express from "express";
import {
  getJournal,
  quitarFoto,
  saveJournal,
  savePreguntas,
  subirFoto,
} from "../controllers/journalController.js";
import { requireAuth } from "../middlewares/authJwt.js";

const router = express.Router();

router.get("/", requireAuth, getJournal);
router.put("/", requireAuth, saveJournal);
router.put("/preguntas", requireAuth, savePreguntas);
router.post("/foto", requireAuth, subirFoto);
router.delete("/foto/:fecha/:id", requireAuth, quitarFoto);

export default router;
