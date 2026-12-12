import Salud from "../models/saludModel.js";
import Recorrido from "../models/recorridoModel.js";
import {
  esFecha,
  esMes,
  firmaCaminata,
  limpiarCaminata,
  guardarRecorridos,
  resumenDe,
  conRutaDe,
} from "../utils/recorridos.js";

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

const MAX_CAMINATAS_BORRADAS = 300;

// Cuántos días guardamos por sección (con orden cronológico de clave alcanza).
const MAX_DIAS = { pasos: 400, pasosManual: 400, agua: 60, animo: 120, peso: 400, comidas: 60 };
// Tope de la lista vieja que queda dentro del documento de Salud. El historial
// completo vive en la colección de recorridos (sin tope).
const MAX_CAMINATAS = 100;
// Cuántos recorridos acepta una sola subida.
const MAX_SUBIDA = 60;
const MAX_COMIDAS_DIA = 40;

// Mergea una sección por-día: toma el objeto guardado y le pisa las claves que
// vienen en el body (el que escribe un día gana ese día), recortando al máximo.
// `combinar(anterior, entrante)` permite decidir cómo se resuelve un día que ya
// existía; por defecto gana el entrante (last-write-wins).
const mergeDias = (actual, entrante, limpiarValor, max, combinar) => {
  const base = actual && typeof actual === "object" ? { ...actual } : {};
  Object.keys(entrante || {}).forEach((k) => {
    if (!esFecha(k)) return;
    const limpio = limpiarValor(entrante[k]);
    base[k] = combinar && k in base ? combinar(base[k], limpio) : limpio;
  });
  const recortado = {};
  Object.keys(base)
    .sort()
    .slice(-max)
    .forEach((k) => {
      recortado[k] = base[k];
    });
  return recortado;
};

const limpiarComidasDia = (arr) => {
  if (!Array.isArray(arr)) return [];
  return arr.slice(0, MAX_COMIDAS_DIA).map((c) => ({
    id: String(c?.id || "").slice(0, 40),
    franja: String(c?.franja || "").slice(0, 20),
    nombre: String(c?.nombre || "").slice(0, 120),
    kcal: num(c?.kcal),
    carbG: num(c?.carbG),
    protG: num(c?.protG),
    fatG: num(c?.fatG),
  }));
};

const obtenerDoc = async (userId) => {
  const existente = await Salud.findOne({ usuario: userId });
  if (existente) return existente;
  return Salud.create({ usuario: userId });
};

const borradasDe = (doc) => new Set(Array.isArray(doc.caminatasBorradas) ? doc.caminatasBorradas : []);

// Huella de la lista vieja (la que vive dentro del documento de Salud): cambia
// cuando se le agrega, se le saca o se le borra algo.
const huellaLista = (doc) => {
  const arr = Array.isArray(doc.caminatas) ? doc.caminatas : [];
  const borradas = Array.isArray(doc.caminatasBorradas) ? doc.caminatasBorradas : [];
  const punta = arr.length ? firmaCaminata(arr[0]) : "";
  const cola = arr.length ? firmaCaminata(arr[arr.length - 1]) : "";
  return `${arr.length}|${punta}|${cola}|${borradas.length}`;
};

// Copia a la colección de recorridos lo que haya en la lista vieja y todavía no
// esté allá (y saca lo que se borró a propósito). Corre solo cuando la lista
// vieja cambió desde la última copia: la primera vez, o si la tocó una versión
// anterior de la app o del servidor. Nunca borra nada de la lista vieja.
const migrarRecorridos = async (doc) => {
  const huella = huellaLista(doc);
  if (doc.recorridosCopia === huella) return;
  const borradas = borradasDe(doc);
  if (borradas.size) await Recorrido.deleteMany({ usuario: doc.usuario, firma: { $in: [...borradas] } });
  await guardarRecorridos(doc.usuario, doc.caminatas || [], borradas);
  await Salud.updateOne({ _id: doc._id }, { $set: { recorridosCopia: huella } });
  doc.recorridosCopia = huella;
};

