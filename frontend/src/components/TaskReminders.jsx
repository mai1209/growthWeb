import { useCallback, useEffect, useRef, useState } from "react";
import { FiBell, FiX } from "react-icons/fi";
import { taskService } from "../api";
import {
  EVENTO_CONFIG,
  EVENTO_TAREAS,
  cuantoFalta,
  leerConfigAvisos,
  marcarAvisado,
  proximosAvisos,
  tocaAvisar,
  yaSeAviso,
} from "../utils/avisos";
import style from "../style/TaskReminders.module.css";

// Avisos de tareas con hora. Vive en el layout, así suena en cualquier
// sección mientras Growth esté abierto en una pestaña.

const REVISAR_CADA_MS = 15000;
const RECARGAR_CADA_MS = 5 * 60000;

let audioCtx = null;
const getCtx = () => {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!audioCtx) audioCtx = new AC();
  if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  return audioCtx;
};

// Dos campanitas suaves.
export const sonarAviso = () => {
  try {
    const ctx = getCtx();
    if (!ctx) return;
    [
      [880, 0],
      [1174.66, 0.22],
      [880, 0.75],
      [1174.66, 0.97],
    ].forEach(([freq, start]) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      osc.connect(g);
      g.connect(ctx.destination);
      const t0 = ctx.currentTime + start;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.4, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
      osc.start(t0);
      osc.stop(t0 + 0.5);
    });
  } catch {
    // sin audio: queda el aviso visual
  }
};

const hayToken = () =>
  Boolean(localStorage.getItem("token") || sessionStorage.getItem("token"));

function TaskReminders({ refreshKey }) {
  const [avisos, setAvisos] = useState([]); // carteles visibles
  const tareasRef = useRef([]);
  const configRef = useRef(leerConfigAvisos());

  const revisar = useCallback(() => {
    const ahora = new Date();
    const config = configRef.current;
    const nuevos = proximosAvisos(tareasRef.current, config, ahora).filter(
      (a) => tocaAvisar(a, ahora) && !yaSeAviso(a.clave)
    );
    if (!nuevos.length) return;

    nuevos.forEach((a) => marcarAvisado(a.clave, ahora));
    if (config.sonido) sonarAviso();

    const carteles = nuevos.map((a) => ({
      clave: a.clave,
      titulo: a.task.meta || "Tarea",
      detalle: `Empieza ${cuantoFalta(a.cuando, ahora)} · ${a.task.horario} hs`,
    }));

    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      carteles.forEach((c) => {
        try {
          new Notification(`Tenés una tarea: ${c.titulo}`, { body: c.detalle, tag: c.clave });
        } catch {
          // algunos navegadores no dejan crearla así: queda el cartel
        }
      });
    }

    setAvisos((prev) => [...prev, ...carteles].slice(-4));
  }, []);

  const cargar = useCallback(async () => {
    if (!hayToken()) return;
    try {
      const res = await taskService.getAll({ tipo: "task" });
      tareasRef.current = Array.isArray(res.data) ? res.data : [];
      revisar();
    } catch {
      // sin conexión: se reintenta en la próxima vuelta
    }
  }, [revisar]);

  useEffect(() => {
    cargar();
  }, [cargar, refreshKey]);

  useEffect(() => {
    const alCambiarConfig = () => {
      configRef.current = leerConfigAvisos();
      revisar();
    };
    const alCambiarTareas = (event) => {
      if (!Array.isArray(event.detail)) return;
      tareasRef.current = event.detail;
      revisar();
    };
    const alVolver = () => {
      if (document.visibilityState === "visible") cargar();
    };
    const reloj = window.setInterval(revisar, REVISAR_CADA_MS);
    const recarga = window.setInterval(cargar, RECARGAR_CADA_MS);
    window.addEventListener(EVENTO_CONFIG, alCambiarConfig);
    window.addEventListener(EVENTO_TAREAS, alCambiarTareas);
    window.addEventListener("storage", alCambiarConfig);
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      window.clearInterval(reloj);
      window.clearInterval(recarga);
      window.removeEventListener(EVENTO_CONFIG, alCambiarConfig);
      window.removeEventListener(EVENTO_TAREAS, alCambiarTareas);
      window.removeEventListener("storage", alCambiarConfig);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [cargar, revisar]);

  const cerrar = (clave) => setAvisos((prev) => prev.filter((a) => a.clave !== clave));

  if (!avisos.length) return null;

  return (
    <div className={style.pila} role="status" aria-live="polite">
      {avisos.map((a) => (
        <div key={a.clave} className={style.cartel}>
          <span className={style.icono} aria-hidden="true">
            <FiBell />
          </span>
          <div className={style.texto}>
            <small>Tenés una tarea</small>
            <strong>{a.titulo}</strong>
            <span>{a.detalle}</span>
          </div>
          <button
            type="button"
            className={style.cerrar}
            onClick={() => cerrar(a.clave)}
            aria-label="Cerrar aviso"
          >
            <FiX />
          </button>
        </div>
      ))}
    </div>
  );
}

export default TaskReminders;
