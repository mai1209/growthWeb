import Journal from "../models/journalModel.js";
import JournalConfig from "../models/journalConfigModel.js";
import JournalHoja from "../models/journalHojaModel.js";
import { borrarImagen, subirImagen } from "../lib/blob.js";

const MAX_CAMPO = 2000;
// "Notas libres" es también la hoja de quien escribe sin preguntas: entra mucho más.
const MAX_LIBRE = 20000;
const MAX_LISTADO = 60;
const MAX_PREGUNTA = 200;
const MAX_EXTRAS = 15;
const MAX_FOTOS = 10;
// Hojas que se pueden agregar a un día, además de la primera (la de las preguntas).
const MAX_HOJAS = 4;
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

// Lo que llega para mover fotos, ya limpio: por cada una, los datos de ubicación
// a cambiar (posición, tamaño, giro, orden y leyenda).
const movidasDe = (lista) =>
  Array.isArray(lista)
    ? lista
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

// ---- Hojas extra ----
const esIdHoja = (valor) => typeof valor === "string" && /^[a-f0-9]{24}$/i.test(valor);

const serializeHoja = (h, conFotos = false) => ({
  id: String(h._id),
  texto: h.texto || "",
  nFotos: Number(h.nFotos) || 0,
  ...(conFotos ? { fotos: Array.isArray(h.fotos) ? h.fotos.map(serializeFoto) : [] } : {}),
});

// Cuántas hojas extra con algo (texto o fotos) tiene cada día: fecha → cantidad.
const hojasEscritasDe = async (usuario) => {
  const lista = await JournalHoja.find({ usuario, $or: [{ conTexto: true }, { nFotos: { $gt: 0 } }] })
    .select({ fecha: 1, _id: 0 })
    .lean();
  const porDia = new Map();
  for (const h of lista) porDia.set(h.fecha, (porDia.get(h.fecha) || 0) + 1);
  return porDia;
};

// Lo que se congela al crear la entrada de un día.
const alCrearEntrada = (usuario, fecha, config) => {
  const p = preguntasDe(config);
  return { usuario, fecha, preguntas: { gratitud: p.gratitud, mejor: p.mejor, distinto: p.distinto } };
};

// Las fotos viajan solo con el día pedido (conFotos); el historial lleva nada
// más que la cantidad, para saber si ese día tiene algo.
const serialize = (e, conFotos = false, escritas = null) => ({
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
  // Hojas extra de ese día que tienen algo escrito o pegado.
  hojasEscritas: escritas?.get(e.fecha) || 0,
  ...(conFotos ? { fotos: Array.isArray(e.fotos) ? e.fotos.map(serializeFoto) : [] } : {}),
});

// `fotosDeHoy` son las fotos completas del día pedido; sin ellas, "hoy" viaja
// como el resto: solo con la cantidad.
const armarRespuesta = (entradas, hoy, fotosDeHoy = null, escritas = null) => {
  // Un día cuenta si tiene algo en la primera hoja o en cualquiera de las otras.
  const conContenido = entradas.filter((e) => tieneContenido(e) || escritas?.get(e.fecha));
  const deHoy = entradas.find((e) => e.fecha === hoy);
  return {
    hoy: deHoy
      ? {
          ...serialize(deHoy, false, escritas),
          ...(fotosDeHoy ? { fotos: fotosDeHoy.map(serializeFoto) } : {}),
        }
      : null,
    // Historial: sólo entradas con algo escrito, sin la de hoy.
    entradas: conContenido.filter((e) => e.fecha !== hoy).map((e) => serialize(e, false, escritas)),
    racha: esFecha(hoy) ? calcularRacha(conContenido.map((e) => e.fecha), hoy) : 0,
  };
};

// El historial y la racha, como los devuelve cada guardado.
const listado = async (usuario, fecha) => {
  const [entradas, escritas] = await Promise.all([
    Journal.find({ usuario }).select(SIN_IMAGENES).sort({ fecha: -1 }).limit(MAX_LISTADO),
    hojasEscritasDe(usuario),
  ]);
  return armarRespuesta(entradas, fecha, null, escritas);
};

