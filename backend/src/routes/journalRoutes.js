import express from "express";
import {
  borrarCollage,
  borrarHoja,
  crearCollage,
  crearHoja,
  duplicarCollage,
  fijarCollage,
  getCollage,
  getHoja,
  getJournal,
  quitarFoto,
  saveCollage,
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
// Collages guardados (fotos con nombre que se repiten en los días que se quiera)
router.post("/collages", requireAuth, crearCollage);
router.put("/collages/fijado", requireAuth, fijarCollage); // antes que /:id
router.get("/collages/:id", requireAuth, getCollage);
router.put("/collages/:id", requireAuth, saveCollage);
router.post("/collages/:id/duplicar", requireAuth, duplicarCollage);
router.delete("/collages/:id", requireAuth, borrarCollage);

export default router;
