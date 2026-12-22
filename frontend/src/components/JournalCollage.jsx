import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { FiImage, FiMaximize2, FiPlus, FiRotateCw, FiX } from "react-icons/fi";
import style from "../style/JournalCollage.module.css";

// Collage del día: fotos sueltas que se mueven, agrandan y giran con el mouse
// (o el dedo). x / y son el centro de cada foto y w su ancho, en porcentaje de
// la zona. La zona cambia de forma según la pantalla (en la compu llega hasta
// abajo; en el teléfono es más baja), así que cada foto conserva su lugar
// relativo y, si en una pantalla no entra, se dibuja corrida hacia adentro.
export const MAX_FOTOS = 10;
const W_MIN = 14;
const W_MAX = 78;
// Aire (en px) entre la foto y el borde de la zona, para que las manijas de
// las esquinas no queden cortadas.
const AIRE = 13;

const limitar = (n, min, max) => Math.min(max, Math.max(min, n));
const redondear = (n) => Math.round(n * 10) / 10;

// Dónde cae cada foto nueva: escalonadas y apenas torcidas, para que no se
// tapen del todo entre sí.
const LUGARES = [
  { x: 34, y: 25, rot: -4 },
  { x: 64, y: 47, rot: 5 },
  { x: 36, y: 72, rot: -6 },
  { x: 67, y: 22, rot: 3 },
  { x: 48, y: 50, rot: -2 },
  { x: 68, y: 76, rot: 6 },
  { x: 30, y: 46, rot: 4 },
  { x: 55, y: 30, rot: -5 },
  { x: 44, y: 78, rot: 2 },
  { x: 60, y: 60, rot: -3 },
];

// Lugar para la foto número n, sabiendo su proporción (ancho / alto) y la forma
// de la zona (ancho / alto): las verticales entran más chicas, y ninguna
// arranca saliéndose de la zona.
const lugarNuevo = (n, ar, forma) => {
  const base = LUGARES[n % LUGARES.length];
  const w = ar < 0.9 ? 34 : 44;
  // Alto de la foto (más el margen blanco de abajo) en porcentaje del alto de
  // la zona:
  const alto = (w / (ar || 1)) * (forma || 0.8) + 7;
  const mx = w / 2 + 4;
  const my = alto / 2 + 4;
  return {
    w,
    rot: base.rot,
    x: redondear(mx >= 50 ? 50 : limitar(base.x, mx, 100 - mx)),
    y: redondear(my >= 50 ? 50 : limitar(base.y, my, 100 - my)),
  };
};

// Mantiene la foto entera adentro de la zona, teniendo en cuenta su tamaño y
// su giro. `medida` es el tamaño en px de la zona y de la foto (sin girar)
// cuando su ancho era w0.
const acomodar = (v, medida) => {
  const escala = v.w / medida.w0;
  const ancho = medida.ancho * escala;
  const alto = medida.alto * escala;
  const r = (v.rot * Math.PI) / 180;
  const cos = Math.abs(Math.cos(r));
  const sen = Math.abs(Math.sin(r));
  const mx = (((cos * ancho + sen * alto) / 2 + AIRE) / medida.zonaAncho) * 100;
  const my = (((sen * ancho + cos * alto) / 2 + AIRE) / medida.zonaAlto) * 100;
  return {
    ...v,
    x: mx >= 50 ? 50 : limitar(v.x, mx, 100 - mx),
    y: my >= 50 ? 50 : limitar(v.y, my, 100 - my),
  };
};

