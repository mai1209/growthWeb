import Journal from "../models/journalModel.js";
import JournalConfig from "../models/journalConfigModel.js";
import { borrarImagen, subirImagen } from "../lib/blob.js";

const MAX_CAMPO = 2000;
// "Notas libres" es también la hoja de quien escribe sin preguntas: entra mucho más.
const MAX_LIBRE = 20000;
const MAX_LISTADO = 60;
const MAX_PREGUNTA = 200;
const MAX_EXTRAS = 15;
const MAX_FOTOS = 10;
const MAX_LEYENDA = 60;
// Largo máximo del data URI de una foto (la web la achica antes de mandarla).
// Si no hay dónde subirla queda guardada en la entrada, así que 10 fotos de
// este tamaño tienen que entrar holgadas en un documento.
const MAX_IMAGEN = 1_200_000;
// El listado nunca trae las imágenes: solo dónde está cada foto.
const SIN_IMAGENES = "-fotos.url";

// Textos por defecto de las preguntas guiadas.
const PREGUNTAS_DEFAULT = {
  gratitud: "Hoy agradezco…",
  mejor: "Lo mejor de hoy fue…",
  distinto: "¿Qué harías distinto?",
};

// Devuelve las 3 preguntas base del usuario completando con los defaults.
const preguntasDe = (config) => ({
  gratitud: String(config?.preguntas?.gratitud || "").trim() || PREGUNTAS_DEFAULT.gratitud,
  mejor: String(config?.preguntas?.mejor || "").trim() || PREGUNTAS_DEFAULT.mejor,
  distinto: String(config?.preguntas?.distinto || "").trim() || PREGUNTAS_DEFAULT.distinto,
});

// Definiciones de las preguntas extra (id + texto), limpias.
const extrasDe = (config) =>
  Array.isArray(config?.extras)
    ? config.extras
        .filter((x) => x && x.id)
        .slice(0, MAX_EXTRAS)
        .map((x) => ({ id: String(x.id).slice(0, 40), texto: String(x.texto || "").slice(0, MAX_PREGUNTA) }))
    : [];

const esFecha = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || ""));

// Suma/resta días sobre "YYYY-MM-DD" sin que la zona del servidor mueva nada.
const sumarDias = (fecha, delta) => {
  const [y, m, d] = fecha.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
};

// Una entrada "cuenta" para la racha si tiene algo escrito o ánimo marcado.
const tieneContenido = (e) =>
  Number(e.animo) > 0 ||
  [e.gratitud, e.mejor, e.distinto, e.libre].some((c) => String(c || "").trim()) ||
  (Array.isArray(e.extras) && e.extras.some((x) => String(x?.valor || "").trim())) ||
  (Array.isArray(e.fotos) && e.fotos.length > 0);

// ---- Fotos del collage ----
const acotar = (valor, min, max, porDefecto) => {
  const n = Number(valor);
  if (!Number.isFinite(n)) return porDefecto;
  return Math.round(Math.min(max, Math.max(min, n)) * 100) / 100;
};

// Límites de cada dato de ubicación: [mínimo, máximo, valor por defecto].
const LUGAR = {
  x: [0, 100, 50],
  y: [0, 100, 50],
  w: [12, 80, 40],
  rot: [-180, 180, 0],
  z: [0, 100000, 1],
};

const serializeFoto = (f) => ({
  id: String(f.id || ""),
  url: f.url || "",
  x: acotar(f.x, ...LUGAR.x),
  y: acotar(f.y, ...LUGAR.y),
  w: acotar(f.w, ...LUGAR.w),
  rot: acotar(f.rot, ...LUGAR.rot),
  z: acotar(f.z, ...LUGAR.z),
  ar: acotar(f.ar, 0.3, 3.5, 1),
  leyenda: f.leyenda || "",
});

let fotoSeq = 0;
const nuevoIdFoto = () =>
  `f${Date.now().toString(36)}${(fotoSeq++ % 1296).toString(36)}${Math.round(Math.random() * 1e6).toString(36)}`;

