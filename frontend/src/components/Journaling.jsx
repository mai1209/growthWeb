import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FiBarChart2,
  FiCalendar,
  FiCheck,
  FiChevronDown,
  FiChevronLeft,
  FiChevronRight,
  FiCopy,
  FiDownload,
  FiEdit2,
  FiGrid,
  FiHelpCircle,
  FiImage,
  FiInfo,
  FiPlus,
  FiShare2,
  FiTrash2,
  FiX,
} from "react-icons/fi";
import { TbPin, TbPinFilled } from "react-icons/tb";
import { journalService } from "../api";
import { prepararFoto } from "../utils/fotoJournal";
import JournalAyuda from "./JournalAyuda";
import JournalCollage from "./JournalCollage";
import style from "../style/Journaling.module.css";

// Ánimo del día: 1 (muy mal) a 5 (muy bien). El 0 es sin marcar.
const ANIMOS = [
  { valor: 1, emoji: "😞" },
  { valor: 2, emoji: "😕" },
  { valor: 3, emoji: "😐" },
  { valor: 4, emoji: "🙂" },
  { valor: 5, emoji: "😄" },
];

// Texto del ánimo según la carita (se autoescribe al lado en el libro).
const ANIMO_LABELS = {
  1: "triste",
  2: "medio bajón",
  3: "indiferente",
  4: "contento",
  5: "feliz",
};

// Preguntas guiadas estilo "5 minute journal". El texto de cada una es
// personalizable; estos son los defaults y los placeholders.
const PREGUNTAS_DEFAULT = {
  gratitud: "Hoy agradezco…",
  mejor: "Lo mejor de hoy fue…",
  distinto: "¿Qué harías distinto?",
};
const CAMPOS = [{ campo: "gratitud" }, { campo: "mejor" }, { campo: "distinto" }];

// Texto gris de ayuda según la PREGUNTA (no según el casillero), así sigue
// teniendo sentido al cambiar de plantilla.
const AYUDAS = {
  "Hoy agradezco…": "Una cosa alcanza.",
  "Lo mejor de hoy fue…": "Un momento, una persona, un logro.",
  "¿Qué harías distinto?": "Sin culpa: es para mañana.",
  "¿Cómo me siento hoy y por qué?": "Contá qué lo provocó…",
  "¿Qué fue lo más importante que me pasó hoy?": "Un momento, una persona, un logro.",
  "¿Qué necesito hoy que no me estoy dando?": "Descanso, tiempo, un límite, ayuda…",
  "¿Por qué estoy agradecido/a hoy?": "Una cosa alcanza.",
  "¿Qué estuvo bajo mi control hoy y qué no?": "Separá lo que dependía de vos.",
  "¿Actué con virtud o me dominó la emoción?": "Una situación concreta.",
  "¿Qué obstáculo de hoy puedo volver aprendizaje?": "Qué pasó y qué te llevás.",
  "Si hoy fuera mi último día, ¿lo viví bien?": "Respondé sin vueltas.",
  "¿Cuál fue mi tarea más importante y la completé?": "La tarea y cómo terminó.",
  "¿Qué me dio impulso y qué me frenó hoy?": "Algo a favor y algo en contra.",
  "¿Qué voy a hacer distinto mañana?": "Un cambio chico y concreto.",
  "¿Cuál es la única cosa que hará que mañana valga la pena?": "Una sola.",
};
const ayudaDe = (texto) => AYUDAS[String(texto || "").trim()] || "Escribí tu respuesta…";

// Si la primera pregunta es "¿Cómo me siento…?", ya la hace el bloque de ánimo:
// se escribe ahí mismo y no se repite el título.
const ES_PREGUNTA_ANIMO = /^¿?\s*c[oó]mo\s+(me\s+siento|te\s+sent[ií]s)(\s+hoy)?(\s+y\s+por\s+qu[eé])?\s*\??$/i;

// Fondos del diario (preferencia local del navegador). El color de cada uno
// se repite en Journaling.module.css (.fondo_<id>), junto con su tinta.
const FONDOS = [
  { id: "cafe", nombre: "Café", color: "#3a2a22" },
  { id: "vino", nombre: "Vino", color: "#3f1f27" },
  { id: "bosque", nombre: "Bosque", color: "#20322a" },
  { id: "noche", nombre: "Noche", color: "#1f2a3d" },
  { id: "ciruela", nombre: "Ciruela", color: "#33243d" },
  { id: "grafito", nombre: "Grafito", color: "#2a2a2c" },
  { id: "crema", nombre: "Crema", color: "#faf5e9" },
];
const FONDO_DEFAULT = "cafe";

// Hojas que se pueden agregar a un día, además de la primera (la de las preguntas).
const MAX_HOJAS = 4;

// Textarea sin bordes que crece con el contenido: se escribe "sobre el papel".
function AutoTextarea({ value, onChange, placeholder, className, etiqueta }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  // Si cambia el ancho de la columna (ventana, menú), el texto se reacomoda
  // en otra cantidad de renglones: hay que volver a medir el alto.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    let ancho = el.clientWidth;
    const observador = new ResizeObserver(() => {
      if (el.clientWidth === ancho) return;
      ancho = el.clientWidth;
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    });
    observador.observe(el);
    return () => observador.disconnect();
  }, []);
  return (
    <textarea
      ref={ref}
      rows={1}
      className={className}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      aria-label={etiqueta}
      autoCapitalize="sentences"
    />
  );
}

// Plantillas de preguntas por nivel/tema (arranque para quien no sabe qué
// poner; igual se pueden editar o reemplazar). Cada una llena las 3 base y
// suma alguna extra.
const PLANTILLAS = [
  {
    id: "introspeccion",
    nivel: "Básico",
    tema: "Introspección",
    hint: "Conocerte un poco más cada día",
    base: {
      gratitud: "¿Cómo me siento hoy y por qué?",
      mejor: "¿Qué fue lo más importante que me pasó hoy?",
      distinto: "¿Qué necesito hoy que no me estoy dando?",
    },
    extras: ["¿Por qué estoy agradecido/a hoy?"],
  },
  {
    id: "estoicismo",
    nivel: "Intermedio",
    tema: "Estoicismo",
    hint: "Lo que controlás, la virtud, el presente",
    base: {
      gratitud: "¿Qué estuvo bajo mi control hoy y qué no?",
      mejor: "¿Actué con virtud o me dominó la emoción?",
      distinto: "¿Qué obstáculo de hoy puedo volver aprendizaje?",
    },
    extras: ["Si hoy fuera mi último día, ¿lo viví bien?"],
  },
  {
    id: "productividad",
    nivel: "Avanzado",
    tema: "Productividad",
    hint: "Foco, ejecución y mejora continua",
    base: {
      gratitud: "¿Cuál fue mi tarea más importante y la completé?",
      mejor: "¿Qué me dio impulso y qué me frenó hoy?",
      distinto: "¿Qué voy a hacer distinto mañana?",
    },
    extras: ["¿Cuál es la única cosa que hará que mañana valga la pena?"],
  },
];

// Color de cada nivel de ánimo (rojo → verde) para el gráfico y el calendario.
const ANIMO_COLORS = { 1: "#e5484d", 2: "#e58a3a", 3: "#c9a23a", 4: "#8fbf3f", 5: "#14d95f" };

const ENTRADA_VACIA = { animo: 0, gratitud: "", mejor: "", distinto: "", libre: "", collage: "", preguntas: {}, extras: [], fotos: [] };

let extraSeq = 0;
const nuevoId = () => `x${Date.now().toString(36)}${(extraSeq++).toString(36)}`;

// Capitaliza la primera letra de cada oración mientras escribís (como en Notas):
// solo actúa sobre el caracter recién tipeado si arranca oración (inicio, o tras . ! ? o salto de línea).
const autoCapitalizar = (oldVal, newVal, caret) => {
  if (newVal.length !== (oldVal ? oldVal.length : 0) + 1) return newVal; // solo 1 char tipeado (no pegado)
  const i = caret - 1;
  if (i < 0 || i >= newVal.length) return newVal;
  const ch = newVal[i];
  const up = ch.toUpperCase();
  if (up === ch) return newVal; // no es letra minúscula
  const before = newVal.slice(0, i).replace(/[^\S\n]+$/, ""); // recorta espacios/tabs, no saltos
  const arranca = before === "" || /[.!?\n]$/.test(before);
  if (!arranca) return newVal;
  return newVal.slice(0, i) + up + newVal.slice(i + 1);
};

const WEEKDAYS = ["L", "M", "M", "J", "V", "S", "D"];

const pad = (n) => String(n).padStart(2, "0");

