import { filterTasksForDate, isTaskCompletedOnDate } from "./tasks";
import { getIsoDate } from "./finance";

// Avisos de tareas con hora. Cada tarea puede traer su propio aviso
// (task.avisoMinutos) y, si no, usa el aviso por defecto de este navegador.
//   null = por defecto · -1 = sin aviso · 0 o más = minutos antes

const KEY = "gm_avisos_tareas";
export const EVENTO_CONFIG = "gm:avisos-config";
export const EVENTO_TAREAS = "gm:tareas-cambiaron";

export const AVISO_DEFAULTS = {
  avisarAntesTarea: false, // interruptor general
  minutosAntes: 10, // aviso por defecto
  sonido: true,
};

// Opciones rápidas (el resto se escribe a mano con "Otro").
export const MINUTOS_RAPIDOS = [0, 5, 10, 30, 60];

export const leerConfigAvisos = () => {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? { ...AVISO_DEFAULTS, ...JSON.parse(raw) } : { ...AVISO_DEFAULTS };
  } catch {
    return { ...AVISO_DEFAULTS };
  }
};

export const guardarConfigAvisos = (config) => {
  const limpia = {
    avisarAntesTarea: Boolean(config.avisarAntesTarea),
    minutosAntes: Math.max(0, Math.round(Number(config.minutosAntes)) || 0),
    sonido: config.sonido !== false,
  };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(limpia));
  } catch {
    // sin almacenamiento: la config vale solo para esta visita
  }
  window.dispatchEvent(new Event(EVENTO_CONFIG));
  return limpia;
};

// La pantalla de Tareas comparte su lista con el avisador (así no espera a la
// próxima recarga para enterarse de una tarea nueva o completada).
export const publicarTareas = (tasks) => {
  window.dispatchEvent(new CustomEvent(EVENTO_TAREAS, { detail: tasks }));
};

export const esHoraExacta = (horario) => /^\d{1,2}:\d{2}$/.test(String(horario || ""));

// "A la hora", "10 min antes", "1 hora antes", "1 h 30 min antes"
export const textoAviso = (minutos) => {
  const m = Number(minutos);
  if (!Number.isFinite(m) || m < 0) return "Sin aviso";
  if (m === 0) return "A la hora";
  if (m < 60) return `${m} min antes`;
  const horas = Math.floor(m / 60);
  const resto = m % 60;
  if (!resto) return `${horas} ${horas === 1 ? "hora" : "horas"} antes`;
  return `${horas} h ${resto} min antes`;
};

// Minutos de aviso que le tocan a una tarea, o null si no hay que avisar.
export const minutosDeAviso = (task, config = AVISO_DEFAULTS) => {
  const propio = task?.avisoMinutos;
  if (propio !== null && propio !== undefined && Number.isFinite(Number(propio))) {
    return Number(propio) < 0 ? null : Number(propio);
  }
  if (!config.avisarAntesTarea) return null;
  const general = Number(config.minutosAntes);
  return Number.isFinite(general) && general >= 0 ? general : 10;
};

const addDays = (date, n) => {
  const d = new Date(date);
  d.setDate(d.getDate() + n);
  return d;
};

// Avisos de hoy y mañana (mañana cuenta por los avisos que cruzan la medianoche).
// Devuelve [{ clave, task, cuando, disparo, minutos }] ordenados por disparo.
export const proximosAvisos = (tasks = [], config = AVISO_DEFAULTS, ahora = new Date()) => {
  const base = new Date(ahora);
  base.setHours(0, 0, 0, 0);
  const lista = [];
  for (let d = 0; d < 2; d += 1) {
    const dia = addDays(base, d);
    const iso = getIsoDate(dia);
    for (const task of filterTasksForDate(tasks, dia)) {
      if (!esHoraExacta(task.horario)) continue;
      if (isTaskCompletedOnDate(task, dia)) continue;
      const minutos = minutosDeAviso(task, config);
      if (minutos === null) continue;
      const [hh, mm] = task.horario.split(":").map(Number);
      const cuando = new Date(dia);
      cuando.setHours(hh, mm, 0, 0);
      const disparo = new Date(cuando.getTime() - minutos * 60000);
      lista.push({
        clave: `${task._id}|${iso}|${task.horario}|${minutos}`,
        task,
        cuando,
        disparo,
        minutos,
      });
    }
  }
  return lista.sort((a, b) => a.disparo - b.disparo);
};

// Un aviso "toca" desde su disparo hasta un minuto después de la hora de la
// tarea: si abrís la web cuando faltan 2 minutos, igual te avisa.
export const tocaAvisar = (aviso, ahora = new Date()) =>
  ahora >= aviso.disparo && ahora.getTime() <= aviso.cuando.getTime() + 60000;

// "ahora" o "en 10 min" según lo que falta de verdad.
export const cuantoFalta = (cuando, ahora = new Date()) => {
  const min = Math.round((cuando.getTime() - ahora.getTime()) / 60000);
  if (min <= 0) return "ahora";
  if (min < 60) return `en ${min} min`;
  const horas = Math.floor(min / 60);
  const resto = min % 60;
  return resto ? `en ${horas} h ${resto} min` : `en ${horas} ${horas === 1 ? "hora" : "horas"}`;
};

// ---- Registro de avisos ya mostrados (para no repetir al recargar ni entre pestañas)
const KEY_HECHOS = "gm_avisos_tareas_hechos";

export const yaSeAviso = (clave) => {
  try {
    const hechos = JSON.parse(window.localStorage.getItem(KEY_HECHOS) || "{}");
    return Boolean(hechos[clave]);
  } catch {
    return false;
  }
};

export const marcarAvisado = (clave, ahora = new Date()) => {
  try {
    const hechos = JSON.parse(window.localStorage.getItem(KEY_HECHOS) || "{}");
    const limite = ahora.getTime() - 3 * 24 * 3600 * 1000;
    const vigentes = {};
    Object.entries(hechos).forEach(([k, t]) => {
      if (Number(t) > limite) vigentes[k] = t;
    });
    vigentes[clave] = ahora.getTime();
    window.localStorage.setItem(KEY_HECHOS, JSON.stringify(vigentes));
  } catch {
    // sin almacenamiento: a lo sumo se repite un aviso al recargar
  }
};