// Días consecutivos hacia atrás. Si hoy todavía no escribió, arranca desde
// ayer: la racha no se "pierde" a la mañana antes de escribir.
const calcularRacha = (fechas, hoy) => {
  const marcadas = new Set(fechas);
  let cursor = marcadas.has(hoy) ? hoy : sumarDias(hoy, -1);
  if (!marcadas.has(cursor)) return 0;
  let racha = 0;
  while (marcadas.has(cursor)) {
    racha += 1;
    cursor = sumarDias(cursor, -1);
  }
  return racha;
};

// Las fotos viajan solo con el día pedido (conFotos); el historial lleva nada
// más que la cantidad, para saber si ese día tiene algo.
const serialize = (e, conFotos = false) => ({
  fecha: e.fecha,
  animo: Number(e.animo) || 0,
  gratitud: e.gratitud || "",
  mejor: e.mejor || "",
  distinto: e.distinto || "",
  libre: e.libre || "",
  // Snapshot de las preguntas de ese día (vacío = usar las actuales).
  preguntas: {
    gratitud: e.preguntas?.gratitud || "",
    mejor: e.preguntas?.mejor || "",
    distinto: e.preguntas?.distinto || "",
  },
  // Preguntas extra de ese día (texto snapshot + respuesta).
  extras: Array.isArray(e.extras)
    ? e.extras.map((x) => ({
        id: String(x.id || ""),
        texto: x.texto || "",
        valor: x.valor || "",
      }))
    : [],
  nFotos: Array.isArray(e.fotos) ? e.fotos.length : 0,
  ...(conFotos ? { fotos: Array.isArray(e.fotos) ? e.fotos.map(serializeFoto) : [] } : {}),
});

// `fotosDeHoy` son las fotos completas del día pedido; sin ellas, "hoy" viaja
// como el resto: solo con la cantidad.
const armarRespuesta = (entradas, hoy, fotosDeHoy = null) => {
  const conContenido = entradas.filter(tieneContenido);
  const deHoy = entradas.find((e) => e.fecha === hoy);
  return {
    hoy: deHoy
      ? { ...serialize(deHoy), ...(fotosDeHoy ? { fotos: fotosDeHoy.map(serializeFoto) } : {}) }
      : null,
    // Historial: sólo entradas con algo escrito, sin la de hoy.
    entradas: conContenido.filter((e) => e.fecha !== hoy).map(serialize),
    racha: esFecha(hoy) ? calcularRacha(conContenido.map((e) => e.fecha), hoy) : 0,
  };
};

// GET /api/journal?fecha=YYYY-MM-DD[&fotos=1]  (fecha local del cliente)
// Las fotos del día solo viajan si se piden: quien no las muestra no las baja.
export const getJournal = async (req, res) => {
  try {
    const fecha = String(req.query.fecha || "");
    const conFotos = Boolean(req.query.fotos) && esFecha(fecha);
    const [entradas, config, delDia] = await Promise.all([
      Journal.find({ usuario: req.user.id }).select(SIN_IMAGENES).sort({ fecha: -1 }).limit(MAX_LISTADO),
      JournalConfig.findOne({ usuario: req.user.id }),
      conFotos ? Journal.findOne({ usuario: req.user.id, fecha }).select("fotos") : null,
    ]);
    const fotosDeHoy = conFotos ? (Array.isArray(delDia?.fotos) ? delDia.fotos : []) : null;
    return res.status(200).json({
      ...armarRespuesta(entradas, fecha, fotosDeHoy),
      preguntas: preguntasDe(config),
      extras: extrasDe(config),
    });
  } catch (error) {
    return res.status(500).json({ error: "No se pudo obtener el journal" });
  }
};

