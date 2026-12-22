import Journal from "../models/journalModel.js";
import JournalConfig from "../models/journalConfigModel.js";
import JournalHoja from "../models/journalHojaModel.js";
import JournalCollage from "../models/journalCollageModel.js";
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
// Collages guardados (grupos de fotos con nombre) por usuario.
const MAX_COLLAGES = 12;
const MAX_NOMBRE = 40;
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
  collage: h.collage || "",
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

// ---- Collages guardados ----
const serializeCollage = (c, conFotos = false) => ({
  id: String(c._id),
  nombre: c.nombre || "",
  nFotos: Number(c.nFotos) || 0,
  ...(conFotos ? { fotos: Array.isArray(c.fotos) ? c.fotos.map(serializeFoto) : [] } : {}),
});

const nombreLimpio = (valor) => String(valor || "").replace(/\s+/g, " ").trim().slice(0, MAX_NOMBRE);

// Qué collage quiere mostrar una hoja, tal como llega en un guardado:
// "" (sin elegir), "propio" (sus fotos) o el id de un collage del usuario.
// Devuelve undefined si no vino nada o lo que vino no sirve (no se toca).
const eleccionDeCollage = async (usuario, valor) => {
  if (typeof valor !== "string") return undefined;
  if (valor === "" || valor === "propio") return valor;
  if (!esIdHoja(valor)) return undefined;
  return (await JournalCollage.exists({ _id: valor, usuario })) ? valor : undefined;
};