const serializar = (doc, caminatas) => ({
  pasos: doc.pasos || {},
  pasosManual: doc.pasosManual || {},
  agua: doc.agua || {},
  animo: doc.animo || {},
  peso: doc.peso || {},
  comidas: doc.comidas || {},
  // Todos los recorridos, SIN la `ruta` (trazado GPS): esa se pide aparte, por
  // mes, porque puede ser grande. `conRuta` avisa cuáles tienen mapa.
  caminatas,
  nutri: doc.nutri || null,
  metas: doc.metas || null,
  updatedAt: doc.updatedAt,
});

// GET /api/salud
export const getSalud = async (req, res) => {
  try {
    const doc = await obtenerDoc(req.userId);
    await migrarRecorridos(doc);
    return res.json(serializar(doc, await resumenDe(req.userId)));
  } catch (err) {
    console.error("[salud] get:", err.message);
    return res.status(500).json({ error: "No se pudo cargar salud." });
  }
};

// GET /api/salud/recorridos — recorridos CON su trazado GPS (aparte del GET
// general, que no lo manda para ser liviano). Con ?mes=YYYY-MM devuelve los de
// ese mes; sin mes, los últimos (lo que piden la web y las versiones viejas de
// la app).
export const getRecorridos = async (req, res) => {
  try {
    const doc = await obtenerDoc(req.userId);
    await migrarRecorridos(doc);
    const mes = esMes(req.query?.mes) ? String(req.query.mes) : "";
    const recorridos = await conRutaDe(req.userId, mes);
    return res.json({ recorridos, mes });
  } catch (err) {
    console.error("[salud] recorridos:", err.message);
    return res.status(500).json({ error: "No se pudieron cargar los recorridos." });
  }
};

// POST /api/salud/recorridos — guarda uno o varios recorridos nuevos
// ({ recorridos: [...] }). Subir dos veces el mismo no lo duplica. Los que se
// borraron a propósito no vuelven. Devuelve las firmas atendidas, para que la
// app sepa cuáles ya no tiene que reintentar.
export const postRecorridos = async (req, res) => {
  try {
    const body = req.body || {};
    const lista = Array.isArray(body.recorridos) ? body.recorridos : body.recorrido ? [body.recorrido] : [];
    if (!lista.length) return res.status(400).json({ error: "No llegó ningún recorrido." });
    const doc = await obtenerDoc(req.userId);
    await migrarRecorridos(doc);
    const firmas = await guardarRecorridos(req.userId, lista.slice(0, MAX_SUBIDA), borradasDe(doc));
    return res.json({ ok: true, firmas });
  } catch (err) {
    console.error("[salud] postRecorridos:", err.message);
    return res.status(500).json({ error: "No se pudo guardar el recorrido." });
  }
};

// DELETE /api/salud/recorridos — borra UNA caminata (por fecha + metros + secs).
// Además la marca como borrada (tombstone) para que un re-sync de la app no la
// vuelva a subir. Devuelve la lista de recorridos Y de caminatas actualizadas.
export const deleteRecorrido = async (req, res) => {
  try {
    const { fecha, metros, secs } = req.body || {};
    if (!esFecha(fecha)) return res.status(400).json({ error: "Fecha inválida." });
    const doc = await obtenerDoc(req.userId);
    await migrarRecorridos(doc);
    const firma = firmaCaminata({ fecha, metros, secs });
    const { deletedCount } = await Recorrido.deleteOne({ usuario: req.userId, firma });
    // También sale de la lista vieja del documento, si estaba.
    const arr = Array.isArray(doc.caminatas) ? doc.caminatas : [];
    const quedan = arr.filter((c) => firmaCaminata(c) !== firma);
    const removed = deletedCount > 0 || quedan.length !== arr.length;
    if (removed) {
      const borradas = Array.isArray(doc.caminatasBorradas) ? doc.caminatasBorradas : [];
      if (!borradas.includes(firma)) borradas.push(firma);
      doc.caminatas = quedan;
      doc.caminatasBorradas = borradas.slice(-MAX_CAMINATAS_BORRADAS);
      doc.markModified("caminatas");
      doc.markModified("caminatasBorradas");
      await doc.save();
      await migrarRecorridos(doc);
    }
    const [recorridos, caminatas] = await Promise.all([conRutaDe(req.userId, ""), resumenDe(req.userId)]);
    return res.json({ recorridos, caminatas, removed });
  } catch (err) {
    console.error("[salud] deleteRecorrido:", err.message);
    return res.status(500).json({ error: "No se pudo borrar el recorrido." });
  }
};