// PUT /api/journal/preguntas  { gratitud, mejor, distinto }
// Textos vacíos vuelven al default.
export const savePreguntas = async (req, res) => {
  try {
    const set = {};
    for (const campo of ["gratitud", "mejor", "distinto"]) {
      if (typeof req.body[campo] === "string") {
        set[`preguntas.${campo}`] = req.body[campo].trim().slice(0, MAX_PREGUNTA);
      }
    }
    // Definiciones de las preguntas extra (id + texto), sin las vacías.
    if (Array.isArray(req.body.extras)) {
      set.extras = req.body.extras
        .filter((x) => x && x.id && String(x.texto || "").trim())
        .slice(0, MAX_EXTRAS)
        .map((x) => ({
          id: String(x.id).slice(0, 40),
          texto: String(x.texto).trim().slice(0, MAX_PREGUNTA),
        }));
    }
    const config = await JournalConfig.findOneAndUpdate(
      { usuario: req.user.id },
      { $set: set, $setOnInsert: { usuario: req.user.id } },
      { upsert: true, new: true }
    );
    const resueltas = preguntasDe(config);

    // "Se guarda ese día": estampá las preguntas nuevas en la entrada del día
    // indicado (hoy), sin tocar los días anteriores.
    const fecha = String(req.body.fecha || "");
    if (esFecha(fecha)) {
      await Journal.updateOne(
        { usuario: req.user.id, fecha },
        {
          $set: {
            "preguntas.gratitud": resueltas.gratitud,
            "preguntas.mejor": resueltas.mejor,
            "preguntas.distinto": resueltas.distinto,
          },
          $setOnInsert: { usuario: req.user.id, fecha },
        },
        { upsert: true }
      );
    }
    return res.status(200).json({ preguntas: resueltas, extras: extrasDe(config) });
  } catch (error) {
    return res.status(500).json({ error: "No se pudieron guardar las preguntas" });
  }
};

// PUT /api/journal  { fecha, animo, gratitud, mejor, distinto, libre }
// Crea o actualiza la entrada de ese día.
export const saveJournal = async (req, res) => {
  try {
    const fecha = String(req.body.fecha || "");
    if (!esFecha(fecha)) return res.status(400).json({ error: "Fecha inválida" });

    const cambios = {};
    const animo = Number(req.body.animo);
    if (Number.isFinite(animo) && animo >= 0 && animo <= 5) cambios.animo = animo;
    for (const campo of ["gratitud", "mejor", "distinto", "libre"]) {
      if (typeof req.body[campo] === "string") {
        cambios[campo] = req.body[campo].slice(0, campo === "libre" ? MAX_LIBRE : MAX_CAMPO);
      }
    }
    // Respuestas a las preguntas extra: cada una guarda id + texto + valor.
    if (Array.isArray(req.body.extras)) {
      cambios.extras = req.body.extras
        .filter((x) => x && x.id)
        .slice(0, MAX_EXTRAS)
        .map((x) => ({
          id: String(x.id).slice(0, 40),
          texto: String(x.texto || "").slice(0, MAX_PREGUNTA),
          valor: String(x.valor || "").slice(0, MAX_CAMPO),
        }));
    }

    // Al CREAR la entrada del día, congelamos las preguntas activas ese día.
    const config = await JournalConfig.findOne({ usuario: req.user.id });
    const preguntasHoy = preguntasDe(config);

    // Fotos: por acá solo cambia DÓNDE está cada una (posición, tamaño, giro,
    // orden y leyenda). Agregar y quitar van por sus propias rutas, así una
    // pestaña vieja nunca puede hacer desaparecer una foto.
    const movidas = Array.isArray(req.body.fotos)
      ? req.body.fotos
          .filter((f) => f && typeof f.id === "string" && f.id)
          .slice(0, MAX_FOTOS)
          .map((f) => {
            const set = {};
            for (const campo of Object.keys(LUGAR)) {
              const [min, max] = LUGAR[campo];
              const valor = acotar(f[campo], min, max, null);
              if (valor !== null) set[`fotos.$.${campo}`] = valor;
            }
            if (typeof f.leyenda === "string") set["fotos.$.leyenda"] = f.leyenda.slice(0, MAX_LEYENDA);
            return { id: f.id.slice(0, 40), set };
          })
          .filter((f) => Object.keys(f.set).length)
      : [];

    const hayCambios = Object.keys(cambios).length > 0;
    if (hayCambios || !movidas.length) {
      await Journal.findOneAndUpdate(
        { usuario: req.user.id, fecha },
        {
          ...(hayCambios ? { $set: cambios } : {}),
          $setOnInsert: {
            usuario: req.user.id,
            fecha,
            preguntas: {
              gratitud: preguntasHoy.gratitud,
              mejor: preguntasHoy.mejor,
              distinto: preguntasHoy.distinto,
            },
          },
        },
        { upsert: true }
      );
    }

    if (movidas.length) {
      await Journal.bulkWrite(
        movidas.map((f) => ({
          updateOne: {
            filter: { usuario: req.user.id, fecha, "fotos.id": f.id },
            update: { $set: f.set },
          },
        })),
        { ordered: false }
      );
    }

    const entradas = await Journal.find({ usuario: req.user.id })
      .select(SIN_IMAGENES)
      .sort({ fecha: -1 })
      .limit(MAX_LISTADO);
    return res.status(200).json(armarRespuesta(entradas, fecha));
  } catch (error) {
    return res.status(500).json({ error: "No se pudo guardar la entrada" });
  }
};

