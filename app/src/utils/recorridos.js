// Recorridos (caminatas, carreras, salidas en bici). El historial completo vive
// en el servidor; el teléfono guarda una copia de los últimos (para verlos sin
// conexión) y los que todavía no pudo subir.

const n = (v) => {
  const x = Number(v);
  return Number.isFinite(x) && x >= 0 ? x : 0;
};

// Misma firma que usa el servidor: identifica a un recorrido.
export const firmaDe = (c) => `${c?.fecha}|${Math.round(n(c?.metros))}|${n(c?.secs)}`;

export const rutaDe = (c) => (Array.isArray(c?.ruta) && c.ruta.length > 1 ? c.ruta : null);

// ¿Tiene mapa? Lo tiene si trae el trazado o si el servidor avisa que lo guarda.
export const tieneRuta = (c) => !!rutaDe(c) || !!c?.conRuta;

// Cuántos recorridos quedan guardados en el teléfono (los más nuevos).
export const MAX_LOCALES = 50;

// Une dos listas sin repetir recorridos, del más nuevo al más viejo. Los datos
// de `base` mandan; de `entrantes` se toma lo que a `base` le falte (el
// trazado, las calorías). Con `delServidor`, lo entrante queda marcado como ya
// subido. Si no cambia nada devuelve la misma lista (`base`).
export const fusionar = (base, entrantes, delServidor = false) => {
  const lista = Array.isArray(base) ? base : [];
  const mapa = new Map();
  let cambio = false;
  lista.forEach((c) => {
    const k = firmaDe(c);
    if (mapa.has(k)) cambio = true; // repetido en la base: queda uno solo
    else mapa.set(k, c);
  });
  (Array.isArray(entrantes) ? entrantes : []).forEach((c) => {
    if (!c || !c.fecha) return;
    const k = firmaDe(c);
    const ya = mapa.get(k);
    const subido = delServidor || !!c.sub;
    if (!ya) {
      mapa.set(k, subido ? { ...c, sub: true } : c);
      cambio = true;
      return;
    }
    const falta = {};
    if (!rutaDe(ya) && rutaDe(c)) falta.ruta = c.ruta;
    if (!ya.conRuta && c.conRuta) falta.conRuta = true;
    if (!ya.sub && subido) falta.sub = true;
    if (!ya.tipo && c.tipo) falta.tipo = c.tipo;
    if (!n(ya.kcal) && n(c.kcal)) falta.kcal = c.kcal;
    if (Object.keys(falta).length) {
      mapa.set(k, { ...ya, ...falta });
      cambio = true;
    }
  });
  if (!cambio) return lista;
  return [...mapa.values()]
    .map((c, i) => ({ c, i }))
    .sort((a, b) => String(b.c.fecha || "").localeCompare(String(a.c.fecha || "")) || a.i - b.i)
    .map((x) => x.c);
};

// Lo que se guarda en el teléfono: los últimos (con su trazado) y, además,
// cualquiera que todavía no se haya subido.
export const paraGuardarLocal = (lista) =>
  (Array.isArray(lista) ? lista : []).filter((c, i) => i < MAX_LOCALES || !c.sub);

// Recorridos que faltan subir, con la forma que espera el servidor.
export const pendientesDe = (lista) =>
  (Array.isArray(lista) ? lista : [])
    .filter((c) => c && c.fecha && !c.sub && n(c.metros) > 0)
    .map((c) => ({
      fecha: c.fecha,
      metros: c.metros,
      secs: c.secs,
      tipo: c.tipo || "caminata",
      kcal: n(c.kcal),
      ...(rutaDe(c) ? { ruta: c.ruta } : {}),
    }));

// Marca como subidos los recorridos cuyas firmas atendió el servidor.
export const marcarSubidos = (lista, firmas) => {
  const set = new Set(firmas || []);
  if (!set.size) return lista;
  let cambio = false;
  const next = lista.map((c) => {
    if (c.sub || !set.has(firmaDe(c))) return c;
    cambio = true;
    return { ...c, sub: true };
  });
  return cambio ? next : lista;
};

const formaLegado = (c) => ({
  fecha: c.fecha,
  metros: c.metros,
  secs: c.secs,
  tipo: c.tipo || "caminata",
  kcal: n(c.kcal),
  ...(rutaDe(c) ? { ruta: c.ruta } : {}),
});

const TANDA = 20; // recorridos por pedido (cada uno puede traer 500 puntos)

// Sube los recorridos de `lista` que todavía no están en el servidor y devuelve
// las firmas que el servidor atendió ([] si no se pudo: se reintenta después).
// `servicio` es saludService.
export const subirPendientes = async (lista, servicio) => {
  const pend = pendientesDe(lista);
  if (!pend.length) return [];
  const firmas = [];
  try {
    for (let i = 0; i < pend.length; i += TANDA) {
      const { data } = await servicio.guardarRecorridos(pend.slice(i, i + TANDA));
      firmas.push(...(Array.isArray(data?.firmas) ? data.firmas : []));
    }
  } catch (err) {
    const estado = err?.response?.status;
    if (estado === 404 || estado === 405) {
      // El servidor todavía no tiene el historial nuevo: se sube como antes (la
      // lista de los últimos). Primero traemos lo que ya tiene con su trazado,
      // así no pisamos nada; si eso falla, no se manda nada.
      try {
        const { data } = await servicio.recorridos();
        const completos = fusionar(lista, Array.isArray(data?.recorridos) ? data.recorridos : [], true);
        await servicio.update({ caminatas: completos.slice(0, MAX_LOCALES).map(formaLegado) });
      } catch {
        /* se reintenta la próxima vez */
      }
    }
  }
  return firmas;
};
