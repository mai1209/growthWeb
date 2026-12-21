import express from "express";
import {
  borrarHoja,
  crearHoja,
  getHoja,
  getJournal,
  quitarFoto,
  saveHoja,
  saveJournal,
  savePreguntas,
  subirFoto,
  textosHojas,
} from "../controllers/journalController.js";
import { requireAuth } from "../middlewares/authJwt.js";

const router = express.Router();

router.get("/", requireAuth, getJournal);
router.put("/", requireAuth, saveJournal);
router.put("/preguntas", requireAuth, savePreguntas);
router.post("/foto", requireAuth, subirFoto);
router.delete("/foto/:fecha/:id", requireAuth, quitarFoto);
// Hojas extra del día (páginas en blanco con su propio collage)
router.get("/hojas", requireAuth, textosHojas);
router.post("/hoja", requireAuth, crearHoja);
router.get("/hoja/:fecha/:id", requireAuth, getHoja);
router.put("/hoja/:fecha/:id", requireAuth, saveHoja);
router.delete("/hoja/:fecha/:id", requireAuth, borrarHoja);

export default router;