// POST /api/journal/foto  { fecha, imagen (data URI), x, y, w, rot, ar }
// Sube la foto y la pega en el collage de ese día. Devuelve la foto creada.
export const subirFoto = async (req, res) => {
  let url = "";
  try {
    const fecha = String(req.body.fecha || "");
    if (!esFecha(fecha)) return res.status(400).json({ error: "Fecha inválida" });

    const imagen = req.body.imagen;
    if (typeof imagen !== "string" || !/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(imagen)) {
      return res.status(400).json({ error: "La imagen no es válida" });
    }
    if (imagen.length > MAX_IMAGEN) {
      return res.status(413).json({ error: "La foto es demasiado pesada" });
    }

    const [actual, config] = await Promise.all([
      Journal.findOne({ usuario: req.user.id, fecha }).select(SIN_IMAGENES),
      JournalConfig.findOne({ usuario: req.user.id }),
    ]);
    const fotos = Array.isArray(actual?.fotos) ? actual.fotos : [];
    if (fotos.length >= MAX_FOTOS) {
      return res.status(400).json({ error: `Podés pegar hasta ${MAX_FOTOS} fotos por día` });
    }

    // Si el almacenamiento no está o rechaza la subida, subirImagen devuelve la
    // misma imagen y queda guardada dentro de la entrada: la foto nunca se pierde.
    url = await subirImagen(imagen, "journal");
    if (!url) {
      return res.status(400).json({ error: "La imagen no es válida" });
    }

    const foto = serializeFoto({
      id: nuevoIdFoto(),
      url,
      x: req.body.x,
      y: req.body.y,
      w: req.body.w,
      rot: req.body.rot,
      // Siempre arriba de las que ya están.
      z: Math.max(0, ...fotos.map((f) => Number(f.z) || 0)) + 1,
      ar: req.body.ar,
      leyenda: "",
    });

    const preguntasHoy = preguntasDe(config);
    await Journal.findOneAndUpdate(
      { usuario: req.user.id, fecha },
      {
        $push: { fotos: foto },
        $setOnInsert: {
          usuario: req.user.id,
          fecha,
          preguntas: {
            gratitud: preguntasHoy.gratitud,
            mejor: preguntasHoy.mejor,
            distinto: preguntasHoy.distinto,
          },
        },
      },
      { upsert: true }
    );
    return res.status(201).json({ foto });
  } catch (error) {
    // Si la imagen ya estaba subida y no se pudo guardar, no la dejamos suelta.
    if (url) await borrarImagen(url);
    return res.status(500).json({ error: "No se pudo guardar la foto" });
  }
};

// DELETE /api/journal/foto/:fecha/:id  Saca la foto del día y la borra del almacenamiento.
export const quitarFoto = async (req, res) => {
  try {
    const fecha = String(req.params.fecha || "");
    const id = String(req.params.id || "").slice(0, 40);
    if (!esFecha(fecha) || !id) return res.status(400).json({ error: "Datos inválidos" });

    // Devuelve la entrada como estaba ANTES de sacarla: de ahí sale la URL.
    const previa = await Journal.findOneAndUpdate(
      { usuario: req.user.id, fecha, "fotos.id": id },
      { $pull: { fotos: { id } } }
    );
    const foto = Array.isArray(previa?.fotos) ? previa.fotos.find((f) => f.id === id) : null;
    if (foto?.url) await borrarImagen(foto.url);
    return res.status(200).json({ ok: true });
  } catch (error) {
    return res.status(500).json({ error: "No se pudo quitar la foto" });
  }
};