const hoyLocal = () => {
  const d = new Date();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

const dayKeyOf = (date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

// Grilla mensual (6 semanas) arrancando en lunes.
const buildMonthGrid = (ref) => {
  const first = new Date(ref.getFullYear(), ref.getMonth(), 1);
  const start = new Date(first);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const cells = [];
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    cells.push(d);
  }
  return cells;
};

const fechaLarga = (fecha) => {
  const [y, m, d] = fecha.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
};

const emojiDe = (animo) => ANIMOS.find((a) => a.valor === Number(animo))?.emoji || "";

const tieneContenido = (e) =>
  Number(e?.animo) > 0 ||
  [e?.gratitud, e?.mejor, e?.distinto, e?.libre].some((c) => String(c || "").trim()) ||
  (Array.isArray(e?.extras) && e.extras.some((x) => String(x?.valor || "").trim())) ||
  // Un día solo con fotos también cuenta. El historial trae nada más que la cantidad.
  (Array.isArray(e?.fotos) && e.fotos.length > 0) ||
  Number(e?.nFotos) > 0 ||
  // …y uno que solo tiene algo en sus otras hojas.
  Number(e?.hojasEscritas) > 0;

// ¿La hoja extra tiene algo escrito o pegado? (Sus fotos se cargan recién al
// abrirla; hasta entonces alcanza con la cantidad.)
const hojaConAlgo = (h) =>
  Boolean(String(h?.texto || "").trim()) ||
  (Array.isArray(h?.fotos) ? h.fotos.length : Number(h?.nFotos) || 0) > 0;

// De cada foto, solo dónde quedó: es lo único que viaja al guardar.
const soloLugar = (lista) =>
  lista.map(({ id, x, y, w, rot, z, leyenda }) => ({ id, x, y, w, rot, z, leyenda }));

function Journaling() {
  const [fecha, setFecha] = useState(hoyLocal);
  const [entrada, setEntrada] = useState(ENTRADA_VACIA);
  const [historial, setHistorial] = useState([]);
  const [racha, setRacha] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [preguntas, setPreguntas] = useState(PREGUNTAS_DEFAULT);
  const [editandoPreguntas, setEditandoPreguntas] = useState(false);
  const [borradorPreguntas, setBorradorPreguntas] = useState(PREGUNTAS_DEFAULT);
  const [extras, setExtras] = useState([]); // definiciones [{id, texto}]
  const [borradorExtras, setBorradorExtras] = useState([]);
  const [plantillasOpen, setPlantillasOpen] = useState(false);
  // Calendario en popup (teléfono)
  const [calOpen, setCalOpen] = useState(false);
  const [metricasOpen, setMetricasOpen] = useState(false);
  const [ayudaOpen, setAyudaOpen] = useState(false);
  const [calRef, setCalRef] = useState(() => new Date());
  // Color de fondo del diario (se recuerda en este navegador)
  const [fondo, setFondo] = useState(() => {
    try {
      const guardado = localStorage.getItem("gw-journal-fondo");
      return FONDOS.some((f) => f.id === guardado) ? guardado : FONDO_DEFAULT;
    } catch {
      return FONDO_DEFAULT;
    }
  });
  const elegirFondo = (id) => {
    setFondo(id);
    try {
      localStorage.setItem("gw-journal-fondo", id);
    } catch {}
  };
  // Hojas extra del día activo: páginas en blanco, cada una con su collage.
  // La primera hoja (las preguntas) es `entrada`; hojaId vacío = estás en ella.
  const [hojas, setHojas] = useState([]);
  const [hojaId, setHojaId] = useState("");
  const [hojaOcupada, setHojaOcupada] = useState(false); // agregando o borrando una
  // Collages guardados: fotos con nombre que se arman una vez y se muestran en
  // los días que se quiera. Cada hoja guarda solo cuál usa (`collage`); el
  // fijado es el que aparece solo en las hojas que no tienen fotos propias.
  const [colecciones, setColecciones] = useState([]); // [{ id, nombre, nFotos }]
  const [fijado, setFijado] = useState("");
  const [fotosCollage, setFotosCollage] = useState({}); // id → fotos (se piden al mostrarlo)
  const [collageMenu, setCollageMenu] = useState(false);
  const [nombrando, setNombrando] = useState(null); // { modo: "nuevo" | "renombrar" | "duplicar", valor }
  const [collageOcupado, setCollageOcupado] = useState(false);
  const [collageInfo, setCollageInfo] = useState(false); // la «i» de arriba del collage
  const guardadoRef = useRef(null);
  // Día cuyos datos ya llegaron del servidor. Hasta entonces el collage queda
  // quieto: así nunca se mezclan las fotos de un día con las de otro.
  const [diaListo, setDiaListo] = useState("");
  const fechaRef = useRef(fecha);
  fechaRef.current = fecha;

  // Mientras llega el día, de las hojas no se muestra nada (son del día anterior).
  const diaCargado = diaListo === fecha;
  const hojasDia = diaCargado ? hojas : [];
  const hojaActiva = hojasDia.find((h) => h.id === hojaId) || null;
  const numeroHoja = hojaActiva ? hojasDia.indexOf(hojaActiva) + 2 : 1;
  const hojasEscritas = hojasDia.filter(hojaConAlgo).length;

  // Qué muestra el collage de la hoja que se está viendo.
  const hojaVista = hojaActiva || entrada;
  const fotosPropias = hojaActiva
    ? Array.isArray(hojaActiva.fotos)
      ? hojaActiva.fotos.length
      : Number(hojaActiva.nFotos) || 0
    : (entrada.fotos || []).length;
  const existeCollage = (id) => Boolean(id) && colecciones.some((c) => c.id === id);
  // Lo que eligió esta hoja: "" (nada), "propio" (sus fotos) o un collage guardado.
  const eleccion = diaCargado ? String(hojaVista.collage || "") : "";
  // El collage guardado que se ve, si se ve uno: el elegido o, si la hoja no
  // eligió nada y no tiene fotos propias, el fijado.
  const collageId = !diaCargado
    ? ""
    : eleccion && eleccion !== "propio"
      ? existeCollage(eleccion)
        ? eleccion
        : ""
      : eleccion === "" && fotosPropias === 0 && existeCollage(fijado)
        ? fijado
        : "";
  const collageVisto = colecciones.find((c) => c.id === collageId) || null;
  // Se ve solo porque está fijado (la hoja todavía no eligió nada).
  const porFijado = Boolean(collageId) && eleccion === "";

  const aplicar = useCallback((data) => {
    setEntrada(data?.hoy ? { ...ENTRADA_VACIA, ...data.hoy } : ENTRADA_VACIA);
    setHistorial(Array.isArray(data?.entradas) ? data.entradas : []);
    setRacha(Number(data?.racha) || 0);
    if (data?.preguntas) setPreguntas({ ...PREGUNTAS_DEFAULT, ...data.preguntas });
    setExtras(Array.isArray(data?.extras) ? data.extras : []);
    setHojas(Array.isArray(data?.hojas) ? data.hojas : []);
    setColecciones(Array.isArray(data?.collages) ? data.collages : []);
    setFijado(String(data?.fijado || ""));
  }, []);

  useEffect(() => {
    // Cada día se abre en su primera hoja.
    setHojaId("");
    // Si se cambia de día antes de que llegue la respuesta, la vieja se descarta.
    let vigente = true;
    journalService
      .get(fecha)
      .then(({ data }) => {
        if (!vigente) return;
        aplicar(data);
        setDiaListo(fecha);
      })
      .catch(() => {})
      .finally(() => setCargando(false));
    return () => {
      vigente = false;
    };
  }, [fecha, aplicar]);

  // Las fotos de una hoja extra se piden recién al abrirla.
  const faltanFotos = Boolean(hojaActiva && !hojaActiva.fotos);
  useEffect(() => {
    if (!faltanFotos) return undefined;
    let vigente = true;
    journalService
      .getHoja(fecha, hojaId)
      .then(({ data }) => {
        if (!vigente) return;
        const fotos = Array.isArray(data?.hoja?.fotos) ? data.hoja.fotos : [];
        setHojas((prev) =>
          prev.map((h) => (h.id === hojaId && !h.fotos ? { ...h, fotos, nFotos: fotos.length } : h))
        );
      })
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, [faltanFotos, fecha, hojaId]);

  // Las fotos de un collage guardado se piden la primera vez que se muestra.
  const faltaCollage = Boolean(collageId) && !fotosCollage[collageId];
  useEffect(() => {
    if (!faltaCollage) return undefined;
    let vigente = true;
    journalService
      .getCollage(collageId)
      .then(({ data }) => {
        if (!vigente) return;
        const fotos = Array.isArray(data?.collage?.fotos) ? data.collage.fotos : [];
        setFotosCollage((prev) => (prev[collageId] ? prev : { ...prev, [collageId]: fotos }));
      })
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, [faltaCollage, collageId]);

  // Al cambiar de día o de hoja se cierra el menú de collages.
  useEffect(() => {
    setCollageMenu(false);
    setNombrando(null);
    setCollageInfo(false);
  }, [fecha, hojaId]);

  // Si la pestaña cruza la medianoche, quien estaba en "hoy" pasa al día nuevo.
  // Quien está mirando otro día se queda donde está: volver a la ventana (o
  // cerrar un cartel de confirmación) no tiene que sacarlo de ahí.
  const hoyVistoRef = useRef(hoyLocal());
  useEffect(() => {
    const revisar = () => {
      const hoy = hoyLocal();
      const antes = hoyVistoRef.current;
      if (hoy === antes) return;
      hoyVistoRef.current = hoy;
      setFecha((prev) => (prev === antes ? hoy : prev));
    };
    window.addEventListener("focus", revisar);
    const timer = setInterval(revisar, 60000);
    return () => {
      window.removeEventListener("focus", revisar);
      clearInterval(timer);
    };
  }, []);

  // Al pararse en un día viejo se cierra el editor: las preguntas sólo se
  // cambian desde hoy (y no deben tocar los días ya respondidos).
  useEffect(() => {
    if (fecha !== hoyLocal()) setEditandoPreguntas(false);
  }, [fecha]);

  // Autoguardado PARCIAL: se mandan solo los campos tocados en esta sesión.
  // Así un estado viejo o vacío jamás puede pisar lo que ya está guardado.
  // La primera hoja, cada hoja extra y cada collage guardado llevan su propia
  // lista de pendientes.
  const pendienteRef = useRef({});
  const pendHojasRef = useRef({});
  const pendCollagesRef = useRef({});

  // Manda todo lo pendiente del día. Devuelve la última respuesta (historial y
  // racha al día) o null si no había nada o no se pudo.
  const enviarPendiente = useCallback(async () => {
    const cambios = { ...pendienteRef.current };
    const deHojas = { ...pendHojasRef.current };
    const deCollages = { ...pendCollagesRef.current };
    pendienteRef.current = {};
    pendHojasRef.current = {};
    pendCollagesRef.current = {};
    let ultima = null;
    if (Object.keys(cambios).length) {
      try {
        ({ data: ultima } = await journalService.save({ ...cambios, fecha }));
      } catch {
        // Reencola lo no guardado sin pisar ediciones nuevas.
        pendienteRef.current = { ...cambios, ...pendienteRef.current };
      }
    }
    for (const id of Object.keys(deHojas)) {
      try {
        ({ data: ultima } = await journalService.guardarHoja(fecha, id, deHojas[id]));
      } catch (error) {
        // Si la hoja ya no existe (se borró), no hay nada que reintentar.
        if (error?.response?.status !== 404) {
          pendHojasRef.current[id] = { ...deHojas[id], ...(pendHojasRef.current[id] || {}) };
        }
      }
    }
    // Los collages guardados no son de ningún día: su respuesta no trae historial.
    for (const id of Object.keys(deCollages)) {
      try {
        await journalService.guardarCollage(id, deCollages[id]);
      } catch (error) {
        if (error?.response?.status !== 404) {
          pendCollagesRef.current[id] = { ...deCollages[id], ...(pendCollagesRef.current[id] || {}) };
        }
      }
    }
    return ultima;
  }, [fecha]);

  const guardarDiferido = useCallback(() => {
    if (guardadoRef.current) clearTimeout(guardadoRef.current);
    guardadoRef.current = setTimeout(async () => {
      if (![pendienteRef, pendHojasRef, pendCollagesRef].some((r) => Object.keys(r.current).length)) return;
      setGuardando(true);
      try {
        const data = await enviarPendiente();
        if (data) {
          setHistorial(Array.isArray(data.entradas) ? data.entradas : []);
          setRacha(Number(data.racha) || 0);
        }
      } finally {
        setGuardando(false);
      }
    }, 800);
  }, [enviarPendiente]);

  useEffect(() => () => guardadoRef.current && clearTimeout(guardadoRef.current), []);

  const editar = (campo, valor) => {
    // Al escribir en una hoja que muestra el collage fijado, ese collage queda
    // anotado en la hoja: si después se fija otro, este día no cambia.
    const sello = campo !== "collage" && !hojaActiva && porFijado ? { collage: collageId } : {};
    Object.assign(pendienteRef.current, sello, { [campo]: valor });
    setEntrada((prev) => ({ ...prev, ...sello, [campo]: valor }));
    guardarDiferido();
  };

  // Lo mismo para una hoja extra: `cambios` trae el texto, sus fotos y/o qué
  // collage muestra.
  const editarHoja = (id, cambios) => {
    const sello =
      "texto" in cambios && !("collage" in cambios) && hojaActiva?.id === id && porFijado
        ? { collage: collageId }
        : {};
    const todo = { ...sello, ...cambios };
    pendHojasRef.current[id] = {
      ...(pendHojasRef.current[id] || {}),
      ...("texto" in todo ? { texto: todo.texto } : {}),
      ...("fotos" in todo ? { fotos: soloLugar(todo.fotos) } : {}),
      ...("collage" in todo ? { collage: todo.collage } : {}),
    };
    setHojas((prev) => prev.map((h) => (h.id === id ? { ...h, ...todo } : h)));
    guardarDiferido();
  };

  // onChange que capitaliza el inicio de oración y mantiene el cursor donde estaba.
  const onCap = (oldVal, aplicar) => (e) => {
    const el = e.target;
    const caret = el.selectionStart;
    const capped = autoCapitalizar(oldVal, el.value, caret);
    aplicar(capped);
    if (capped !== el.value && el.setSelectionRange) {
      requestAnimationFrame(() => {
        try {
          el.setSelectionRange(caret, caret);
        } catch {}
      });
    }
  };

  /* ---- Fotos del collage que se está viendo: el propio de la hoja o uno guardado ---- */
  // Mover, agrandar, girar o escribirle algo a una foto: va por el autoguardado.
  // Al servidor viaja solo dónde quedó cada una, nunca la imagen.
  const cambiarFotos = (lista) => {
    if (collageId) {
      pendCollagesRef.current[collageId] = { ...(pendCollagesRef.current[collageId] || {}), fotos: soloLugar(lista) };
      setFotosCollage((prev) => ({ ...prev, [collageId]: lista }));
      guardarDiferido();
      return;
    }
    if (hojaActiva) {
      editarHoja(hojaActiva.id, { fotos: lista });
      return;
    }
    pendienteRef.current.fotos = soloLugar(lista);
    setEntrada((prev) => ({ ...prev, fotos: lista }));
    guardarDiferido();
  };

  // Cambia la lista de fotos de un collage guardado (ya cargado).
  const enCollage = (id, cambio) => {
    setFotosCollage((prev) => ({ ...prev, [id]: cambio(prev[id] || []) }));
  };

  // Sube una foto y la pega en el collage activo. Queda guardada ahí aunque
  // mientras tanto se haya pasado a otra hoja o a otro día.
  const agregarFoto = async (archivo, lugarPara) => {
    const dia = fecha;
    const guardado = collageId;
    const hoja = hojaActiva ? hojaActiva.id : "";
    let lista;
    try {
      lista = await prepararFoto(archivo);
    } catch {
      throw new Error("No se pudo leer esa imagen. Probá con otra.");
    }
    let data;
    try {
      ({ data } = await journalService.subirFoto({
        fecha: dia,
        ...(guardado ? { collage: guardado } : hoja ? { hoja } : {}),
        imagen: lista.imagen,
        ar: lista.ar,
        ...lugarPara(lista.ar),
      }));
    } catch (error) {
      throw new Error(error?.response?.data?.error || "No se pudo subir la foto. Probá de nuevo.");
    }
    const foto = data?.foto;
    if (!foto) return;
    const con = (fotos) => ((fotos || []).some((f) => f.id === foto.id) ? fotos : [...(fotos || []), foto]);
    if (guardado) {
      // Un collage guardado no es de ningún día: se actualiza estés donde estés.
      enCollage(guardado, con);
      return;
    }
    if (fechaRef.current !== dia) return;
    if (hoja) {
      setHojas((prev) =>
        prev.map((h) => {
          if (h.id !== hoja) return h;
          const fotos = con(h.fotos);
          return { ...h, fotos, nFotos: fotos.length };
        })
      );
    } else {
      setEntrada((prev) => ({ ...prev, fotos: con(prev.fotos) }));
    }
  };

  const quitarFoto = async (id) => {
    const dia = fecha;
    const guardado = collageId;
    const hoja = hojaActiva ? hojaActiva.id : "";
    const sin = (lista) => (lista || []).filter((f) => f.id !== id);

    if (guardado) {
      const foto = (fotosCollage[guardado] || []).find((f) => f.id === id);
      enCollage(guardado, sin);
      const pendiente = pendCollagesRef.current[guardado];
      if (Array.isArray(pendiente?.fotos)) pendiente.fotos = sin(pendiente.fotos);
      try {
        await journalService.quitarFoto(dia, id, { collage: guardado });
      } catch (error) {
        // No se pudo: vuelve a su lugar.
        if (foto) enCollage(guardado, (lista) => [...sin(lista), foto]);
        throw error;
      }
      return;
    }

    const foto = ((hojaActiva ? hojaActiva.fotos : entrada.fotos) || []).find((f) => f.id === id);
    // Pone la lista de fotos de esa hoja como diga `cambio`.
    const enSuHoja = (cambio) => {
      if (hoja) {
        setHojas((prev) =>
          prev.map((h) => {
            if (h.id !== hoja) return h;
            const fotos = cambio(h.fotos);
            return { ...h, fotos, nFotos: fotos.length };
          })
        );
      } else {
        setEntrada((prev) => ({ ...prev, fotos: cambio(prev.fotos) }));
      }
    };
    // Si hay un collage fijado y esta hoja todavía no eligió nada, queda anotado
    // que usa sus propias fotos: así, al sacar la última, no salta al fijado.
    if (!eleccion && existeCollage(fijado)) {
      if (hoja) editarHoja(hoja, { collage: "propio" });
      else editar("collage", "propio");
    }
    enSuHoja(sin);
    const pendiente = hoja ? pendHojasRef.current[hoja] : pendienteRef.current;
    if (Array.isArray(pendiente?.fotos)) pendiente.fotos = sin(pendiente.fotos);
    try {
      await journalService.quitarFoto(dia, id, hoja ? { hoja } : {});
    } catch (error) {
      // No se pudo: vuelve a su lugar.
      if (foto && fechaRef.current === dia) enSuHoja((lista) => [...sin(lista), foto]);
      throw error;
    }
  };

  /* ---- Collages guardados ---- */
  // Esta hoja pasa a mostrar sus propias fotos ("propio") o un collage guardado.
  const elegirCollage = (valor) => {
    setCollageMenu(false);
    setNombrando(null);
    if (hojaActiva) editarHoja(hojaActiva.id, { collage: valor });
    else editar("collage", valor);
  };

  const avisarCollage = (error, respaldo) => window.alert(error?.response?.data?.error || respaldo);

  // Fija el collage que se está viendo (aparece solo en los días y hojas sin
  // fotos propias) o deja de fijarlo.
  const alternarFijado = async () => {
    if (!collageVisto || collageOcupado) return;
    const id = collageVisto.id;
    const soltar = fijado === id;
    setCollageOcupado(true);
    try {
      // Al dejar de fijarlo, la hoja que se está viendo lo conserva: para
      // sacarlo de acá está «Fotos solo de esta hoja».
      if (soltar && porFijado) elegirCollage(id);
      await journalService.fijarCollage(soltar ? "" : id);
      setFijado(soltar ? "" : id);
    } catch (error) {
      avisarCollage(error, "No se pudo cambiar el collage fijado. Probá de nuevo.");
    } finally {
      setCollageOcupado(false);
    }
  };

  // Guarda con nombre las fotos propias de la hoja que se está viendo: pasan a
  // vivir en el collage nuevo y la hoja queda mostrándolo.
  const guardarComoCollage = async (nombre) => {
    const dia = fecha;
    const hoja = hojaActiva ? hojaActiva.id : "";
    await flushGuardado(); // que viaje primero dónde quedó cada foto
    const { data } = await journalService.crearCollage({ nombre, fecha: dia, ...(hoja ? { hoja } : {}) });
    const nuevo = data?.collage;
    if (!nuevo) return "";
    const fotos = Array.isArray(nuevo.fotos) ? nuevo.fotos : [];
    setColecciones((prev) => [...prev, { id: nuevo.id, nombre: nuevo.nombre, nFotos: fotos.length }]);
    setFotosCollage((prev) => ({ ...prev, [nuevo.id]: fotos }));
    if (fechaRef.current !== dia) return nuevo.id;
    if (hoja) {
      setHojas((prev) => prev.map((h) => (h.id === hoja ? { ...h, collage: nuevo.id, fotos: [], nFotos: 0 } : h)));
    } else {
      setEntrada((prev) => ({ ...prev, collage: nuevo.id, fotos: [] }));
    }
    return nuevo.id;
  };

  // Aplica el nombre escrito en el menú, según para qué se pidió.
  const confirmarNombre = async () => {
    const nombre = String(nombrando?.valor || "").trim();
    if (!nombrando || !nombre || collageOcupado) return;
    const { modo } = nombrando;
    const id = collageVisto?.id;
    setCollageOcupado(true);
    try {
      if (modo === "nuevo") {
        const nuevoId = await guardarComoCollage(nombre);
        // Se pidió desde «Fijar»: además de guardarlo, queda fijado.
        if (nuevoId && nombrando.fijar) {
          await journalService.fijarCollage(nuevoId);
          setFijado(nuevoId);
        }
      } else if (modo === "renombrar" && id) {
        const { data } = await journalService.guardarCollage(id, { nombre });
        setColecciones((prev) => prev.map((c) => (c.id === id ? { ...c, nombre: data?.nombre || nombre } : c)));
      } else if (modo === "duplicar" && id) {
        await flushGuardado(); // la copia sale con las fotos donde están ahora
        const { data } = await journalService.duplicarCollage(id, { nombre });
        const copia = data?.collage;
        if (copia) {
          const fotos = Array.isArray(copia.fotos) ? copia.fotos : [];
          setColecciones((prev) => [...prev, { id: copia.id, nombre: copia.nombre, nFotos: fotos.length }]);
          setFotosCollage((prev) => ({ ...prev, [copia.id]: fotos }));
          // La copia es para cambiarla: esta hoja pasa a mostrarla.
          if (hojaActiva) editarHoja(hojaActiva.id, { collage: copia.id });
          else editar("collage", copia.id);
        }
      }
      setNombrando(null);
      setCollageMenu(false);
    } catch (error) {
      avisarCollage(error, "No se pudo guardar el collage. Probá de nuevo.");
    } finally {
      setCollageOcupado(false);
    }
  };

  // Borra el collage guardado que se está viendo, con sus fotos.
  const borrarCollage = async () => {
    if (!collageVisto || collageOcupado) return;
    const { id, nombre } = collageVisto;
    if (
      !window.confirm(
        `¿Borrar el collage «${nombre}»? Se borran sus fotos y deja de verse en todos los días que lo usan.`
      )
    ) {
      return;
    }
    setCollageOcupado(true);
    delete pendCollagesRef.current[id];
    try {
      await journalService.borrarCollage(id);
      // Como en el servidor: quien lo mostraba vuelve a sus propias fotos.
      const soltar = (x) => (x.collage === id ? { ...x, collage: "propio" } : x);
      setEntrada(soltar);
      setHojas((prev) => prev.map(soltar));
      setColecciones((prev) => prev.filter((c) => c.id !== id));
      setFotosCollage((prev) => {
        const resto = { ...prev };
        delete resto[id];
        return resto;
      });
      setFijado((prev) => (prev === id ? "" : prev));
      setCollageMenu(false);
      setNombrando(null);
    } catch (error) {
      avisarCollage(error, "No se pudo borrar el collage. Probá de nuevo.");
    } finally {
      setCollageOcupado(false);
    }
  };

  /* ---- Hojas extra ---- */
  const agregarHoja = async () => {
    if (hojaOcupada || !diaCargado || hojas.length >= MAX_HOJAS) return;
    const dia = fecha;
    setHojaOcupada(true);
    try {
      const { data } = await journalService.crearHoja({ fecha: dia });
      if (data?.hoja && fechaRef.current === dia) {
        setHojas((prev) => [...prev, { ...data.hoja, fotos: data.hoja.fotos || [] }]);
        setHojaId(data.hoja.id);
      }
    } catch (error) {
      window.alert(error?.response?.data?.error || "No se pudo agregar la hoja. Probá de nuevo.");
    } finally {
      setHojaOcupada(false);
    }
  };

  // Borra la hoja que se está viendo (nunca la primera).
  const borrarHoja = async () => {
    if (!hojaActiva || hojaOcupada) return;
    const { id } = hojaActiva;
    const dia = fecha;
    if (
      hojaConAlgo(hojaActiva) &&
      !window.confirm(`¿Borrar la hoja ${numeroHoja}? Se pierde lo que escribiste ahí y sus fotos.`)
    ) {
      return;
    }
    setHojaOcupada(true);
    delete pendHojasRef.current[id];
    try {
      const { data } = await journalService.borrarHoja(dia, id);
      if (fechaRef.current === dia) {
        const lugar = hojas.findIndex((h) => h.id === id);
        setHojaId(lugar > 0 ? hojas[lugar - 1].id : "");
        setHojas((prev) => prev.filter((h) => h.id !== id));
        if (Array.isArray(data?.entradas)) {
          setHistorial(data.entradas);
          setRacha(Number(data.racha) || 0);
        }
      }
    } catch {
      window.alert("No se pudo borrar la hoja. Probá de nuevo.");
    } finally {
      setHojaOcupada(false);
    }
  };

  const valorExtra = (id) => (entrada.extras || []).find((x) => x.id === id)?.valor || "";

  const editarExtra = (id, valor) => {
    const def = extras.find((x) => x.id === id);
    const cur = entrada.extras || [];
    const existe = cur.some((x) => x.id === id);
    const list = existe
      ? cur.map((x) => (x.id === id ? { ...x, texto: def?.texto || x.texto, valor } : x))
      : [...cur, { id, texto: def?.texto || "", valor }];
    pendienteRef.current.extras = list;
    setEntrada((prev) => ({ ...prev, extras: list }));
    guardarDiferido();
  };

  // Aplica un set de preguntas (base + extras). Optimista: actualiza en
  // pantalla al instante y persiste; así guarda a la primera.
  const aplicarPreguntas = async (base, extrasLista) => {
    const limpio = (extrasLista || [])
      .map((x) => ({ id: x.id || nuevoId(), texto: String(x.texto || "").trim() }))
      .filter((x) => x.texto);
    setPreguntas({ ...PREGUNTAS_DEFAULT, ...base });
    setExtras(limpio);
    setEditandoPreguntas(false);
    try {
      // Siempre se estampan en HOY: cambiar preguntas nunca reescribe días viejos.
      const { data } = await journalService.savePreguntas({ ...base, extras: limpio, fecha: hoyLocal() });
      if (data?.preguntas) setPreguntas({ ...PREGUNTAS_DEFAULT, ...data.preguntas });
      if (Array.isArray(data?.extras)) setExtras(data.extras);
    } catch {
      /* quedó lo optimista; se reintenta al volver a guardar */
    }
  };

  const guardarPreguntas = () => aplicarPreguntas(borradorPreguntas, borradorExtras);

  const aplicarPlantilla = (pl) => {
    setPlantillasOpen(false);
    const hayEscrito =
      [entrada.gratitud, entrada.mejor, entrada.distinto].some((c) => String(c || "").trim()) ||
      (entrada.extras || []).some((x) => String(x.valor || "").trim());
    if (
      hayEscrito &&
      !window.confirm("Ya escribiste hoy. Las respuestas van a quedar bajo las preguntas nuevas. ¿Cambiar igual?")
    ) {
      return;
    }
    aplicarPreguntas(pl.base, pl.extras.map((texto) => ({ id: nuevoId(), texto })));
  };

  // Detecta qué plantilla coincide con las preguntas actuales (para marcarla).
  const plantillaActivaId = (() => {
    const eq = (a, b) => String(a || "").trim() === String(b || "").trim();
    const found = PLANTILLAS.find(
      (pl) =>
        eq(pl.base.gratitud, preguntas.gratitud) &&
        eq(pl.base.mejor, preguntas.mejor) &&
        eq(pl.base.distinto, preguntas.distinto) &&
        pl.extras.length === extras.length &&
        pl.extras.every((t, i) => eq(t, extras[i]?.texto))
    );
    return found?.id || null;
  })();

  // Guarda ya lo pendiente (antes de cambiar de día) y navega a otro día.
  const flushGuardado = async () => {
    if (guardadoRef.current) {
      clearTimeout(guardadoRef.current);
      guardadoRef.current = null;
    }
    await enviarPendiente();
  };

  const irADia = async (f) => {
    if (!f) return;
    if (f !== fecha) {
      await flushGuardado();
      setFecha(f);
    }
  };

  // Todas las entradas: historial (otros días con contenido) + el día activo
  // en vivo (aunque esté vacío, para poder verlo y editarlo). Viejo → nuevo.
  const entradas = useMemo(() => {
    const map = new Map();
    historial.filter(tieneContenido).forEach((e) => map.set(e.fecha, e));
    map.set(fecha, { ...entrada, fecha, hojasEscritas });
    // Hoy siempre es una página navegable del libro, aunque esté vacío: así
    // desde cualquier día viejo la flecha "siguiente" te devuelve a hoy para
    // poder escribir (antes hoy se caía del libro y quedabas trabado en ayer).
    const hoy = hoyLocal();
    if (!map.has(hoy)) map.set(hoy, { ...ENTRADA_VACIA, fecha: hoy });
    return [...map.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
  }, [historial, entrada, fecha, hojasEscritas]);

  const porFecha = useMemo(() => {
    const map = new Map();
    entradas.forEach((e) => map.set(e.fecha, e));
    return map;
  }, [entradas]);

  // Ánimo en el tiempo (últimos 30 días con ánimo marcado).
  const animoSerie = entradas.filter((e) => Number(e.animo) > 0).slice(-30);

  // Preguntas a mostrar de una entrada: el día activo usa las actuales;
  // los días viejos usan el snapshot que quedó guardado ese día.
  const preguntasVista = (e) => {
    if (e.fecha === fecha) return preguntas;
    const snap = e.preguntas || {};
    // Días viejos sin snapshot propio caen al DEFAULT (no a las preguntas
    // actuales): así cambiar las preguntas hoy nunca reescribe los días viejos.
    return {
      gratitud: snap.gratitud || PREGUNTAS_DEFAULT.gratitud,
      mejor: snap.mejor || PREGUNTAS_DEFAULT.mejor,
      distinto: snap.distinto || PREGUNTAS_DEFAULT.distinto,
    };
  };

  // ¿El día activo es hoy? Sólo hoy se pueden cambiar las preguntas/plantilla.
  const esHoy = fecha === hoyLocal();
  // Preguntas y extras del día que se está editando: hoy usa la config actual;
  // un día viejo usa su snapshot congelado (así editar hoy no lo reescribe).
  const preguntasActivas = esHoy
    ? preguntas
    : {
        gratitud: entrada.preguntas?.gratitud || PREGUNTAS_DEFAULT.gratitud,
        mejor: entrada.preguntas?.mejor || PREGUNTAS_DEFAULT.mejor,
        distinto: entrada.preguntas?.distinto || PREGUNTAS_DEFAULT.distinto,
      };
  const extrasActivos = esHoy
    ? extras
    : (entrada.extras || []).map((x) => ({ id: x.id, texto: x.texto }));

  // (Las "páginas internas" con columnas desaparecieron: ahora se escribe
  // directamente sobre la hoja y esta crece con el contenido.)

  if (cargando) {
    return <p className={style.cargando}>Cargando tu journal…</p>;
  }

  /* ===== Vista calendario ===== */
  const renderCalendario = () => {
    const cells = buildMonthGrid(calRef);
    const mesLabel = calRef.toLocaleDateString("es-AR", { month: "long", year: "numeric" });
    const mesActual = calRef.getMonth();
    const hoy = hoyLocal();

    return (
      <div className={style.calBox}>
        <div className={style.calNav}>
          <div className={style.calNavGrupo}>
            <button
              type="button"
              className={style.calNavBtn}
              onClick={() => setCalRef(new Date(calRef.getFullYear(), calRef.getMonth() - 1, 1))}
              aria-label="Mes anterior"
            >
              <FiChevronLeft />
            </button>
            <span className={style.calMes}>{mesLabel}</span>
            <button
              type="button"
              className={style.calNavBtn}
              onClick={() => setCalRef(new Date(calRef.getFullYear(), calRef.getMonth() + 1, 1))}
              aria-label="Mes siguiente"
            >
              <FiChevronRight />
            </button>
          </div>
        </div>

        <div className={style.calWeekdays}>
          {WEEKDAYS.map((d, i) => (
            <span key={`${d}-${i}`}>{d}</span>
          ))}
        </div>

        <div className={style.calGrid}>
          {cells.map((d) => {
            const key = dayKeyOf(d);
            const e = porFecha.get(key);
            const esHoy = key === hoy;
            const esFuturo = key > hoy;
            return (
              <button
                key={key}
                type="button"
                className={`${style.calCell} ${d.getMonth() !== mesActual ? style.calCellFuera : ""} ${
                  esHoy ? style.calCellHoy : ""
                } ${tieneContenido(e) ? style.calCellConEntrada : ""} ${key === fecha ? style.calCellActiva : ""}`}
                onClick={() => irADia(key)}
                disabled={esFuturo}
                title={e ? `Abrir el ${fechaLarga(key)}` : `Escribir el ${fechaLarga(key)}`}
              >
                <span>{d.getDate()}</span>
                {tieneContenido(e) ? (
                  <i
                    className={style.calDot}
                    style={{ background: ANIMO_COLORS[Number(e.animo)] || "#5dc72d" }}
                  />
                ) : null}
              </button>
            );
          })}
        </div>
        <p className={style.calAyuda}>El puntito marca los días escritos.</p>
      </div>
    );
  };

  const diaVecino = (delta) => {
    const [y, m, d] = fecha.split("-").map(Number);
    return dayKeyOf(new Date(y, m - 1, d + delta));
  };

  const animoActual = Number(entrada.animo) || 0;
  const animoUnido = ES_PREGUNTA_ANIMO.test(String(preguntasActivas.gratitud || "").trim());
  const plantillaActiva = PLANTILLAS.find((pl) => pl.id === plantillaActivaId);
  // El día activo con todo lo suyo (para saber si hay algo que compartir o exportar).
  const diaActivo = { ...entrada, fecha, hojasEscritas };
  // Cuántas fotos tiene un collage guardado: las cargadas mandan sobre el dato del listado.
  const cuantasFotos = (c) => (fotosCollage[c.id] ? fotosCollage[c.id].length : Number(c.nFotos) || 0);
  const textoFotos = (n) => (n === 1 ? "1 foto" : `${n} fotos`);

  const abrirEditorPreguntas = () => {
    setPlantillasOpen(false);
    setBorradorPreguntas(preguntas);
    setBorradorExtras(extras.map((x) => ({ ...x })));
    setEditandoPreguntas(true);
  };

  /* ===== Vista libro ===== */
  // Pantalla de métricas del ánimo: caritas + gráfico, se abre con el botón
  // "Métricas" del header (reemplaza al libro/calendario en la columna derecha).
  const renderMetricas = () => {
    const serie = animoSerie;
    if (serie.length < 1) {
      return (
        <div className={style.metricasVacio}>
          <FiBarChart2 />
          <p>Marcá tu ánimo unos días y acá vas a ver cómo venís.</p>
        </div>
      );
    }
    const LABELS = { 1: "muy bajo", 2: "bajo", 3: "normal", 4: "bien", 5: "muy bien" };
    const promedio =
      serie.reduce((acc, e) => acc + Number(e.animo), 0) / serie.length;
    const prom = Math.max(1, Math.min(5, Math.round(promedio)));
    const distrib = [5, 4, 3, 2, 1].map((v) => ({
      v,
      count: serie.filter((e) => Number(e.animo) === v).length,
    }));
    const maxCount = Math.max(1, ...distrib.map((d) => d.count));

    return (
      <div className={style.metricasPanel}>
        <div className={style.metricasHead}>
          <span className={style.metricasEmojiBig}>{emojiDe(prom)}</span>
          <div>
            <p className={style.metricasTitulo}>Tu ánimo en el tiempo</p>
            <p className={style.metricasSub}>
              {serie.length} {serie.length === 1 ? "día" : "días"} · promedio {LABELS[prom]}
            </p>
          </div>
        </div>

        {/* Cuánto se repite cada carita */}
        <div className={style.metricasDist}>
          {distrib.map((d) => (
            <div key={d.v} className={style.metricasDistRow}>
              <span className={style.metricasCara}>{emojiDe(d.v)}</span>
              <div className={style.metricasBarTrack}>
                <div
                  className={style.metricasBarFill}
                  style={{
                    width: `${(d.count / maxCount) * 100}%`,
                    background: ANIMO_COLORS[d.v],
                  }}
                />
              </div>
              <span className={style.metricasCount}>{d.count}</span>
            </div>
          ))}
        </div>

        {/* Serie temporal, cada día con su carita */}
        <p className={style.metricasSecTit}>Últimos días</p>
        <div className={style.metricasSerie}>
          {serie.map((e) => (
            <div
              key={e.fecha}
              className={style.metricasDia}
              title={`${fechaLarga(e.fecha)}: ${emojiDe(e.animo)}`}
            >
              <div className={style.metricasColTrack}>
                <div
                  className={style.metricasCol}
                  style={{
                    height: `${(Number(e.animo) / 5) * 100}%`,
                    background: ANIMO_COLORS[Number(e.animo)],
                  }}
                />
              </div>
              <span className={style.metricasDiaCara}>{emojiDe(e.animo)}</span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // ¿Hay al menos una hoja escrita para exportar?
  const hayPaginasEscritas = historial.some(tieneContenido) || tieneContenido(diaActivo);

  // Descarga todas las hojas escritas como un PDF con estilo de libro/diario:
  // papel crema, renglones, línea de margen coral, marco y portada.
  const descargarPDF = async () => {
    const { jsPDF } = await import("jspdf");

    const mapa = new Map();
    historial.filter(tieneContenido).forEach((e) => mapa.set(e.fecha, e));
    if (tieneContenido(diaActivo)) mapa.set(fecha, diaActivo);
    const dias = [...mapa.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
    if (!dias.length) return;

    // Lo escrito en las hojas extra: las del día activo salen de la pantalla
    // (lo más nuevo); las de los demás días se piden al servidor.
    let textos = [];
    try {
      const { data } = await journalService.textosHojas();
      textos = Array.isArray(data?.hojas) ? data.hojas : [];
    } catch {
      /* sin las hojas extra de otros días */
    }
    const hojasDe = (f) =>
      f === fecha
        ? hojasDia.map((h, i) => ({ n: i + 2, texto: h.texto })).filter((h) => String(h.texto || "").trim())
        : textos.filter((h) => h.fecha === f);

    const doc = new jsPDF({ unit: "pt", format: "a5" });
    const W = doc.internal.pageSize.getWidth();
    const H = doc.internal.pageSize.getHeight();

    // Paleta "papel"
    const PAPEL = [250, 245, 233];
    const MARCO = [205, 178, 138];
    const MARGEN = [201, 108, 86];
    const RENGLON = [230, 221, 201];
    const TINTA = [44, 38, 32];
    const TINTA_SUAVE = [122, 108, 94];
    const FECHA_TINTA = [58, 45, 36];
    const PREGUNTA = [76, 112, 32];

    const PAD = 26;
    const CX = 54;
    const CR = W - 40;
    const maxW = CR - CX;
    const LH = 19;
    const rulesTop = 96;
    const rulesBottom = H - 56;

    const fechaCorta = (f) => {
      const [y, m, d] = f.split("-");
      return `${d}/${m}/${y}`;
    };
    const animoColor = (v) =>
      v <= 2 ? [201, 108, 86] : v === 3 ? [212, 162, 72] : [124, 162, 72];

    const fondoHoja = () => {
      doc.setFillColor(...PAPEL);
      doc.rect(0, 0, W, H, "F");
      doc.setDrawColor(...RENGLON);
      doc.setLineWidth(0.5);
      for (let yy = rulesTop; yy <= rulesBottom; yy += LH) doc.line(CX - 8, yy, CR, yy);
      doc.setDrawColor(...MARGEN);
      doc.setLineWidth(1);
      doc.line(CX - 14, PAD + 6, CX - 14, H - PAD - 6);
      doc.setDrawColor(...MARCO);
      doc.setLineWidth(0.8);
      doc.rect(PAD, PAD, W - PAD * 2, H - PAD * 2);
    };

    // ---- Portada ----
    doc.setFillColor(...PAPEL);
    doc.rect(0, 0, W, H, "F");
    doc.setDrawColor(...MARCO);
    doc.setLineWidth(1.4);
    doc.rect(PAD, PAD, W - PAD * 2, H - PAD * 2);
    doc.setLineWidth(0.6);
    doc.rect(PAD + 6, PAD + 6, W - (PAD + 6) * 2, H - (PAD + 6) * 2);

    doc.setFont("times", "italic");
    doc.setFontSize(13);
    doc.setTextColor(...TINTA_SUAVE);
    doc.text("mi", W / 2, H * 0.4, { align: "center" });
    doc.setFont("times", "bold");
    doc.setFontSize(34);
    doc.setTextColor(...FECHA_TINTA);
    doc.text("Journaling", W / 2, H * 0.4 + 34, { align: "center" });

    const dy = H * 0.4 + 62;
    doc.setDrawColor(...MARCO);
    doc.setLineWidth(0.8);
    doc.line(W / 2 - 62, dy, W / 2 - 12, dy);
    doc.line(W / 2 + 12, dy, W / 2 + 62, dy);
    doc.setFillColor(...MARGEN);
    doc.triangle(W / 2 - 5, dy, W / 2 + 5, dy, W / 2, dy - 6, "F");
    doc.triangle(W / 2 - 5, dy, W / 2 + 5, dy, W / 2, dy + 6, "F");

    doc.setFont("times", "normal");
    doc.setFontSize(12);
    doc.setTextColor(...TINTA);
    const rango =
      dias.length > 1
        ? `${fechaCorta(dias[0].fecha)}   —   ${fechaCorta(dias[dias.length - 1].fecha)}`
        : fechaCorta(dias[0].fecha);
    doc.text(rango, W / 2, dy + 28, { align: "center" });
    doc.setFontSize(10);
    doc.setTextColor(...TINTA_SUAVE);
    doc.text(
      `${dias.length} ${dias.length === 1 ? "día" : "días"}`,
      W / 2,
      dy + 46,
      { align: "center" }
    );
    doc.setFont("times", "italic");
    doc.setFontSize(9);
    doc.text("Growth", W / 2, H - PAD - 16, { align: "center" });

    // ---- Hojas ----
    dias.forEach((e, idx) => {
      doc.addPage();
      fondoHoja();

      doc.setFont("times", "bold");
      doc.setFontSize(15);
      doc.setTextColor(...FECHA_TINTA);
      doc.text(fechaLarga(e.fecha), CX - 8, 64);

      if (Number(e.animo) > 0) {
        const label = ANIMO_LABELS[Number(e.animo)] || "";
        doc.setFont("times", "normal");
        doc.setFontSize(9.5);
        const tw = doc.getTextWidth(label) + 20;
        const cx0 = CR - tw;
        const cy0 = 50;
        doc.setFillColor(...animoColor(Number(e.animo)));
        doc.roundedRect(cx0, cy0, tw, 16, 8, 8, "F");
        doc.setTextColor(45, 40, 30);
        doc.text(label, cx0 + tw / 2, cy0 + 11, { align: "center" });
      }

      doc.setDrawColor(...MARCO);
      doc.setLineWidth(0.6);
      doc.line(CX - 8, 76, CR, 76);

      let y = rulesTop - 3;
      const salto = () => {
        doc.addPage();
        fondoHoja();
        y = rulesTop - 3;
      };
      const bloque = (titulo, texto) => {
        if (!String(texto || "").trim()) return;
        if (titulo) {
          doc.setFont("times", "bolditalic");
          doc.setFontSize(11);
          doc.setTextColor(...PREGUNTA);
          doc.splitTextToSize(titulo, maxW).forEach((ln) => {
            if (y + LH > rulesBottom) salto();
            doc.text(ln, CX, y);
            y += LH;
          });
        }
        doc.setFont("times", "normal");
        doc.setFontSize(12);
        doc.setTextColor(...TINTA);
        doc.splitTextToSize(texto, maxW).forEach((ln) => {
          if (y + LH > rulesBottom) salto();
          doc.text(ln, CX, y);
          y += LH;
        });
        y += LH * 0.5;
      };

      const preg = preguntasVista(e);
      CAMPOS.forEach((p) => bloque(preg[p.campo], e[p.campo]));
      (e.extras || []).forEach((x) => bloque(x.texto, x.valor));
      if (e.libre) bloque(null, e.libre);
      // Cada hoja extra arranca en página nueva (salvo que la primera esté vacía).
      hojasDe(e.fecha).forEach((h) => {
        if (y > rulesTop - 3) salto();
        bloque(`Hoja ${h.n}`, h.texto);
      });

      doc.setFont("times", "italic");
      doc.setFontSize(9);
      doc.setTextColor(...TINTA_SUAVE);
      doc.text(String(idx + 1), W / 2, H - PAD - 12, { align: "center" });
    });

    doc.save("mi-journaling.pdf");
  };

  // Comparte el día activo como texto (share nativo del sistema o portapapeles)
  const compartirDia = async () => {
    const partes = [`Journaling — ${fechaLarga(fecha)}`];
    if (Number(entrada.animo) > 0) {
      partes.push(`Ánimo: ${emojiDe(entrada.animo)} ${ANIMO_LABELS[Number(entrada.animo)] || ""}`);
    }
    CAMPOS.forEach((p) => {
      if (String(entrada[p.campo] || "").trim()) {
        partes.push(`${preguntasActivas[p.campo]}\n${entrada[p.campo]}`);
      }
    });
    (entrada.extras || []).forEach((x) => {
      if (String(x.valor || "").trim()) partes.push(`${x.texto}\n${x.valor}`);
    });
    if (String(entrada.libre || "").trim()) partes.push(entrada.libre);
    hojasDia.forEach((h, i) => {
      if (String(h.texto || "").trim()) partes.push(`Hoja ${i + 2}\n${h.texto}`);
    });
    const texto = partes.join("\n\n");
    try {
      if (navigator.share) {
        await navigator.share({ title: "Mi journaling", text: texto });
      } else {
        await navigator.clipboard.writeText(texto);
        window.alert("Copiado al portapapeles ✅");
      }
    } catch {
      /* compartir cancelado */
    }
  };

  return (
    <div className={style.wrap}>
      {/* Calendario en popup (teléfono) */}
      {calOpen ? (
        <div className={style.calOverlay} onClick={() => setCalOpen(false)} role="presentation">
          <div className={style.calPopup} onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={style.calPopupCerrar}
              onClick={() => setCalOpen(false)}
              aria-label="Cerrar"
            >
              <FiX />
            </button>
            {renderCalendario()}
          </div>
        </div>
      ) : null}

      {/* El diario: a la izquierda el calendario y las herramientas, en el
          medio se escribe y a la derecha va el collage de fotos del día.
          No lleva título arriba: ocupa toda la pantalla. */}
      <div className={`${style.diario} ${style[`fondo_${fondo}`] || ""}`}>
        <aside className={style.lado}>
          {renderCalendario()}

          <p className={style.rachaLado}>
            {racha > 0
              ? `🔥 Racha de ${racha} ${racha === 1 ? "día" : "días"}`
              : "Escribí hoy y arrancá tu racha"}
          </p>

          <div className={style.herramientas}>
            <button
              type="button"
              className={style.herramienta}
              onClick={compartirDia}
              disabled={!tieneContenido(diaActivo)}
              title={tieneContenido(diaActivo) ? "Compartir este día" : "Escribí algo para poder compartir"}
              aria-label="Compartir este día"
            >
              <FiShare2 />
            </button>
            <button
              type="button"
              className={style.herramienta}
              onClick={descargarPDF}
              disabled={!hayPaginasEscritas}
              title={hayPaginasEscritas ? "Exportar en PDF" : "Todavía no hay hojas escritas"}
              aria-label="Exportar en PDF"
            >
              <FiDownload />
            </button>
            <button
              type="button"
              className={`${style.herramienta} ${metricasOpen ? style.herramientaOn : ""}`}
              onClick={() => setMetricasOpen((prev) => !prev)}
              title="Métricas de ánimo"
              aria-label="Métricas de ánimo"
              aria-pressed={metricasOpen}
            >
              <FiBarChart2 />
            </button>
            <button
              type="button"
              className={style.herramienta}
              onClick={() => setAyudaOpen(true)}
              title="Sugerencias: preguntas para inspirarte"
              aria-label="Sugerencias: preguntas para inspirarte"
            >
              <FiHelpCircle />
            </button>
          </div>

          <div className={style.fondos}>
            <span className={style.fondosLabel}>Fondo</span>
            <div className={style.fondosLista} role="group" aria-label="Color de fondo del diario">
              {FONDOS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`${style.fondoBtn} ${fondo === f.id ? style.fondoBtnOn : ""}`}
                  style={{ background: f.color }}
                  onClick={() => elegirFondo(f.id)}
                  title={`Fondo ${f.nombre}`}
                  aria-label={`Fondo ${f.nombre}`}
                  aria-pressed={fondo === f.id}
                />
              ))}
            </div>
          </div>

          {metricasOpen ? <div className={style.railCard}>{renderMetricas()}</div> : null}
        </aside>

        <section className={style.pagina} aria-label="Lo que escribís">
          <div className={style.paginaHead}>
            {/* Fila de arriba: la fecha y, a la derecha, las preguntas del día
                (en la primera hoja) o qué hoja es (en las demás) */}
            <div className={style.paginaFila}>
              <h2 className={style.titulo}>{fechaLarga(fecha)}</h2>
              <div className={style.paginaDerecha}>
                {!esHoy ? (
                  <button type="button" className={style.hoyBtn} onClick={() => irADia(hoyLocal())}>
                    Volver a hoy
                  </button>
                ) : null}
                {hojaActiva ? (
                  <span className={style.hojaEtiqueta}>
                    Hoja {numeroHoja}
                    <button
                      type="button"
                      className={style.hojaBorrar}
                      onClick={borrarHoja}
                      disabled={hojaOcupada}
                      aria-label="Borrar esta hoja"
                      title="Borrar esta hoja"
                    >
                      <FiTrash2 />
                    </button>
                  </span>
                ) : esHoy ? (
                  <div className={style.plantillasWrap}>
                    <button
                      type="button"
                      className={style.plantillaActualBtn}
                      onClick={() => setPlantillasOpen((prev) => !prev)}
                      aria-expanded={plantillasOpen}
                      title="Cambiar las preguntas"
                    >
                      <FiGrid /> {plantillaActiva ? plantillaActiva.tema : "Mis preguntas"}
                      <FiChevronDown />
                    </button>
                    {plantillasOpen ? (
                      <>
                        <div
                          className={style.plantillasBackdrop}
                          onClick={() => setPlantillasOpen(false)}
                          role="presentation"
                        />
                        <div className={style.plantillasMenu} role="menu">
                          <p className={style.plantillasTitulo}>Elegí un set de preguntas</p>
                          {PLANTILLAS.map((pl) => (
                            <button
                              key={pl.id}
                              type="button"
                              className={`${style.plantillaItem} ${
                                pl.id === plantillaActivaId ? style.plantillaItemActivo : ""
                              }`}
                              onClick={() => aplicarPlantilla(pl)}
                              role="menuitem"
                            >
                              <span className={style.plantillaTextos}>
                                <span className={style.plantillaNivel}>{pl.nivel}</span>
                                <span className={style.plantillaTema}>{pl.tema}</span>
                                <span className={style.plantillaHint}>{pl.hint}</span>
                              </span>
                              {pl.id === plantillaActivaId ? (
                                <FiCheck className={style.plantillaCheck} />
                              ) : null}
                            </button>
                          ))}
                          <button
                            type="button"
                            className={`${style.plantillaItem} ${style.plantillaItemPropio}`}
                            onClick={abrirEditorPreguntas}
                            role="menuitem"
                          >
                            <span className={style.plantillaTextos}>
                              <span className={style.plantillaTema}>
                                <FiEdit2 aria-hidden="true" /> Personalizar
                              </span>
                              <span className={style.plantillaHint}>Cambiá tus preguntas o agregá más</span>
                            </span>
                          </button>
                        </div>
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
            {/* Esta fila solo se ve en teléfono (el calendario) */}
            <div className={`${style.paginaControles} ${style.soloTelefono}`}>
              {/* Calendario en popup: solo en teléfono (en pantallas grandes está al costado) */}
              <button
                type="button"
                className={`${style.controlBtn} ${style.soloTelefono}`}
                onClick={() => setCalOpen(true)}
              >
                <FiCalendar /> Calendario
              </button>
            </div>
          </div>

          {hojaActiva ? (
            /* Hoja extra: todo el espacio es para escribir. Un clic en cualquier
               parte lleva el cursor al final del texto. */
            <div
              className={style.hojaZona}
              onClick={(e) => {
                if (e.target !== e.currentTarget) return;
                const hoja = e.currentTarget.querySelector("textarea");
                if (!hoja) return;
                hoja.focus();
                hoja.setSelectionRange(hoja.value.length, hoja.value.length);
              }}
            >
              <AutoTextarea
                key={hojaActiva.id}
                className={`${style.respuesta} ${style.hoja}`}
                value={hojaActiva.texto || ""}
                onChange={onCap(hojaActiva.texto || "", (v) => editarHoja(hojaActiva.id, { texto: v }))}
                placeholder="Escribí lo que quieras…"
                etiqueta={`Hoja ${numeroHoja} de este día`}
              />
            </div>
          ) : (
            <>
              {/* Ánimo del día: la pregunta a la izquierda y las caritas en el
                  extremo derecho de la misma línea. */}
              <div className={style.animo}>
                <div className={style.animoFila}>
                  <p className={style.pregunta}>
                    {esHoy ? "¿Cómo te sentís hoy?" : "¿Cómo me sentí ese día?"}
                  </p>
                  <div className={style.caritas} role="group" aria-label="Ánimo del día">
                    {animoActual > 0 ? (
                      <span className={style.animoPalabra}>{ANIMO_LABELS[animoActual] || ""}</span>
                    ) : null}
                    {ANIMOS.map((a) => (
                      <button
                        key={a.valor}
                        type="button"
                        className={`${style.carita} ${animoActual === a.valor ? style.caritaOn : ""}`}
                        style={animoActual === a.valor ? { borderColor: ANIMO_COLORS[a.valor] } : undefined}
                        onClick={() => editar("animo", animoActual === a.valor ? 0 : a.valor)}
                        aria-pressed={animoActual === a.valor}
                        aria-label={ANIMO_LABELS[a.valor]}
                        title={ANIMO_LABELS[a.valor]}
                      >
                        {a.emoji}
                      </button>
                    ))}
                  </div>
                </div>
                {animoUnido && !(editandoPreguntas && esHoy) ? (
                  <AutoTextarea
                    className={style.respuesta}
                    value={entrada.gratitud}
                    onChange={onCap(entrada.gratitud, (v) => editar("gratitud", v))}
                    placeholder="¿Por qué? Contá qué lo provocó…"
                    etiqueta="¿Por qué te sentís así?"
                  />
                ) : null}
              </div>

              {editandoPreguntas && esHoy ? (
                <div className={style.editorPreguntas}>
                  {CAMPOS.map((p) => (
                    <input
                      key={p.campo}
                      className={style.preguntaInput}
                      value={borradorPreguntas[p.campo]}
                      onChange={(e) =>
                        setBorradorPreguntas((prev) => ({ ...prev, [p.campo]: e.target.value }))
                      }
                      placeholder={PREGUNTAS_DEFAULT[p.campo]}
                      maxLength={200}
                    />
                  ))}
                  {borradorExtras.map((x) => (
                    <div key={x.id} className={style.extraEditRow}>
                      <input
                        className={style.preguntaInput}
                        value={x.texto}
                        onChange={(e) =>
                          setBorradorExtras((prev) =>
                            prev.map((it) => (it.id === x.id ? { ...it, texto: e.target.value } : it))
                          )
                        }
                        placeholder="Tu pregunta…"
                        maxLength={200}
                      />
                      <button
                        type="button"
                        className={style.extraDelBtn}
                        onClick={() =>
                          setBorradorExtras((prev) => prev.filter((it) => it.id !== x.id))
                        }
                        aria-label="Quitar pregunta"
                      >
                        <FiTrash2 />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className={style.agregarPreguntaBtn}
                    onClick={() => setBorradorExtras((prev) => [...prev, { id: nuevoId(), texto: "" }])}
                  >
                    <FiPlus /> Agregar pregunta
                  </button>
                  <div className={style.editorAcciones}>
                    <button
                      type="button"
                      className={`${style.controlBtn} ${style.controlBtnFuerte}`}
                      onClick={guardarPreguntas}
                    >
                      <FiCheck /> Guardar preguntas
                    </button>
                    <button type="button" className={style.controlBtn} onClick={() => setEditandoPreguntas(false)}>
                      <FiX /> Cancelar
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {CAMPOS.filter((p) => !(animoUnido && p.campo === "gratitud")).map((p) => (
                    <div key={p.campo} className={style.bloque}>
                      <p className={style.pregunta}>{preguntasActivas[p.campo]}</p>
                      <AutoTextarea
                        className={style.respuesta}
                        value={entrada[p.campo]}
                        onChange={onCap(entrada[p.campo], (v) => editar(p.campo, v))}
                        placeholder={ayudaDe(preguntasActivas[p.campo])}
                        etiqueta={preguntasActivas[p.campo]}
                      />
                    </div>
                  ))}
                  {extrasActivos.map((x) => (
                    <div key={x.id} className={style.bloque}>
                      <p className={style.pregunta}>{x.texto}</p>
                      <AutoTextarea
                        className={style.respuesta}
                        value={valorExtra(x.id)}
                        onChange={onCap(valorExtra(x.id), (v) => editarExtra(x.id, v))}
                        placeholder={ayudaDe(x.texto)}
                        etiqueta={x.texto}
                      />
                    </div>
                  ))}
                  <div className={style.bloque}>
                    <p className={style.pregunta}>Notas libres</p>
                    <AutoTextarea
                      className={`${style.respuesta} ${style.respuestaLibre}`}
                      value={entrada.libre}
                      onChange={onCap(entrada.libre, (v) => editar("libre", v))}
                      placeholder="Lo que quieras dejar escrito de este día…"
                      etiqueta="Notas libres"
                    />
                  </div>
                </>
              )}
            </>
          )}

          {/* Pie: navegar entre días + estado de guardado */}
          <div className={style.pie}>
            <button
              type="button"
              className={style.pieBtn}
              onClick={() => irADia(diaVecino(-1))}
              aria-label="Día anterior"
              title="Día anterior"
            >
              <FiChevronLeft />
            </button>
            <span className={style.pieDia}>
              {esHoy ? "Hoy" : fecha.split("-").reverse().join("/")}
            </span>
            <button
              type="button"
              className={style.pieBtn}
              onClick={() => irADia(diaVecino(1))}
              disabled={esHoy}
              aria-label="Día siguiente"
              title="Día siguiente"
            >
              <FiChevronRight />
            </button>
            {/* Hojas del día: la 1 es la de las preguntas; las demás, en blanco */}
            <div className={style.hojasTabs} role="group" aria-label="Hojas de este día">
              <span className={style.hojasLabel}>Hoja</span>
              <button
                type="button"
                className={`${style.hojaTab} ${!hojaActiva ? style.hojaTabOn : ""}`}
                onClick={() => setHojaId("")}
                aria-pressed={!hojaActiva}
                title="Hoja 1: tus preguntas"
              >
                1
              </button>
              {hojasDia.map((h, i) => (
                <button
                  key={h.id}
                  type="button"
                  className={`${style.hojaTab} ${hojaActiva?.id === h.id ? style.hojaTabOn : ""}`}
                  onClick={() => setHojaId(h.id)}
                  aria-pressed={hojaActiva?.id === h.id}
                  title={`Hoja ${i + 2}`}
                >
                  {i + 2}
                </button>
              ))}
              {diaCargado && hojasDia.length < MAX_HOJAS ? (
                <button
                  type="button"
                  className={`${style.hojaTab} ${style.hojaMas}`}
                  onClick={agregarHoja}
                  disabled={hojaOcupada}
                  title="Agregar una hoja en blanco, con su propio collage"
                  aria-label="Agregar una hoja"
                >
                  <FiPlus />
                </button>
              ) : null}
            </div>
            <span className={style.guardado}>
              {guardando ? "Guardando…" : "Guardado ✓"}
            </span>
          </div>
        </section>

        <section className={style.collageCol} aria-label="Fotos de esta hoja">
          <JournalCollage
            key={`${fecha}-${hojaActiva ? hojaActiva.id : "1"}-${collageId || "propio"}`}
            fotos={
              diaCargado
                ? (collageId ? fotosCollage[collageId] : hojaActiva ? hojaActiva.fotos : entrada.fotos) || []
                : []
            }
            bloqueado={!diaCargado || (collageId ? faltaCollage : faltanFotos)}
            textoQuitar={
              collageVisto
                ? `¿Quitar esta foto del collage «${collageVisto.nombre}»? Deja de verse en todos los días que lo usan.`
                : undefined
            }
            cabecera={
              diaCargado ? (
                <div className={style.collageBar}>
                  <div className={style.collageFila}>
                    <div className={`${style.plantillasWrap} ${style.collageSelWrap}`}>
                      <button
                        type="button"
                        className={`${style.plantillaActualBtn} ${style.collageSel}`}
                        onClick={() => {
                          setCollageMenu((prev) => !prev);
                          setNombrando(null);
                        }}
                        aria-expanded={collageMenu}
                        title="Elegir qué fotos van en esta hoja"
                      >
                        <FiImage />
                        <span className={style.collageSelNombre}>
                          {collageVisto ? collageVisto.nombre : "Fotos de esta hoja"}
                        </span>
                        <FiChevronDown />
                      </button>
                      {collageMenu ? (
                        <>
                          <div
                            className={style.plantillasBackdrop}
                            onClick={() => {
                              setCollageMenu(false);
                              setNombrando(null);
                            }}
                            role="presentation"
                          />
                          <div className={`${style.plantillasMenu} ${style.collageMenu}`} role="menu">
                            <p className={style.plantillasTitulo}>¿Qué fotos van en esta hoja?</p>
                            <button
                              type="button"
                              className={`${style.plantillaItem} ${!collageId ? style.plantillaItemActivo : ""}`}
                              onClick={() => elegirCollage("propio")}
                              role="menuitem"
                            >
                              <span className={style.plantillaTextos}>
                                <span className={style.plantillaTema}>Fotos solo de esta hoja</span>
                                <span className={style.plantillaHint}>Las que pegues quedan en este día</span>
                              </span>
                              {!collageId ? <FiCheck className={style.plantillaCheck} /> : null}
                            </button>
                            {colecciones.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                className={`${style.plantillaItem} ${c.id === collageId ? style.plantillaItemActivo : ""}`}
                                onClick={() => elegirCollage(c.id)}
                                role="menuitem"
                              >
                                <span className={style.plantillaTextos}>
                                  <span className={style.plantillaTema}>{c.nombre}</span>
                                  <span className={style.plantillaHint}>
                                    {textoFotos(cuantasFotos(c))}
                                    {c.id === fijado ? " · fijado" : ""}
                                  </span>
                                </span>
                                {c.id === collageId ? <FiCheck className={style.plantillaCheck} /> : null}
                              </button>
                            ))}

                            <div className={style.collageAcciones}>
                              {nombrando ? (
                                <form
                                  className={style.collageForm}
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    confirmarNombre();
                                  }}
                                >
                                  {nombrando.fijar ? (
                                    <p className={style.collageFormAyuda}>
                                      Para fijarlas, ponele un nombre a este grupo de fotos. Van a aparecer solas en
                                      todos los días.
                                    </p>
                                  ) : null}
                                  <input
                                    className={style.collageInput}
                                    value={nombrando.valor}
                                    onChange={(e) => setNombrando((prev) => ({ ...prev, valor: e.target.value }))}
                                    placeholder="Nombre del collage"
                                    aria-label="Nombre del collage"
                                    maxLength={40}
                                    autoFocus
                                  />
                                  <div className={style.collageFormBtns}>
                                    <button
                                      type="submit"
                                      className={`${style.controlBtn} ${style.controlBtnFuerte}`}
                                      disabled={!nombrando.valor.trim() || collageOcupado}
                                    >
                                      <FiCheck />
                                      {nombrando.modo === "duplicar"
                                        ? "Duplicar"
                                        : nombrando.fijar
                                          ? "Guardar y fijar"
                                          : "Guardar"}
                                    </button>
                                    <button type="button" className={style.controlBtn} onClick={() => setNombrando(null)}>
                                      Cancelar
                                    </button>
                                  </div>
                                </form>
                              ) : collageVisto ? (
                                <>
                                  <button
                                    type="button"
                                    className={style.collageAccion}
                                    onClick={() => setNombrando({ modo: "renombrar", valor: collageVisto.nombre })}
                                  >
                                    <FiEdit2 /> Cambiar el nombre
                                  </button>
                                  <button
                                    type="button"
                                    className={style.collageAccion}
                                    onClick={() => setNombrando({ modo: "duplicar", valor: `${collageVisto.nombre} (copia)`.slice(0, 40) })}
                                  >
                                    <FiCopy /> Duplicar
                                  </button>
                                  <button
                                    type="button"
                                    className={`${style.collageAccion} ${style.collageAccionBorrar}`}
                                    onClick={borrarCollage}
                                    disabled={collageOcupado}
                                  >
                                    <FiTrash2 /> Borrar este collage
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  className={style.collageAccion}
                                  onClick={() => setNombrando({ modo: "nuevo", valor: "" })}
                                >
                                  <FiPlus />
                                  {fotosPropias > 0 ? "Guardar estas fotos como collage…" : "Crear un collage nuevo…"}
                                </button>
                              )}
                            </div>
                          </div>
                        </>
                      ) : null}
                    </div>

                    {collageVisto ? (
                      <span
                        className={`${style.collageInfoWrap} ${collageInfo ? style.collageInfoAbierta : ""}`}
                      >
                        <button
                          type="button"
                          className={style.collageInfoBtn}
                          onClick={() => setCollageInfo((prev) => !prev)}
                          onBlur={() => setCollageInfo(false)}
                          aria-label="Cómo funciona este collage"
                          aria-expanded={collageInfo}
                          aria-describedby="collage-info"
                        >
                          <FiInfo />
                        </button>
                        <span id="collage-info" role="tooltip" className={style.collageInfoGlobo}>
                          {fijado === collageVisto.id ? "Aparece solo en todos los días. " : ""}
                          Lo que cambies acá cambia en todos los días que usan este collage.
                        </span>
                      </span>
                    ) : null}

                    {collageVisto ? (
                      <button
                        type="button"
                        className={`${style.collagePin} ${fijado === collageVisto.id ? style.collagePinOn : ""}`}
                        onClick={alternarFijado}
                        disabled={collageOcupado}
                        aria-pressed={fijado === collageVisto.id}
                        title={
                          fijado === collageVisto.id
                            ? "Dejar de fijarlo: ya no aparece solo en los días nuevos"
                            : "Fijarlo: aparece solo en todos los días y hojas que no tengan fotos propias"
                        }
                      >
                        {fijado === collageVisto.id ? <TbPinFilled /> : <TbPin />}
                        {fijado === collageVisto.id ? "Fijado" : "Fijar"}
                      </button>
                    ) : fotosPropias > 0 ? (
                      <button
                        type="button"
                        className={style.collagePin}
                        onClick={() => {
                          setNombrando({ modo: "nuevo", valor: "", fijar: true });
                          setCollageMenu(true);
                        }}
                        disabled={collageOcupado}
                        title="Fijar estas fotos: aparecen solas en todos los días y hojas que no tengan fotos propias"
                      >
                        <TbPin />
                        Fijar
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null
            }
            onCambiar={cambiarFotos}
            onAgregar={agregarFoto}
            onQuitar={quitarFoto}
          />
        </section>
      </div>

      {ayudaOpen ? <JournalAyuda onClose={() => setAyudaOpen(false)} /> : null}
    </div>
  );
}

export default Journaling;
