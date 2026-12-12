import Recorrido from "../models/recorridoModel.js";

export const esFecha = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
export const esMes = (v) => /^\d{4}-\d{2}$/.test(String(v || ""));
const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

export const MAX_PUNTOS_RUTA = 500;
// Cuántos recorridos (sin trazado) viajan en la carga general. Es liviano:
// ~80 bytes cada uno. Alcanza para muchos años de historial.
export const MAX_RESUMEN = 5000;
// Cuántos recorridos CON trazado se mandan cuando no se pide un mes (versiones
// viejas de la app y la web, que los piden todos juntos).
export const MAX_CON_RUTA_SIN_MES = 100;

// Firma estable de una caminata: la identifica y sirve para marcarla como
// borrada (tombstone).
export const firmaCaminata = (c) => `${c?.fecha}|${Math.round(num(c?.metros))}|${num(c?.secs)}`;

// Deja un recorrido con la forma y los límites que guardamos. null si no sirve.
export const limpiarCaminata = (c) => {
  if (!c || !esFecha(c.fecha)) return null;
  const ruta = Array.isArray(c.ruta)
    ? c.ruta
        .filter((p) => p && Number.isFinite(Number(p.latitude)) && Number.isFinite(Number(p.longitude)))
        .slice(0, MAX_PUNTOS_RUTA)
        .map((p) => ({ latitude: Number(p.latitude), longitude: Number(p.longitude) }))
    : undefined;
  return {
    fecha: c.fecha,
    metros: num(c.metros),
    secs: num(c.secs),
    tipo: ["caminata", "carrera", "bici"].includes(c.tipo) ? c.tipo : "caminata",
    kcal: num(c.kcal),
    ruta,
  };
};

const sinRuta = (r) => ({
  fecha: r.fecha,
  metros: r.metros,
  secs: r.secs,
  tipo: r.tipo || "caminata",
  kcal: r.kcal || 0,
  conRuta: (r.puntos || 0) > 1,
});

const conRuta = (r) => ({
  fecha: r.fecha,
  metros: r.metros,
  secs: r.secs,
  tipo: r.tipo || "caminata",
  kcal: r.kcal || 0,
  ruta: (r.ruta || []).map((p) => ({ latitude: p.latitude, longitude: p.longitude })),
});

// Guarda recorridos en la colección sin duplicar (la lista viene del más nuevo
// al más viejo). Los que ya existen no se tocan, salvo para completarles el
// trazado si no lo tenían. `borradas` son firmas que no deben volver.
// Devuelve las firmas que quedaron atendidas (guardadas o ya existentes).
export const guardarRecorridos = async (usuario, lista, borradas = new Set()) => {
  const base = Date.now();
  const ops = [];
  const firmas = [];
  const vistas = new Set();
  (Array.isArray(lista) ? lista : []).forEach((crudo, i) => {
    const c = limpiarCaminata(crudo);
    if (!c) return;
    const firma = firmaCaminata(c);
    if (vistas.has(firma)) return;
    vistas.add(firma);
    firmas.push(firma);
    if (borradas.has(firma)) return; // borrada a propósito: no vuelve
    const puntos = c.ruta ? c.ruta.length : 0;
    const nuevo = { fecha: c.fecha, metros: c.metros, secs: c.secs, tipo: c.tipo, kcal: c.kcal, puntos, creado: base - i };
    if (puntos > 1) nuevo.ruta = c.ruta;
    ops.push({ updateOne: { filter: { usuario, firma }, update: { $setOnInsert: nuevo }, upsert: true } });
    if (puntos > 1) {
      // Ya existía pero sin trazado (p. ej. cargada sin GPS): se lo completamos.
      ops.push({
        updateOne: {
          filter: { usuario, firma, puntos: { $not: { $gt: 1 } } },
          update: { $set: { ruta: c.ruta, puntos } },
        },
      });
    }
  });
  if (ops.length) {
    try {
      await Recorrido.bulkWrite(ops, { ordered: true });
    } catch (err) {
      // Dos pedidos a la vez pueden querer crear el mismo recorrido: el índice
      // único frena al segundo. Reintentando ya lo encuentra creado.
      const duplicado = err?.code === 11000 || (err?.writeErrors || []).some((w) => (w?.code ?? w?.err?.code) === 11000);
      if (!duplicado) throw err;
      await Recorrido.bulkWrite(ops, { ordered: true });
    }
  }
  return firmas;
};

// Todos los recorridos de un usuario SIN el trazado (más nuevo primero).
export const resumenDe = async (usuario) => {
  const docs = await Recorrido.find({ usuario })
    .select("-ruta")
    .sort({ fecha: -1, creado: -1 })
    .limit(MAX_RESUMEN)
    .lean();
  return docs.map(sinRuta);
};

// Recorridos CON trazado: los de un mes ("YYYY-MM") o, sin mes, los últimos.
export const conRutaDe = async (usuario, mes) => {
  const filtro = { usuario, puntos: { $gt: 1 } };
  if (esMes(mes)) filtro.fecha = { $gte: `${mes}-01`, $lte: `${mes}-31` };
  let q = Recorrido.find(filtro).sort({ fecha: -1, creado: -1 });
  if (!esMes(mes)) q = q.limit(MAX_CON_RUTA_SIN_MES);
  const docs = await q.lean();
  return docs.map(conRuta);
};

// Para los retos: recorridos (sin trazado) de varios usuarios dentro de un
// rango de fechas. Junta la colección nueva con lo que todavía quede solo en el
// documento viejo de Salud (usuarios que no abrieron la app desde el cambio),
// sin contar dos veces el mismo. Devuelve Map(usuarioId -> [{fecha, metros, tipo}]).
export const caminatasPorUsuario = async (userIds, saludDocs, inicio, fin) => {
  const mapa = new Map();
  const firmasDe = new Map();
  const sumar = (uid, c) => {
    const k = String(uid);
    if (!mapa.has(k)) {
      mapa.set(k, []);
      firmasDe.set(k, new Set());
    }
    const firma = firmaCaminata(c);
    if (firmasDe.get(k).has(firma)) return;
    firmasDe.get(k).add(firma);
    mapa.get(k).push({ fecha: c.fecha, metros: c.metros, tipo: c.tipo || "caminata" });
  };
  const filtro = { usuario: { $in: userIds } };
  if (esFecha(inicio) && esFecha(fin)) filtro.fecha = { $gte: inicio, $lte: fin };
  const docs = await Recorrido.find(filtro).select("usuario fecha metros secs tipo").lean();
  docs.forEach((d) => sumar(d.usuario, d));
  (saludDocs || []).forEach((s) => {
    (s?.caminatas || []).forEach((c) => {
      if (c && esFecha(c.fecha)) sumar(s.usuario, c);
    });
  });
  return mapa;
};