// PUT /api/salud — el body trae solo las secciones que quiere actualizar.
export const updateSalud = async (req, res) => {
  try {
    const body = req.body || {};
    const doc = await obtenerDoc(req.userId);
    // Antes de tocar la lista vieja: lo que tenía pasa a la colección, así no se
    // pierde nada cuando una versión vieja de la app la reemplaza.
    await migrarRecorridos(doc);

    if (body.pasos && typeof body.pasos === "object") {
      // Los pasos automáticos de un día son acumulativos (solo suben). Nos
      // quedamos con el MÁXIMO para que un dispositivo con lectura vieja o en 0
      // (p. ej. el otro teléfono) nunca pise los pasos reales ya guardados.
      doc.pasos = mergeDias(doc.pasos, body.pasos, num, MAX_DIAS.pasos, (prev, next) =>
        Math.max(Number(prev) || 0, next)
      );
      doc.markModified("pasos");
    }
    if (body.pasosManual && typeof body.pasosManual === "object") {
      doc.pasosManual = mergeDias(doc.pasosManual, body.pasosManual, num, MAX_DIAS.pasosManual);
      doc.markModified("pasosManual");
    }
    if (body.agua && typeof body.agua === "object") {
      doc.agua = mergeDias(doc.agua, body.agua, num, MAX_DIAS.agua);
      doc.markModified("agua");
    }
    if (body.animo && typeof body.animo === "object") {
      doc.animo = mergeDias(doc.animo, body.animo, (v) => Math.min(5, Math.max(1, num(v) || 1)), MAX_DIAS.animo);
      doc.markModified("animo");
    }
    if (body.peso && typeof body.peso === "object") {
      doc.peso = mergeDias(doc.peso, body.peso, num, MAX_DIAS.peso);
      doc.markModified("peso");
    }
    if (body.comidas && typeof body.comidas === "object") {
      doc.comidas = mergeDias(doc.comidas, body.comidas, limpiarComidasDia, MAX_DIAS.comidas);
      doc.markModified("comidas");
    }
    // Versiones viejas de la app: mandan la lista entera de sus últimas
    // caminatas. Se sigue guardando en el documento (con tope) y además cada
    // una se copia a la colección de recorridos, que no tiene tope.
    let caminatasEntrantes = null;
    if (Array.isArray(body.caminatas)) {
      // Tombstones: caminatas borradas desde la web no vuelven aunque la app las re-suba.
      const borradas = borradasDe(doc);
      caminatasEntrantes = body.caminatas
        .map(limpiarCaminata)
        .filter(Boolean)
        .filter((c) => !borradas.has(firmaCaminata(c)))
        .slice(0, MAX_CAMINATAS);
      doc.caminatas = caminatasEntrantes;
    }
    if (body.nutri && typeof body.nutri === "object") {
      doc.nutri = {
        peso: num(body.nutri.peso),
        altura: num(body.nutri.altura),
        edad: num(body.nutri.edad),
        sexo: body.nutri.sexo === "M" ? "M" : "H",
        actividad: String(body.nutri.actividad || "ligero").slice(0, 20),
        objetivo: String(body.nutri.objetivo || "mantener").slice(0, 20),
      };
      doc.markModified("nutri");
    }
    if (body.metas && typeof body.metas === "object") {
      doc.metas = { pasos: num(body.metas.pasos), agua: num(body.metas.agua) };
      doc.markModified("metas");
    }

    await doc.save();
    if (caminatasEntrantes) await migrarRecorridos(doc); // copia la lista recién llegada
    return res.json(serializar(doc, await resumenDe(req.userId)));
  } catch (err) {
    console.error("[salud] update:", err.message);
    return res.status(500).json({ error: "No se pudo guardar salud." });
  }
};
