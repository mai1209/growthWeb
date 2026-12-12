import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FiCheck, FiMinus, FiPause, FiPlay, FiPlus, FiRotateCcw, FiVolume2, FiVolumeX } from "react-icons/fi";
import style from "../style/Respiracion.module.css";
import {
  CICLOS_MAX,
  LIENZO,
  METODOS,
  PROPIA_DEFAULT,
  SEGUNDOS_MAX,
  VIAS,
  TIPOS,
  centroDeTexto,
  estadoEn,
  fasesDe,
  limpiarCiclos,
  limpiarPropia,
  metodoPorId,
  ritmoDe,
  segundosDeCiclo,
  suavizar,
  textoDuracion,
  textoVia,
  tramosDe,
} from "../utils/respiracion";

// Respiración guiada: elegís un ritmo y seguís el punto. Todo queda en este
// navegador (método, repeticiones, ritmo propio y sonido).

const KEY = "gm_respiracion";
const PREPARACION_MS = 3000;

const leerPrefs = () => {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) || "{}");
    return {
      metodo: metodoPorId(raw.metodo).id,
      modo: raw.modo === "recorrido" ? "recorrido" : "circulo",
      ciclos: raw.ciclos && typeof raw.ciclos === "object" ? raw.ciclos : {},
      propia: limpiarPropia(raw.propia || PROPIA_DEFAULT),
      sonido: raw.sonido !== false,
    };
  } catch {
    return { metodo: METODOS[0].id, modo: "circulo", ciclos: {}, propia: { ...PROPIA_DEFAULT }, sonido: true };
  }
};

/* ---------- Sonido: una nota distinta por paso ---------- */
let audioCtx = null;
const getCtx = () => {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!audioCtx) audioCtx = new AC();
  if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
  return audioCtx;
};

// [frecuencia inicial, frecuencia final, duración, comienzo]
const NOTAS = {
  inhalar: [[440, 660, 0.55, 0]], // sube
  sostener: [[660, 660, 0.3, 0]],
  soltar: [[660, 440, 0.55, 0]], // baja
  pausa: [[330, 330, 0.3, 0]],
  tic: [[880, 880, 0.09, 0]],
  fin: [
    [523.25, 523.25, 0.5, 0],
    [659.25, 659.25, 0.5, 0.18],
    [783.99, 783.99, 0.9, 0.36],
  ],
};