// Un collage duplicado comparte las imágenes con su original: antes de borrar
// una del almacenamiento hay que ver que no la siga usando otro collage.
const ES_DEL_ALMACEN = /^https:\/\/[^/]+\.blob\.vercel-storage\.com\//i;
const borrarSiNadieLaUsa = async (usuario, url) => {
  if (!ES_DEL_ALMACEN.test(String(url || ""))) return;
  if (await JournalCollage.exists({ usuario, "fotos.url": url })) return;
  await borrarImagen(url);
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
  // Qué collage muestra la primera hoja ("" | "propio" | id de uno guardado).
  collage: e.collage || "",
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
// las fotos de cada hoja se piden al abrirla) y los collages guardados (nombre
// y cantidad; sus fotos se piden al mostrarlos) con cuál está fijado.
export const getJournal = async (req, res) => {
  try {
    const fecha = String(req.query.fecha || "");
    const conFotos = Boolean(req.query.fotos) && esFecha(fecha);
    const [entradas, config, delDia, escritas, hojas, collages] = await Promise.all([
      Journal.find({ usuario: req.user.id }).select(SIN_IMAGENES).sort({ fecha: -1 }).limit(MAX_LISTADO),
      JournalConfig.findOne({ usuario: req.user.id }),
      conFotos ? Journal.findOne({ usuario: req.user.id, fecha }).select("fotos") : null,
      hojasEscritasDe(req.user.id),
      conFotos
        ? JournalHoja.find({ usuario: req.user.id, fecha })
            .select("texto nFotos collage")
            .sort({ _id: 1 })
            .limit(MAX_HOJAS)
        : null,
      conFotos
        ? JournalCollage.find({ usuario: req.user.id }).select("nombre nFotos").sort({ _id: 1 }).limit(MAX_COLLAGES)
        : null,
    ]);
    const fijado = String(config?.collageFijado || "");
    const fotosDeHoy = conFotos ? (Array.isArray(delDia?.fotos) ? delDia.fotos : []) : null;
    return res.status(200).json({
      ...armarRespuesta(entradas, fecha, fotosDeHoy, escritas),
      ...(hojas ? { hojas: hojas.map((h) => serializeHoja(h)) } : {}),
      ...(collages
        ? {
            collages: collages.map((c) => serializeCollage(c)),
            // Solo vale si ese collage sigue existiendo.
            fijado: collages.some((c) => String(c._id) === fijado) ? fijado : "",
          }
        : {}),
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

// PUT /api/journal  { fecha, animo, gratitud, mejor, distinto, libre, collage }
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

    const collage = await eleccionDeCollage(req.user.id, req.body.collage);
    if (collage !== undefined) cambios.collage = collage;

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

// Dónde va (o de dónde sale) una foto: la primera hoja del día, una hoja extra
// o un collage guardado. `datos` trae { fecha, hoja, collage }. Devuelve
// { error } si lo que llegó no sirve.
const lugarDeFotos = (usuario, datos) => {
  const collageId = datos.collage ? String(datos.collage) : "";
  const hojaId = datos.hoja ? String(datos.hoja) : "";
  const fecha = String(datos.fecha || "");
  if (collageId) {
    if (!esIdHoja(collageId)) return { error: "Collage inválido" };
    return { Modelo: JournalCollage, filtro: { _id: collageId, usuario }, aparte: true, falta: "Ese collage ya no existe" };
  }
  if (!esFecha(fecha)) return { error: "Fecha inválida" };
  if (hojaId) {
    if (!esIdHoja(hojaId)) return { error: "Hoja inválida" };
    return { Modelo: JournalHoja, filtro: { _id: hojaId, usuario, fecha }, aparte: true, falta: "Esa hoja ya no existe" };
  }
  // La primera hoja es la entrada del día: si no existe, se crea al pegar la foto.
  return { Modelo: Journal, filtro: { usuario, fecha }, aparte: false, fecha };
};

// POST /api/journal/foto  { fecha, imagen (data URI), x, y, w, rot, ar[, hoja | collage] }
// Sube la foto y la pega en un collage: el de la primera hoja de ese día, el de
// una hoja extra (`hoja`) o un collage guardado (`collage`). Devuelve la foto creada.
export const subirFoto = async (req, res) => {
  let url = "";
  try {
    const lugar = lugarDeFotos(req.user.id, req.body);
    if (lugar.error) return res.status(400).json({ error: lugar.error });

    const imagen = req.body.imagen;
    if (typeof imagen !== "string" || !/^data:image\/(?:png|jpe?g|webp|gif);base64,/i.test(imagen)) {
      return res.status(400).json({ error: "La imagen no es válida" });
    }
    if (imagen.length > MAX_IMAGEN) {
      return res.status(413).json({ error: "La foto es demasiado pesada" });
    }

    const [actual, config] = await Promise.all([
      lugar.Modelo.findOne(lugar.filtro).select(SIN_IMAGENES),
      lugar.aparte ? null : JournalConfig.findOne({ usuario: req.user.id }),
    ]);
    if (lugar.aparte && !actual) return res.status(404).json({ error: lugar.falta });
    const fotos = Array.isArray(actual?.fotos) ? actual.fotos : [];
    if (fotos.length >= MAX_FOTOS) {
      return res.status(400).json({ error: `Podés pegar hasta ${MAX_FOTOS} fotos por hoja` });
    }

    // Si el almacenamiento no está o rechaza la subida, subirImagen devuelve la
    // misma imagen y queda guardada adentro: la foto nunca se pierde.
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

    if (lugar.aparte) {
      const quedo = await lugar.Modelo.findOneAndUpdate(lugar.filtro, { $push: { fotos: foto }, $inc: { nFotos: 1 } });
      if (!quedo) {
        // Se borró mientras subía la foto.
        await borrarImagen(url);
        return res.status(404).json({ error: lugar.falta });
      }
    } else {
      await Journal.findOneAndUpdate(
        lugar.filtro,
        { $push: { fotos: foto }, $setOnInsert: alCrearEntrada(req.user.id, lugar.fecha, config) },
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

// DELETE /api/journal/foto/:fecha/:id[?hoja=ID | ?collage=ID]  Saca la foto (de
// la primera hoja, de la hoja extra o del collage guardado indicado) y la borra
// del almacenamiento.
export const quitarFoto = async (req, res) => {
  try {
    const id = String(req.params.id || "").slice(0, 40);
    const lugar = lugarDeFotos(req.user.id, { fecha: req.params.fecha, hoja: req.query.hoja, collage: req.query.collage });
    if (lugar.error || !id) return res.status(400).json({ error: lugar.error || "Datos inválidos" });

    // Devuelve el documento como estaba ANTES de sacarla: de ahí sale la URL.
    const previa = await lugar.Modelo.findOneAndUpdate(
      { ...lugar.filtro, "fotos.id": id },
      { $pull: { fotos: { id } }, ...(lugar.aparte ? { $inc: { nFotos: -1 } } : {}) }
    );
    const foto = Array.isArray(previa?.fotos) ? previa.fotos.find((f) => f.id === id) : null;
    if (foto?.url) await borrarSiNadieLaUsa(req.user.id, foto.url);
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

// PUT /api/journal/hoja/:fecha/:id  { texto, fotos, collage }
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
    const collage = await eleccionDeCollage(req.user.id, req.body.collage);
    if (collage !== undefined) set.collage = collage;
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
      if (foto?.url) await borrarSiNadieLaUsa(req.user.id, foto.url);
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

// ---- Collages guardados: fotos con nombre que se repiten en los días que se quiera ----

// Filtro de un collage del usuario, o null si el id no sirve.
const filtroCollage = (req) => {
  const id = String(req.params.id || "");
  return esIdHoja(id) ? { _id: id, usuario: req.user.id } : null;
};

// POST /api/journal/collages  { nombre, fecha[, hoja] }
// Guarda como collage las fotos propias de esa hoja (las saca de la hoja: pasan
// a vivir en el collage) y deja la hoja mostrándolo. Si la hoja no tiene fotos,
// el collage nace vacío.
export const crearCollage = async (req, res) => {
  try {
    const nombre = nombreLimpio(req.body.nombre);
    if (!nombre) return res.status(400).json({ error: "Ponele un nombre al collage" });
    const lugar = lugarDeFotos(req.user.id, { fecha: req.body.fecha, hoja: req.body.hoja });
    if (lugar.error) return res.status(400).json({ error: lugar.error });

    const [cuantos, config] = await Promise.all([
      JournalCollage.countDocuments({ usuario: req.user.id }),
      lugar.aparte ? null : JournalConfig.findOne({ usuario: req.user.id }),
    ]);
    if (cuantos >= MAX_COLLAGES) {
      return res.status(400).json({ error: `Podés guardar hasta ${MAX_COLLAGES} collages` });
    }

    // Saca las fotos de la hoja en un solo paso (devuelve cómo estaba antes):
    // así una foto que se esté subiendo justo ahora no se pierde en el camino.
    const previa = lugar.aparte
      ? await lugar.Modelo.findOneAndUpdate(lugar.filtro, { $set: { fotos: [], nFotos: 0 } })
      : await Journal.findOneAndUpdate(
          lugar.filtro,
          { $set: { fotos: [] }, $setOnInsert: alCrearEntrada(req.user.id, lugar.fecha, config) },
          { upsert: true }
        );
    if (lugar.aparte && !previa) return res.status(404).json({ error: lugar.falta });

    const fotos = (Array.isArray(previa?.fotos) ? previa.fotos : []).map(serializeFoto);
    let collage;
    try {
      collage = await JournalCollage.create({ usuario: req.user.id, nombre, fotos, nFotos: fotos.length });
    } catch (error) {
      // No se pudo guardar: las fotos vuelven a su hoja.
      if (fotos.length) {
        await lugar.Modelo.findOneAndUpdate(lugar.filtro, {
          $push: { fotos: { $each: fotos } },
          ...(lugar.aparte ? { $inc: { nFotos: fotos.length } } : {}),
        });
      }
      throw error;
    }
    const id = String(collage._id);
    await lugar.Modelo.findOneAndUpdate(lugar.filtro, { $set: { collage: id } });
    return res.status(201).json({ collage: serializeCollage({ _id: id, nombre, nFotos: fotos.length, fotos }, true) });
  } catch (error) {
    return res.status(500).json({ error: "No se pudo guardar el collage" });
  }
};

// GET /api/journal/collages/:id  El collage completo, con sus fotos.
export const getCollage = async (req, res) => {
  try {
    const filtro = filtroCollage(req);
    if (!filtro) return res.status(400).json({ error: "Datos inválidos" });
    const collage = await JournalCollage.findOne(filtro);
    if (!collage) return res.status(404).json({ error: "Ese collage ya no existe" });
    return res.status(200).json({ collage: serializeCollage(collage, true) });
  } catch (error) {
    return res.status(500).json({ error: "No se pudo abrir el collage" });
  }
};

// PUT /api/journal/collages/:id  { nombre, fotos }
// Cambia el nombre y/o dónde quedó cada foto (solo se mueven: agregar y quitar
// van por las rutas de fotos).
export const saveCollage = async (req, res) => {
  try {
    const filtro = filtroCollage(req);
    if (!filtro) return res.status(400).json({ error: "Datos inválidos" });

    const set = {};
    if (typeof req.body.nombre === "string") {
      const nombre = nombreLimpio(req.body.nombre);
      if (!nombre) return res.status(400).json({ error: "Ponele un nombre al collage" });
      set.nombre = nombre;
    }
    const collage = Object.keys(set).length
      ? await JournalCollage.findOneAndUpdate(filtro, { $set: set }).select("_id")
      : await JournalCollage.findOne(filtro).select("_id");
    if (!collage) return res.status(404).json({ error: "Ese collage ya no existe" });

    const movidas = movidasDe(req.body.fotos);
    if (movidas.length) {
      await JournalCollage.bulkWrite(
        movidas.map((f) => ({
          updateOne: { filter: { ...filtro, "fotos.id": f.id }, update: { $set: f.set } },
        })),
        { ordered: false }
      );
    }
    return res.status(200).json({ ok: true, ...(set.nombre ? { nombre: set.nombre } : {}) });
  } catch (error) {
    return res.status(500).json({ error: "No se pudo guardar el collage" });
  }
};

// POST /api/journal/collages/:id/duplicar  { nombre }
// Copia el collage con otro nombre. Las imágenes no se suben de nuevo: las dos
// copias usan las mismas (ver borrarSiNadieLaUsa).
export const duplicarCollage = async (req, res) => {
  try {
    const filtro = filtroCollage(req);
    const nombre = nombreLimpio(req.body.nombre);
    if (!filtro) return res.status(400).json({ error: "Datos inválidos" });
    if (!nombre) return res.status(400).json({ error: "Ponele un nombre al collage" });

    const [cuantos, original] = await Promise.all([
      JournalCollage.countDocuments({ usuario: req.user.id }),
      JournalCollage.findOne(filtro),
    ]);
    if (!original) return res.status(404).json({ error: "Ese collage ya no existe" });
    if (cuantos >= MAX_COLLAGES) {
      return res.status(400).json({ error: `Podés guardar hasta ${MAX_COLLAGES} collages` });
    }
    // Cada foto de la copia lleva su propio id: son fotos distintas que se
    // mueven por separado, aunque muestren la misma imagen.
    const fotos = (Array.isArray(original.fotos) ? original.fotos : [])
      .slice(0, MAX_FOTOS)
      .map((f) => ({ ...serializeFoto(f), id: nuevoIdFoto() }));
    const copia = await JournalCollage.create({ usuario: req.user.id, nombre, fotos, nFotos: fotos.length });
    return res
      .status(201)
      .json({ collage: serializeCollage({ _id: String(copia._id), nombre, nFotos: fotos.length, fotos }, true) });
  } catch (error) {
    return res.status(500).json({ error: "No se pudo duplicar el collage" });
  }
};

// DELETE /api/journal/collages/:id  Borra el collage y sus imágenes. Las hojas
// que lo mostraban vuelven a sus fotos propias, y si era el fijado deja de serlo.
export const borrarCollage = async (req, res) => {
  try {
    const filtro = filtroCollage(req);
    if (!filtro) return res.status(400).json({ error: "Datos inválidos" });
    const collage = await JournalCollage.findOneAndDelete(filtro);
    if (collage) {
      const id = String(collage._id);
      await Promise.all([
        Journal.updateMany({ usuario: req.user.id, collage: id }, { $set: { collage: "propio" } }),
        JournalHoja.updateMany({ usuario: req.user.id, collage: id }, { $set: { collage: "propio" } }),
        JournalConfig.updateOne({ usuario: req.user.id, collageFijado: id }, { $set: { collageFijado: null } }),
      ]);
      for (const foto of Array.isArray(collage.fotos) ? collage.fotos : []) {
        if (foto?.url) await borrarSiNadieLaUsa(req.user.id, foto.url);
      }
    }
    return res.status(200).json({ ok: true });
  } catch (error) {
    return res.status(500).json({ error: "No se pudo borrar el collage" });
  }
};

// PUT /api/journal/collages/fijado  { id }
// Fija un collage (aparece solo en los días y hojas sin fotos propias) o, con
// id vacío, deja de fijar.
export const fijarCollage = async (req, res) => {
  try {
    const id = req.body.id ? String(req.body.id) : "";
    if (id) {
      if (!esIdHoja(id)) return res.status(400).json({ error: "Datos inválidos" });
      if (!(await JournalCollage.exists({ _id: id, usuario: req.user.id }))) {
        return res.status(404).json({ error: "Ese collage ya no existe" });
      }
    }
    await JournalConfig.findOneAndUpdate(
      { usuario: req.user.id },
      { $set: { collageFijado: id || null }, $setOnInsert: { usuario: req.user.id } },
      { upsert: true }
    );
    return res.status(200).json({ fijado: id });
  } catch (error) {
    return res.status(500).json({ error: "No se pudo fijar el collage" });
  }
};
