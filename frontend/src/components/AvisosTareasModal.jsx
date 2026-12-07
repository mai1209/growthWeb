import { useEffect, useState } from "react";
import { FiX } from "react-icons/fi";
import style from "../style/Tarea.module.css";
import {
  MINUTOS_RAPIDOS,
  guardarConfigAvisos,
  leerConfigAvisos,
  textoAviso,
} from "../utils/avisos";
import { sonarAviso } from "./TaskReminders";

// Config de avisos de tareas de este navegador. Cada cambio se guarda al toque.

const estadoPermiso = () =>
  typeof Notification === "undefined" ? "sin-soporte" : Notification.permission;

function AvisosTareasModal({ onClose }) {
  const [config, setConfig] = useState(leerConfigAvisos);
  const [otro, setOtro] = useState(() => !MINUTOS_RAPIDOS.includes(leerConfigAvisos().minutosAntes));
  const [permiso, setPermiso] = useState(estadoPermiso);

  useEffect(() => {
    const alTeclear = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [onClose]);

  const guardar = (cambios) => setConfig(guardarConfigAvisos({ ...config, ...cambios }));

  const pedirPermiso = async () => {
    try {
      setPermiso(await Notification.requestPermission());
    } catch {
      setPermiso(estadoPermiso());
    }
  };

  const alPrender = (prendido) => {
    guardar({ avisarAntesTarea: prendido });
    if (prendido && permiso === "default") pedirPermiso();
  };

  return (
    <div className={style.taskModalOverlay} role="presentation" onMouseDown={onClose}>
      <section
        className={`${style.taskModal} ${style.avisosModal}`}
        role="dialog"
        aria-modal="true"
        aria-label="Avisos de tareas"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className={style.taskModalHeader}>
          <h2>Avisos de tareas</h2>
          <button type="button" className={style.closeModalButton} onClick={onClose} aria-label="Cerrar">
            <FiX />
          </button>
        </div>

        <div className={style.taskForm}>
          <label className={style.repeatToggle}>
            <input
              type="checkbox"
              checked={config.avisarAntesTarea}
              onChange={(e) => alPrender(e.target.checked)}
            />
            <span>Avisarme de las tareas que tienen hora</span>
          </label>

          {config.avisarAntesTarea ? (
            <div className={style.formField}>
              <span>Cuándo</span>
              <div className={style.momentoGrid}>
                {MINUTOS_RAPIDOS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`${style.momentoButton} ${
                      !otro && config.minutosAntes === m ? style.momentoButtonActive : ""
                    }`}
                    onClick={() => {
                      setOtro(false);
                      guardar({ minutosAntes: m });
                    }}
                  >
                    {textoAviso(m)}
                  </button>
                ))}
                <button
                  type="button"
                  className={`${style.momentoButton} ${otro ? style.momentoButtonActive : ""}`}
                  onClick={() => setOtro(true)}
                >
                  Otro
                </button>
              </div>
              {otro ? (
                <div className={style.horaRow}>
                  <input
                    type="number"
                    min="0"
                    max="10080"
                    inputMode="numeric"
                    className={style.avisoInput}
                    aria-label="Minutos antes"
                    value={config.minutosAntes}
                    onChange={(e) =>
                      guardar({
                        minutosAntes: Math.min(10080, Math.max(0, parseInt(e.target.value, 10) || 0)),
                      })
                    }
                  />
                  <span className={style.horaHint}>minutos antes</span>
                </div>
              ) : null}
              <p className={style.prioridadAyuda}>
                Es el aviso por defecto. En cada tarea podés elegir otro.
              </p>
            </div>
          ) : (
            <p className={style.prioridadAyuda}>
              Con esto apagado solo te avisan las tareas a las que les elegiste un aviso propio.
            </p>
          )}

          <div className={style.avisosFila}>
            <label className={style.repeatToggle}>
              <input
                type="checkbox"
                checked={config.sonido}
                onChange={(e) => guardar({ sonido: e.target.checked })}
              />
              <span>Con sonido</span>
            </label>
            <button type="button" className={style.avisosLinkBtn} onClick={sonarAviso}>
              Probar sonido
            </button>
          </div>

          {permiso === "default" ? (
            <button type="button" className={style.avisosPermisoBtn} onClick={pedirPermiso}>
              Permitir notificaciones del navegador
            </button>
          ) : null}
          {permiso === "denied" ? (
            <p className={style.prioridadAyuda}>
              El navegador tiene bloqueadas las notificaciones de Growth. Igual vas a ver el aviso
              dentro de la página. Se habilitan desde el candado de la barra de direcciones.
            </p>
          ) : null}

          <p className={style.prioridadAyuda}>
            Te avisa mientras tengas Growth abierto en una pestaña. Con la web cerrada te avisa la
            app del teléfono.
          </p>
        </div>
      </section>
    </div>
  );
}

export default AvisosTareasModal;