// GET /api/journal?fecha=YYYY-MM-DD[&fotos=1]  (fecha local del cliente)
// Las fotos del día solo viajan si se piden: quien no las muestra no las baja.
// Con ellas van también las hojas extra de ese día (texto y cantidad de fotos;
// las fotos de cada hoja se piden al abrirla).
export const getJournal = async (req, res) => {
  try {
    const fecha = String(req.query.fecha || "");
    const conFotos = Boolean(req.query.fotos) && esFecha(fecha);
    const [entradas, config, delDia, escritas, hojas] = await Promise.all([
      Journal.find({ usuario: req.user.id }).select(SIN_IMAGENES).sort({ fecha: -1 }).limit(MAX_LISTADO),
      JournalConfig.findOne({ usuario: req.user.id }),
      conFotos ? Journal.findOne({ usuario: req.user.id, fecha }).select("fotos") : null,
      hojasEscritasDe(req.user.id),
      conFotos
        ? JournalHoja.find({ usuario: req.user.id, fecha }).select("texto nFotos").sort({ _id: 1 }).limit(MAX_HOJAS)
        : null,
    ]);
    const fotosDeHoy = conFotos ? (Array.isArray(delDia?.fotos) ? delDia.fotos : []) : null;
    return res.status(200).json({
      ...armarRespuesta(entradas, fecha, fotosDeHoy, escritas),
      ...(hojas ? { hojas: hojas.map((h) => serializeHoja(h)) } : {}),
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

    // Fotos: por acá solo cambia DÓNDE está cada una (posición, tamaño, giro,
    // orden y leyenda). Agregar y quitar van por sus propias rutas, así una
    // pestaña vieja nunca puede hacer desaparecer una foto.
    const movidas = movidasDe(req.body.fotos);

    const hayCambios = Object.keys(cambios).length > 0;
    if (hayCambios || !movidas.length) {
      await Journal.findOneAndUpdate(
        { usuario: req.user.id, fecha },
        {
          ...(hayCambios ? { $set: cambios } : {}),
          $setOnInsert: alCrearEntrada(req.user.id, fecha, config),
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

    return res.status(200).json(await listado(req.user.id, fecha));
  } catch (error) {
    return res.status(500).json({ error: "No se pudo guardar la entrada" });
  }
};

// POST /api/journal/foto  { fecha, imagen (data URI), x, y, w, rot, ar[, hoja] }
// Sube la foto y la pega en el collage de ese día: en el de la primera hoja o,
// si viene `hoja`, en el de esa hoja extra. Devuelve la foto creada.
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

    const hojaId = req.body.hoja ? String(req.body.hoja) : "";
    if (hojaId && !esIdHoja(hojaId)) return res.status(400).json({ error: "Hoja inválida" });
    const deLaHoja = { _id: hojaId, usuario: req.user.id, fecha };

    const [actual, config] = await Promise.all([
      hojaId
        ? JournalHoja.findOne(deLaHoja).select(SIN_IMAGENES)
        : Journal.findOne({ usuario: req.user.id, fecha }).select(SIN_IMAGENES),
      JournalConfig.findOne({ usuario: req.user.id }),
    ]);
    if (hojaId && !actual) return res.status(404).json({ error: "Esa hoja ya no existe" });
    const fotos = Array.isArray(actual?.fotos) ? actual.fotos : [];
    if (fotos.length >= MAX_FOTOS) {
      return res.status(400).json({ error: `Podés pegar hasta ${MAX_FOTOS} fotos por hoja` });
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

    if (hojaId) {
      const hoja = await JournalHoja.findOneAndUpdate(deLaHoja, { $push: { fotos: foto }, $inc: { nFotos: 1 } });
      if (!hoja) {
        // La hoja se borró mientras subía la foto.
        await borrarImagen(url);
        return res.status(404).json({ error: "Esa hoja ya no existe" });
      }
    } else {
      await Journal.findOneAndUpdate(
        { usuario: req.user.id, fecha },
        { $push: { fotos: foto }, $setOnInsert: alCrearEntrada(req.user.id, fecha, config) },
        { upsert: true }
      );
    }
    return res.status(201).json({ foto });
  } catch (error) {
    // Si la imagen ya estaba subida y no se pudo guardar, no la dejamos suelta.
    if (url) await borrarImagen(url);
    return res.status(500).json({ error: "No se pudo guardar la foto" });
  }
};

// DELETE /api/journal/foto/:fecha/:id[?hoja=ID]  Saca la foto (de la primera
// hoja o de la hoja extra indicada) y la borra del almacenamiento.
export const quitarFoto = async (req, res) => {
  try {
    const fecha = String(req.params.fecha || "");
    const id = String(req.params.id || "").slice(0, 40);
    if (!esFecha(fecha) || !id) return res.status(400).json({ error: "Datos inválidos" });

    const hojaId = req.query.hoja ? String(req.query.hoja) : "";
    if (hojaId && !esIdHoja(hojaId)) return res.status(400).json({ error: "Hoja inválida" });

    // Devuelve la entrada como estaba ANTES de sacarla: de ahí sale la URL.
    const previa = hojaId
      ? await JournalHoja.findOneAndUpdate(
          { _id: hojaId, usuario: req.user.id, fecha, "fotos.id": id },
          { $pull: { fotos: { id } }, $inc: { nFotos: -1 } }
        )
      : await Journal.findOneAndUpdate(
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

// ---- Hojas extra: páginas en blanco del mismo día, cada una con su collage ----

// POST /api/journal/hoja  { fecha }  Agrega una hoja en blanco a ese día.
export const crearHoja = async (req, res) => {
  try {
    const fecha = String(req.body.fecha || "");
    if (!esFecha(fecha)) return res.status(400).json({ error: "Fecha inválida" });

    const [cuantas, config] = await Promise.all([
      JournalHoja.countDocuments({ usuario: req.user.id, fecha }),
      JournalConfig.findOne({ usuario: req.user.id }),
    ]);
    if (cuantas >= MAX_HOJAS) {
      return res.status(400).json({ error: `Entran hasta ${MAX_HOJAS + 1} hojas por día` });
    }

    // El día tiene que existir (es el que aparece en el calendario y la racha).
    await Journal.findOneAndUpdate(
      { usuario: req.user.id, fecha },
      { $setOnInsert: alCrearEntrada(req.user.id, fecha, config) },
      { upsert: true }
    );
    const hoja = await JournalHoja.create({ usuario: req.user.id, fecha });
    return res.status(201).json({ hoja: serializeHoja(hoja, true) });
  } catch (error) {
    return res.status(500).json({ error: "No se pudo agregar la hoja" });
  }
};

// Filtro de una hoja del usuario, o null si lo que llegó no sirve.
const filtroHoja = (req) => {
  const fecha = String(req.params.fecha || "");
  const id = String(req.params.id || "");
  if (!esFecha(fecha) || !esIdHoja(id)) return null;
  return { _id: id, usuario: req.user.id, fecha };
};

// GET /api/journal/hoja/:fecha/:id  La hoja completa, con sus fotos.
export const getHoja = async (req, res) => {
  try {
    const filtro = filtroHoja(req);
    if (!filtro) return res.status(400).json({ error: "Datos inválidos" });
    const hoja = await JournalHoja.findOne(filtro);
    if (!hoja) return res.status(404).json({ error: "Esa hoja ya no existe" });
    return res.status(200).json({ hoja: serializeHoja(hoja, true) });
  } catch (error) {
    return res.status(500).json({ error: "No se pudo abrir la hoja" });
  }
};

// PUT /api/journal/hoja/:fecha/:id  { texto, fotos }
// Guarda lo escrito y/o dónde quedó cada foto (igual que en la primera hoja:
// por acá las fotos solo se mueven, no se agregan ni se quitan).
export const saveHoja = async (req, res) => {
  try {
    const filtro = filtroHoja(req);
    if (!filtro) return res.status(400).json({ error: "Datos inválidos" });

    const set = {};
    if (typeof req.body.texto === "string") {
      set.texto = req.body.texto.slice(0, MAX_LIBRE);
      set.conTexto = Boolean(set.texto.trim());
    }
    const hoja = Object.keys(set).length
      ? await JournalHoja.findOneAndUpdate(filtro, { $set: set }).select("_id")
      : await JournalHoja.findOne(filtro).select("_id");
    if (!hoja) return res.status(404).json({ error: "Esa hoja ya no existe" });

    const movidas = movidasDe(req.body.fotos);
    if (movidas.length) {
      await JournalHoja.bulkWrite(
        movidas.map((f) => ({
          updateOne: { filter: { ...filtro, "fotos.id": f.id }, update: { $set: f.set } },
        })),
        { ordered: false }
      );
    }
    return res.status(200).json(await listado(req.user.id, filtro.fecha));
  } catch (error) {
    return res.status(500).json({ error: "No se pudo guardar la hoja" });
  }
};

// DELETE /api/journal/hoja/:fecha/:id  Borra la hoja con lo escrito y sus fotos.
export const borrarHoja = async (req, res) => {
  try {
    const filtro = filtroHoja(req);
    if (!filtro) return res.status(400).json({ error: "Datos inválidos" });
    const hoja = await JournalHoja.findOneAndDelete(filtro);
    for (const foto of Array.isArray(hoja?.fotos) ? hoja.fotos : []) {
      if (foto?.url) await borrarImagen(foto.url);
    }
    return res.status(200).json({ ok: true, ...(await listado(req.user.id, filtro.fecha)) });
  } catch (error) {
    return res.status(500).json({ error: "No se pudo borrar la hoja" });
  }
};

// GET /api/journal/hojas  Lo escrito en todas las hojas extra (sin fotos), para
// exportar. `n` es el número de hoja dentro de su día (la primera extra es la 2).
export const textosHojas = async (req, res) => {
  try {
    const lista = await JournalHoja.find({ usuario: req.user.id })
      .select("fecha texto conTexto")
      .sort({ fecha: 1, _id: 1 })
      .limit(MAX_LISTADO * MAX_HOJAS);
    const cuenta = new Map();
    const hojas = [];
    for (const h of lista) {
      const n = (cuenta.get(h.fecha) || 1) + 1;
      cuenta.set(h.fecha, n);
      if (String(h.texto || "").trim()) hojas.push({ fecha: h.fecha, n, texto: h.texto });
    }
    return res.status(200).json({ hojas });
  } catch (error) {
    return res.status(500).json({ error: "No se pudieron leer las hojas" });
  }
};
