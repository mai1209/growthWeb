// Avisos de tareas con hora. Cada tarea puede traer su propio aviso
// (task.avisoMinutos) y, si no, usa el aviso por defecto de este teléfono.
//   null = por defecto · -1 = sin aviso · 0 o más = minutos antes

// Opciones rápidas (el resto se escribe a mano con "Otro").
export const MINUTOS_RAPIDOS = [0, 5, 10, 30, 60];

// Tope: una semana antes.
export const AVISO_MAX_MINUTOS = 7 * 24 * 60;

export const limpiarMinutos = (valor) =>
  Math.min(AVISO_MAX_MINUTOS, Math.max(0, parseInt(valor, 10) || 0));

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

// "ahora", "en 10 min", "en 1 hora": para el título de la notificación.
export const textoFalta = (minutos) => {
  const m = Number(minutos) || 0;
  if (m <= 0) return "ahora";
  if (m < 60) return `en ${m} min`;
  const horas = Math.floor(m / 60);
  const resto = m % 60;
  return resto ? `en ${horas} h ${resto} min` : `en ${horas} ${horas === 1 ? "hora" : "horas"}`;
};

// Aviso propio de una tarea ya guardada: null, -1 o minutos.
export const avisoPropio = (task) => {
  const v = task?.avisoMinutos;
  if (v === null || v === undefined || !Number.isFinite(Number(v))) return null;
  return Number(v) < 0 ? -1 : Number(v);
};

// Minutos de aviso que le tocan a una tarea, o null si no hay que avisar.
export const minutosDeAviso = (task, settings = {}) => {
  const propio = avisoPropio(task);
  if (propio !== null) return propio < 0 ? null : propio;
  if (!settings.avisarAntesTarea) return null;
  const general = Number(settings.minutosAntes);
  return Number.isFinite(general) && general >= 0 ? general : 10;
};