// `cabecera` es lo que quien lo usa quiera mostrar arriba de la zona (por
// ejemplo, qué collage se está viendo). `textoQuitar` cambia la pregunta de
// confirmación al quitar una foto.
function JournalCollage({ fotos, bloqueado, onCambiar, onAgregar, onQuitar, cabecera = null, textoQuitar }) {
  const [elegida, setElegida] = useState(null);
  // Mientras se arrastra, la foto se dibuja con estos valores "en vivo";
  // recién al soltar se avisa el cambio (y se guarda).
  const [gesto, setGesto] = useState(null);
  const [subiendo, setSubiendo] = useState(0);
  const [aviso, setAviso] = useState("");
  const [soltando, setSoltando] = useState(false);

  const zonaRef = useRef(null);
  const archivoRef = useRef(null);
  const inicioRef = useRef(null);
  const gestoRef = useRef(null);
  const montadoRef = useRef(true);
  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
    };
  }, []);

  // Fotos que en esta pantalla no entran donde fueron guardadas (la zona tiene
  // otra forma): se dibujan corridas hacia adentro. Es solo para mostrarlas; lo
  // guardado no cambia hasta que se las mueva.
  const [corridas, setCorridas] = useState({});
  const fotosRef = useRef(fotos);
  fotosRef.current = fotos;
  const reacomodar = useCallback(() => {
    const zona = zonaRef.current;
    if (!zona || !zona.clientWidth || !zona.clientHeight) return;
    const nuevas = {};
    zona.querySelectorAll("[data-foto]").forEach((el) => {
      const foto = fotosRef.current.find((f) => f.id === el.dataset.foto);
      if (!foto) return;
      const v = acomodar(
        { x: foto.x, y: foto.y, w: foto.w, rot: foto.rot },
        {
          zonaAncho: zona.clientWidth,
          zonaAlto: zona.clientHeight,
          ancho: el.offsetWidth,
          alto: el.offsetHeight,
          w0: foto.w,
        }
      );
      if (Math.abs(v.x - foto.x) > 0.05 || Math.abs(v.y - foto.y) > 0.05) {
        nuevas[foto.id] = { x: redondear(v.x), y: redondear(v.y) };
      }
    });
    setCorridas((antes) => {
      const ids = Object.keys(nuevas);
      const igual =
        ids.length === Object.keys(antes).length &&
        ids.every((id) => antes[id] && antes[id].x === nuevas[id].x && antes[id].y === nuevas[id].y);
      return igual ? antes : nuevas;
    });
  }, []);
  useLayoutEffect(reacomodar, [fotos, reacomodar]);
  useEffect(() => {
    const zona = zonaRef.current;
    if (!zona || typeof ResizeObserver === "undefined") return undefined;
    const observador = new ResizeObserver(reacomodar);
    observador.observe(zona);
    return () => observador.disconnect();
  }, [reacomodar]);

  const cantidad = fotos.length + subiendo;
  const lleno = cantidad >= MAX_FOTOS;

  const medir = (el, foto) => ({
    zonaAncho: zonaRef.current.clientWidth,
    zonaAlto: zonaRef.current.clientHeight,
    ancho: el.offsetWidth,
    alto: el.offsetHeight,
    w0: foto.w,
  });

  const cambiarUna = (id, cambios) =>
    onCambiar(fotos.map((f) => (f.id === id ? { ...f, ...cambios } : f)));

  const arriba = (id) => {
    const tope = Math.max(0, ...fotos.map((f) => Number(f.z) || 0));
    const foto = fotos.find((f) => f.id === id);
    const yaArriba = foto && fotos.every((f) => f.id === id || (Number(f.z) || 0) < (Number(foto.z) || 0));
    return yaArriba ? null : tope + 1;
  };

  /* ---- Arrastrar: mover, agrandar o girar ---- */
  const empezar = (e, foto, modo) => {
    if (bloqueado || (e.pointerType === "mouse" && e.button !== 0)) return;
    e.stopPropagation();
    const zona = zonaRef.current.getBoundingClientRect();
    const cx = zona.left + (foto.x / 100) * zona.width;
    const cy = zona.top + (foto.y / 100) * zona.height;
    inicioRef.current = {
      modo,
      foto,
      zona,
      medida: medir(e.currentTarget.closest("[data-foto]"), foto),
      cx,
      cy,
      px: e.clientX,
      py: e.clientY,
      dist: Math.max(1, Math.hypot(e.clientX - cx, e.clientY - cy)),
      angulo: Math.atan2(e.clientY - cy, e.clientX - cx),
      movio: false,
    };
    gestoRef.current = null;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    setElegida(foto.id);
  };

  const seguir = (e) => {
    const g = inicioRef.current;
    if (!g) return;
    const dx = e.clientX - g.px;
    const dy = e.clientY - g.py;
    if (!g.movio && Math.hypot(dx, dy) < 3) return;
    g.movio = true;

    let vivo = { id: g.foto.id, x: g.foto.x, y: g.foto.y, w: g.foto.w, rot: g.foto.rot };
    if (g.modo === "mover") {
      vivo.x = g.foto.x + (dx / g.zona.width) * 100;
      vivo.y = g.foto.y + (dy / g.zona.height) * 100;
    } else if (g.modo === "tamano") {
      const dist = Math.hypot(e.clientX - g.cx, e.clientY - g.cy);
      vivo.w = limitar((g.foto.w * dist) / g.dist, W_MIN, W_MAX);
    } else {
      const angulo = Math.atan2(e.clientY - g.cy, e.clientX - g.cx);
      let rot = g.foto.rot + ((angulo - g.angulo) * 180) / Math.PI;
      rot = ((((rot + 180) % 360) + 360) % 360) - 180;
      // Cerca de derecha, se endereza sola.
      vivo.rot = Math.abs(rot) < 2.5 ? 0 : rot;
    }
    vivo = acomodar(vivo, g.medida);
    gestoRef.current = vivo;
    setGesto(vivo);
  };

  const terminar = () => {
    const g = inicioRef.current;
    if (!g) return;
    inicioRef.current = null;
    const vivo = gestoRef.current;
    gestoRef.current = null;
    setGesto(null);
    const z = arriba(g.foto.id);
    if (!vivo && z === null) return;
    cambiarUna(g.foto.id, {
      ...(vivo
        ? { x: redondear(vivo.x), y: redondear(vivo.y), w: redondear(vivo.w), rot: redondear(vivo.rot) }
        : {}),
      ...(z !== null ? { z } : {}),
    });
  };

  const cancelar = () => {
    inicioRef.current = null;
    gestoRef.current = null;
    setGesto(null);
  };

  /* ---- Teclado: la foto con foco se maneja con las flechas ---- */
  const tecla = (e, foto) => {
    if (bloqueado || e.target !== e.currentTarget) return;
    const paso = e.shiftKey ? 5 : 1;
    const mover = {
      ArrowLeft: { x: foto.x - paso },
      ArrowRight: { x: foto.x + paso },
      ArrowUp: { y: foto.y - paso },
      ArrowDown: { y: foto.y + paso },
      "+": { w: limitar(foto.w + 2, W_MIN, W_MAX) },
      "-": { w: limitar(foto.w - 2, W_MIN, W_MAX) },
      "[": { rot: limitar(foto.rot - 3, -180, 180) },
      "]": { rot: limitar(foto.rot + 3, -180, 180) },
    }[e.key];
    if (mover) {
      e.preventDefault();
      const v = acomodar({ x: foto.x, y: foto.y, w: foto.w, rot: foto.rot, ...mover }, medir(e.currentTarget, foto));
      cambiarUna(foto.id, { x: redondear(v.x), y: redondear(v.y), w: redondear(v.w), rot: redondear(v.rot) });
    } else if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      quitar(foto);
    } else if (e.key === "Escape") {
      setElegida(null);
    }
  };

  const quitar = async (foto) => {
    if (bloqueado) return;
    if (!window.confirm(textoQuitar || "¿Quitar esta foto del día? Se borra del todo.")) return;
    setElegida(null);
    setAviso("");
    try {
      await onQuitar(foto.id);
    } catch {
      if (montadoRef.current) setAviso("No se pudo quitar la foto. Probá de nuevo.");
    }
  };

  /* ---- Agregar: botón, o soltando archivos sobre la zona ---- */
  const agregar = async (archivos) => {
    if (bloqueado) return;
    const imagenes = [...(archivos || [])].filter((a) => /^image\//.test(a.type));
    if (!imagenes.length) {
      if (archivos?.length) setAviso("Ese archivo no es una imagen.");
      return;
    }
    const libres = MAX_FOTOS - cantidad;
    if (libres <= 0) {
      setAviso(`Entran hasta ${MAX_FOTOS} fotos por hoja.`);
      return;
    }
    const tanda = imagenes.slice(0, libres);
    setAviso(
      imagenes.length > tanda.length
        ? `Entran hasta ${MAX_FOTOS} fotos por hoja: se agregan las primeras ${tanda.length}.`
        : ""
    );
    setSubiendo((n) => n + tanda.length);
    let puesto = fotos.length;
    // De a una: así cada foto queda arriba de la anterior y en su lugar.
    for (const archivo of tanda) {
      try {
        const n = puesto;
        const zona = zonaRef.current;
        const forma = zona && zona.clientHeight ? zona.clientWidth / zona.clientHeight : 0.8;
        await onAgregar(archivo, (ar) => lugarNuevo(n, ar, forma));
        puesto += 1;
      } catch (error) {
        if (montadoRef.current) setAviso(error?.message || "No se pudo subir la foto. Probá de nuevo.");
      } finally {
        if (montadoRef.current) setSubiendo((n) => Math.max(0, n - 1));
      }
    }
  };

  const alSoltar = (e) => {
    e.preventDefault();
    setSoltando(false);
    agregar(e.dataTransfer?.files);
  };

  const traeArchivos = (e) => [...(e.dataTransfer?.types || [])].includes("Files");

  return (
    <div className={style.collage}>
      {cabecera}
      <div
        ref={zonaRef}
        className={`${style.zona} ${soltando ? style.zonaSoltando : ""} ${fotos.length ? "" : style.zonaVacia}`}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) setElegida(null);
        }}
        onDragOver={(e) => {
          if (bloqueado || !traeArchivos(e)) return;
          e.preventDefault();
          setSoltando(true);
        }}
        onDragLeave={() => setSoltando(false)}
        onDrop={alSoltar}
      >
        {!fotos.length && !subiendo && !bloqueado ? (
          <div className={style.vacio}>
            <FiImage aria-hidden="true" />
            <p className={style.vacioTitulo}>El collage de esta hoja</p>
            <p className={style.vacioTexto}>Soltá fotos acá o usá el botón de abajo.</p>
          </div>
        ) : null}

        {fotos.map((foto, i) => {
          // Dónde se ve en esta pantalla (igual a lo guardado, salvo que no entre).
          const vista = corridas[foto.id] ? { ...foto, ...corridas[foto.id] } : foto;
          const v = gesto && gesto.id === foto.id ? gesto : vista;
          const activa = elegida === foto.id;
          return (
            <div
              key={foto.id}
              className={`${style.foto} ${activa ? style.fotoElegida : ""} ${
                gesto && gesto.id === foto.id ? style.fotoEnMano : ""
              }`}
              style={{
                left: `${v.x}%`,
                top: `${v.y}%`,
                width: `${v.w}%`,
                zIndex: Math.round(Number(foto.z) || 0) + (gesto && gesto.id === foto.id ? 100000 : 0),
                transform: `translate(-50%, -50%) rotate(${v.rot}deg)`,
                // Los íconos de las manijas se enderezan con el giro contrario.
                "--giro": `${-v.rot}deg`,
              }}
              data-foto={foto.id}
              role="group"
              tabIndex={bloqueado ? -1 : 0}
              aria-label={`Foto ${i + 1}${foto.leyenda ? `: ${foto.leyenda}` : ""}`}
              onPointerDown={(e) => empezar(e, vista, "mover")}
              onPointerMove={seguir}
              onPointerUp={terminar}
              onPointerCancel={cancelar}
              onFocus={() => setElegida(foto.id)}
              onKeyDown={(e) => tecla(e, vista)}
            >
              <span className={style.cinta} aria-hidden="true" />
              <img
                className={style.imagen}
                src={foto.url}
                alt={foto.leyenda || "Foto del día"}
                style={{ aspectRatio: String(foto.ar || 1) }}
                draggable={false}
              />
              <input
                className={style.leyenda}
                value={foto.leyenda || ""}
                onChange={(e) => cambiarUna(foto.id, { leyenda: e.target.value })}
                onPointerDown={(e) => e.stopPropagation()}
                placeholder="Escribí algo…"
                maxLength={40}
                disabled={bloqueado}
                aria-label={`Texto de la foto ${i + 1}`}
              />
              {activa && !bloqueado ? (
                <>
                  <button
                    type="button"
                    className={`${style.manija} ${style.manijaQuitar}`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => quitar(foto)}
                    title="Quitar foto"
                    aria-label="Quitar foto"
                  >
                    <FiX />
                  </button>
                  <button
                    type="button"
                    className={`${style.manija} ${style.manijaGirar}`}
                    onPointerDown={(e) => empezar(e, vista, "girar")}
                    title="Arrastrá para girar"
                    aria-label="Girar: arrastrá, o usá las teclas [ y ] con la foto elegida"
                  >
                    <FiRotateCw />
                  </button>
                  <button
                    type="button"
                    className={`${style.manija} ${style.manijaTamano}`}
                    onPointerDown={(e) => empezar(e, vista, "tamano")}
                    title="Arrastrá para agrandar o achicar"
                    aria-label="Tamaño: arrastrá, o usá las teclas + y - con la foto elegida"
                  >
                    <FiMaximize2 />
                  </button>
                </>
              ) : null}
            </div>
          );
        })}

        {subiendo ? (
          <p className={style.subiendo} role="status">
            {subiendo === 1 ? "Subiendo la foto…" : `Subiendo ${subiendo} fotos…`}
          </p>
        ) : null}
      </div>

      {aviso ? (
        <p className={style.aviso} role="alert">
          {aviso}
        </p>
      ) : fotos.length ? (
        <p className={style.ayuda}>
          Arrastrá una foto para moverla. Al tocarla aparecen las manijas para girarla y cambiarle el tamaño.
        </p>
      ) : null}

      {/* Abajo de todo: agregar fotos y cuántas van */}
      <div className={style.pie}>
        <button
          type="button"
          className={style.agregar}
          onClick={() => archivoRef.current?.click()}
          disabled={bloqueado || lleno}
          title={lleno ? `Entran hasta ${MAX_FOTOS} fotos por hoja` : undefined}
        >
          <FiPlus aria-hidden="true" /> Agregar foto
        </button>
        <span className={style.cuenta}>
          {fotos.length} de {MAX_FOTOS}
        </span>
        <input
          ref={archivoRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            agregar(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
}

export default JournalCollage;