const sonar = (clave) => {
  try {
    const ctx = getCtx();
    if (!ctx) return;
    (NOTAS[clave] || []).forEach(([f0, f1, dur, comienzo]) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const t0 = ctx.currentTime + comienzo;
      osc.type = "sine";
      osc.frequency.setValueAtTime(f0, t0);
      osc.frequency.linearRampToValueAtTime(f1, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(clave === "tic" ? 0.18 : 0.32, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    });
  } catch {
    // sin audio: queda la guía visual
  }
};

/* ---------- Por dónde va el aire en un paso (nariz o boca) ---------- */
function SelectorVia({ etiqueta, valor, onChange }) {
  return (
    <div className={style.contador}>
      <span className={style.contadorEtiqueta}>{etiqueta}</span>
      <div className={style.modos} role="group" aria-label={etiqueta}>
        {VIAS.map((via) => (
          <button
            key={via}
            type="button"
            className={`${style.modo} ${valor === via ? style.modoActivo : ""}`}
            aria-pressed={valor === via}
            onClick={() => onChange(via)}
          >
            {via === "boca" ? "Boca" : "Nariz"}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- Contador con − y + ---------- */
function Contador({ etiqueta, valor, min, max, unidad, onChange, deshabilitado }) {
  return (
    <div className={style.contador}>
      <span className={style.contadorEtiqueta}>{etiqueta}</span>
      <div className={style.contadorControles}>
        <button
          type="button"
          className={style.contadorBtn}
          onClick={() => onChange(valor - 1)}
          disabled={deshabilitado || valor <= min}
          aria-label={`Menos ${etiqueta.toLowerCase()}`}
        >
          <FiMinus />
        </button>
        <span className={style.contadorValor} aria-live="polite">
          {valor}
          {unidad ? <small> {unidad}</small> : null}
        </span>
        <button
          type="button"
          className={style.contadorBtn}
          onClick={() => onChange(valor + 1)}
          disabled={deshabilitado || valor >= max}
          aria-label={`Más ${etiqueta.toLowerCase()}`}
        >
          <FiPlus />
        </button>
      </div>
    </div>
  );
}

function RespiracionPage() {
  const [prefs, setPrefs] = useState(leerPrefs);
  // quieto | preparando | respirando | pausado | terminado
  const [estado, setEstado] = useState("quieto");
  const [ms, setMs] = useState(0);
  const [prepMs, setPrepMs] = useState(0);

  const metodo = metodoPorId(prefs.metodo);
  const fases = useMemo(() => fasesDe(metodo, prefs.propia), [metodo, prefs.propia]);
  const ciclos = limpiarCiclos(prefs.ciclos[metodo.id], metodo.ciclos);
  const segundosTotales = segundosDeCiclo(fases) * ciclos;

  const guardar = (cambios) =>
    setPrefs((prev) => {
      const next = { ...prev, ...cambios };
      try {
        window.localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // sin almacenamiento: vale para esta visita
      }
      return next;
    });

  /* ----- Reloj ----- */
  const reloj = useRef({ ms: 0, prepMs: 0, ultimo: 0, paso: "", segPrep: -1 });
  const datos = useRef({ fases, ciclos, sonido: prefs.sonido });
  datos.current = { fases, ciclos, sonido: prefs.sonido };

  const reiniciar = useCallback(() => {
    reloj.current = { ms: 0, prepMs: 0, ultimo: 0, paso: "", segPrep: -1 };
    setMs(0);
    setPrepMs(0);
    setEstado("quieto");
  }, []);

  // Cambiar el ritmo en medio de una sesión la corta: los tiempos ya no valen.
  const claveRitmo = `${metodo.id}|${ritmoDe(fases)}|${ciclos}`;
  useEffect(() => {
    reiniciar();
  }, [claveRitmo, reiniciar]);

  useEffect(() => {
    if (estado !== "preparando" && estado !== "respirando") return undefined;
    let cuadro = 0;
    reloj.current.ultimo = performance.now();

    const avanzar = (ahora) => {
      const r = reloj.current;
      // Si la pestaña estuvo oculta, ese tiempo no cuenta (queda como en pausa).
      const delta = Math.min(250, Math.max(0, ahora - r.ultimo));
      r.ultimo = ahora;
      const { fases: f, ciclos: c, sonido } = datos.current;

      if (estado === "preparando") {
        r.prepMs += delta;
        const seg = Math.floor(r.prepMs / 1000);
        if (seg !== r.segPrep && r.prepMs < PREPARACION_MS) {
          r.segPrep = seg;
          if (sonido) sonar("tic");
        }
        if (r.prepMs >= PREPARACION_MS) {
          setEstado("respirando");
          return;
        }
        setPrepMs(r.prepMs);
      } else {
        r.ms += delta;
        const e = estadoEn(f, c, r.ms);
        if (e.terminado) {
          setMs(r.ms);
          setEstado("terminado");
          if (sonido) sonar("fin");
          return;
        }
        const paso = `${e.ciclo}-${e.indice}`;
        if (paso !== r.paso) {
          r.paso = paso;
          if (sonido) sonar(e.fase.tipo);
        }
        setMs(r.ms);
      }
      cuadro = window.requestAnimationFrame(avanzar);
    };

    cuadro = window.requestAnimationFrame(avanzar);
    return () => window.cancelAnimationFrame(cuadro);
  }, [estado]);

  // La pantalla no se apaga mientras respirás (donde el navegador lo permite).
  useEffect(() => {
    if (estado !== "preparando" && estado !== "respirando") return undefined;
    let candado = null;
    let vivo = true;
    navigator.wakeLock
      ?.request("screen")
      .then((c) => {
        if (vivo) candado = c;
        else c.release().catch(() => {});
      })
      .catch(() => {});
    return () => {
      vivo = false;
      candado?.release().catch(() => {});
    };
  }, [estado]);

  const empezar = () => {
    if (prefs.sonido) getCtx(); // el clic habilita el audio del navegador
    if (estado === "quieto" || estado === "terminado") {
      reloj.current = { ms: 0, prepMs: 0, ultimo: 0, paso: "", segPrep: -1 };
      setMs(0);
      setPrepMs(0);
      setEstado("preparando");
    } else if (estado === "pausado") {
      setEstado(reloj.current.prepMs >= PREPARACION_MS ? "respirando" : "preparando");
    } else {
      setEstado("pausado");
    }
  };

  /* ----- Qué se dibuja ----- */
  const enMarcha = estado === "respirando" || (estado === "pausado" && reloj.current.prepMs >= PREPARACION_MS);
  const e = estadoEn(fases, ciclos, estado === "terminado" ? Infinity : enMarcha ? ms : 0);
  const mostrandoPaso = enMarcha || estado === "terminado";
  const tramos = useMemo(
    () => tramosDe(fases, prefs.modo, mostrandoPaso ? e.ciclo : 0),
    [fases, prefs.modo, mostrandoPaso, e.ciclo]
  );
  const tipoActual = mostrandoPaso ? e.fase.tipo : fases[0].tipo;
  const [px, py] = mostrandoPaso ? tramos[e.indice].punto(e.progreso) : tramos[0].punto(0);
  const aire = mostrandoPaso ? suavizar(e.aire) : 0;
  const preparando = estado === "preparando" || (estado === "pausado" && !enMarcha);
  const cuentaPrep = Math.max(1, Math.ceil((PREPARACION_MS - prepMs) / 1000));
  const faltan = Math.max(0, Math.ceil(segundosTotales - ms / 1000));
  const ocupado = estado === "preparando" || estado === "respirando";

  const cambiarPropia = (campo, valor) => guardar({ propia: limpiarPropia({ ...prefs.propia, [campo]: valor }) });

  return (
    <div className={style.pagina}>
      <header className={style.cabecera}>
        <h1 className={style.titulo}>Respiración</h1>
        <p className={style.bajada}>Elegí un ritmo y seguí el punto.</p>
      </header>

      <div className={style.cuerpo}>
        <section className={style.metodos} aria-label="Ritmos de respiración">
          {METODOS.map((m) => {
            const activo = m.id === metodo.id;
            const suyas = fasesDe(m, prefs.propia);
            return (
              <button
                key={m.id}
                type="button"
                className={`${style.metodo} ${activo ? style.metodoActivo : ""}`}
                aria-pressed={activo}
                onClick={() => guardar({ metodo: m.id })}
              >
                <span className={style.metodoNombre}>{m.nombre}</span>
                <span className={style.metodoRitmo}>{ritmoDe(suyas)}</span>
                <span className={style.metodoPara}>{m.para}</span>
              </button>
            );
          })}
        </section>

        <section className={style.escenario} aria-label="Guía de respiración">
          <div className={style.barra}>
            <div className={style.modos} role="group" aria-label="Forma de la guía">
              {[
                ["circulo", "Círculo"],
                ["recorrido", "Recorrido"],
              ].map(([valor, nombre]) => (
                <button
                  key={valor}
                  type="button"
                  className={`${style.modo} ${prefs.modo === valor ? style.modoActivo : ""}`}
                  aria-pressed={prefs.modo === valor}
                  onClick={() => guardar({ modo: valor })}
                >
                  {nombre}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={style.sonidoBtn}
              onClick={() => guardar({ sonido: !prefs.sonido })}
              aria-pressed={prefs.sonido}
              aria-label={prefs.sonido ? "Sonido prendido" : "Sonido apagado"}
              title={prefs.sonido ? "Sonido prendido" : "Sonido apagado"}
            >
              {prefs.sonido ? <FiVolume2 /> : <FiVolumeX />}
            </button>
          </div>

          <div className={style.guia}>
            <svg className={style.lienzo} viewBox={`0 0 ${LIENZO} ${LIENZO}`} aria-hidden="true">
              {prefs.modo === "circulo" ? (
                <circle
                  cx={LIENZO / 2}
                  cy={LIENZO / 2}
                  r={38 + 48 * aire}
                  fill={`var(--resp-${tipoActual})`}
                  opacity="0.16"
                />
              ) : null}
              {tramos.map((t, i) => (
                <path
                  key={`base-${i}`}
                  d={t.d}
                  className={style.tramoBase}
                  stroke={`var(--resp-${t.tipo})`}
                />
              ))}
              {mostrandoPaso
                ? tramos.map((t, i) => {
                    if (i > e.indice) return null;
                    const d = i < e.indice || estado === "terminado" ? t.d : t.parcial(e.progreso);
                    return (
                      <path key={`hecho-${i}`} d={d} className={style.tramoHecho} stroke={`var(--resp-${t.tipo})`} />
                    );
                  })
                : null}
              <circle cx={px} cy={py} r="9" className={style.punto} stroke={`var(--resp-${tipoActual})`} />
            </svg>

            <div
              className={style.centro}
              style={{ top: `${centroDeTexto(fases, prefs.modo) * 100}%` }}
              aria-hidden={enMarcha ? "true" : undefined}
            >
              {estado === "terminado" ? (
                <>
                  <span className={style.listoIcono}>
                    <FiCheck />
                  </span>
                  <span className={style.verbo}>Listo</span>
                  <span className={style.via}>
                    {ciclos} {ciclos === 1 ? "vuelta" : "vueltas"} en {textoDuracion(segundosTotales)}
                  </span>
                </>
              ) : preparando ? (
                <>
                  <span className={style.cuenta}>{cuentaPrep}</span>
                  <span className={style.verbo}>Preparate</span>
                  <span className={style.via}>Soltá el aire</span>
                </>
              ) : enMarcha ? (
                <>
                  <span className={style.cuenta}>{e.cuenta}</span>
                  <span className={style.verbo} data-tipo={e.fase.tipo}>
                    {TIPOS[e.fase.tipo].verbo}
                  </span>
                  <span className={style.via}>{textoVia(e.fase) || " "}</span>
                </>
              ) : (
                <>
                  <span className={style.ritmo}>{ritmoDe(fases)}</span>
                  <span className={style.via}>segundos por paso</span>
                </>
              )}
            </div>
          </div>

          {/* Para lectores de pantalla: avisa solo cuando cambia el paso */}
          <span className={style.soloLector} aria-live="polite">
            {enMarcha ? `${TIPOS[e.fase.tipo].verbo} ${e.fase.segundos} segundos ${textoVia(e.fase)}` : ""}
          </span>

          <p className={style.vuelta}>
            {enMarcha
              ? `Vuelta ${e.ciclo + 1} de ${ciclos} · faltan ${textoDuracion(faltan)}`
              : estado === "terminado"
                ? "Quedate un momento respirando normal."
                : metodo.detalle}
          </p>

          <ol className={style.pasos} style={{ gridTemplateColumns: `repeat(${fases.length}, minmax(0, 1fr))` }}>
            {fases.map((f, i) => (
              <li
                key={f.tipo}
                className={`${style.paso} ${enMarcha && i === e.indice ? style.pasoActual : ""}`}
              >
                <span className={style.pasoNombre}>
                  <span className={style.pasoColor} data-tipo={f.tipo} />
                  {TIPOS[f.tipo].nombre}
                </span>
                <span className={style.pasoDetalle}>
                  {f.segundos} s{f.via ? ` · ${f.via}` : ""}
                </span>
              </li>
            ))}
          </ol>

          <div className={style.acciones}>
            <button type="button" className={style.principal} onClick={empezar}>
              {ocupado ? <FiPause /> : <FiPlay />}
              {ocupado
                ? "Pausar"
                : estado === "pausado"
                  ? "Seguir"
                  : estado === "terminado"
                    ? "Repetir"
                    : "Empezar"}
            </button>
            {estado !== "quieto" ? (
              <button type="button" className={style.secundario} onClick={reiniciar}>
                <FiRotateCcw />
                Reiniciar
              </button>
            ) : null}
          </div>
        </section>

        <section className={style.ajustes} aria-label="Ajustes del ritmo">
          <Contador
            etiqueta="Repeticiones"
            valor={ciclos}
            min={1}
            max={CICLOS_MAX}
            onChange={(v) => guardar({ ciclos: { ...prefs.ciclos, [metodo.id]: limpiarCiclos(v, metodo.ciclos) } })}
          />
          <p className={style.nota}>Dura {textoDuracion(segundosTotales)}.</p>

          {metodo.id === "propia" ? (
            <>
              <Contador etiqueta="Inhalar" unidad="s" valor={prefs.propia.inhalar} min={1} max={SEGUNDOS_MAX} onChange={(v) => cambiarPropia("inhalar", v)} />
              <SelectorVia etiqueta="Inhalar por" valor={prefs.propia.inhalarPor} onChange={(v) => cambiarPropia("inhalarPor", v)} />
              <Contador etiqueta="Sostener" unidad="s" valor={prefs.propia.sostener} min={0} max={SEGUNDOS_MAX} onChange={(v) => cambiarPropia("sostener", v)} />
              <Contador etiqueta="Soltar" unidad="s" valor={prefs.propia.soltar} min={1} max={SEGUNDOS_MAX} onChange={(v) => cambiarPropia("soltar", v)} />
              <SelectorVia etiqueta="Soltar por" valor={prefs.propia.soltarPor} onChange={(v) => cambiarPropia("soltarPor", v)} />
              <Contador etiqueta="Pausa" unidad="s" valor={prefs.propia.pausa} min={0} max={SEGUNDOS_MAX} onChange={(v) => cambiarPropia("pausa", v)} />
            </>
          ) : null}

          <p className={style.nota}>Respirá cómodo. Si te mareás, pará y volvé a tu ritmo normal.</p>
        </section>
      </div>
    </div>
  );
}

export default RespiracionPage;
