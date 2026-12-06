import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
  Animated,
  Alert,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { journalService } from "../api";
import { useTheme } from "../theme";
import JournalAyudaModal from "./JournalAyudaModal";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

// Ánimo del día: 1 (muy mal) a 5 (muy bien). 0 = sin marcar.
const ANIMOS = [
  { valor: 1, emoji: "😞" },
  { valor: 2, emoji: "😕" },
  { valor: 3, emoji: "😐" },
  { valor: 4, emoji: "🙂" },
  { valor: 5, emoji: "😄" },
];

// Preguntas guiadas estilo "5 minute journal". El texto es personalizable.
const PREGUNTAS_DEFAULT = {
  gratitud: "Hoy agradezco…",
  mejor: "Lo mejor de hoy fue…",
  distinto: "¿Qué harías distinto?",
};
const CAMPOS = [
  { campo: "gratitud", placeholder: "Una cosa alcanza." },
  { campo: "mejor", placeholder: "Un momento, una persona, un logro." },
  { campo: "distinto", placeholder: "Sin culpa: es para mañana." },
];

// Plantillas de preguntas por nivel/tema (arranque; se pueden editar igual).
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

// Verde y rojo de los botones Guardar/Cancelar sobre el papel claro.
const VERDE_PAPEL = "#4c7020";
const ROJO_PAPEL = "#c0392b";

// Color de cada nivel de ánimo (rojo → verde) para el gráfico.
const ANIMO_COLORS = { 1: "#e5484d", 2: "#e58a3a", 3: "#c9a23a", 4: "#8fbf3f", 5: "#14d95f" };

const ENTRADA_VACIA = { animo: 0, gratitud: "", mejor: "", distinto: "", libre: "", extras: [] };

let extraSeq = 0;
const nuevoId = () => `x${Date.now().toString(36)}${(extraSeq++).toString(36)}`;

const hoyLocal = () => {
  const d = new Date();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

const fechaLarga = (fecha) => {
  const [y, m, d] = fecha.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
};

const ANIMO_LABELS = { 1: "Muy mal", 2: "Mal", 3: "Normal", 4: "Bien", 5: "Muy bien" };

// Texto de ayuda de cada pregunta (los mismos de la web).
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

const capitalizar = (t) => {
  const txt = String(t || "");
  return txt.charAt(0).toUpperCase() + txt.slice(1);
};

// Letra de la hoja: serif, como en la web
const SERIF = Platform.OS === "ios" ? "Georgia" : "serif";
const escapeHtml = (t) =>
  String(t ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br/>");
const emojiDe = (animo) => ANIMOS.find((a) => a.valor === Number(animo))?.emoji || "·";

const pad = (n) => String(n).padStart(2, "0");
const WEEKDAYS = ["L", "M", "M", "J", "V", "S", "D"];

const dayKeyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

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

const tieneContenido = (e) =>
  Number(e?.animo) > 0 ||
  [e?.gratitud, e?.mejor, e?.distinto, e?.libre].some((c) => String(c || "").trim()) ||
  (Array.isArray(e?.extras) && e.extras.some((x) => String(x?.valor || "").trim()));

export default function JournalingPanel({ visible, onClose }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [fecha, setFecha] = useState(hoyLocal);
  const [entrada, setEntrada] = useState(ENTRADA_VACIA);
  const [historial, setHistorial] = useState([]);
  const [racha, setRacha] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [abierta, setAbierta] = useState(null);
  const [focoCampo, setFocoCampo] = useState(null);
  const [preguntas, setPreguntas] = useState(PREGUNTAS_DEFAULT);
  const [editandoPreguntas, setEditandoPreguntas] = useState(false);
  const [borradorPreguntas, setBorradorPreguntas] = useState(PREGUNTAS_DEFAULT);
  const [extras, setExtras] = useState([]); // definiciones [{id, texto}]
  const [borradorExtras, setBorradorExtras] = useState([]);
  const [plantillasOpen, setPlantillasOpen] = useState(false);
  const [vista, setVista] = useState("libro"); // libro (hoja editable) | calendario
  const [ayudaOpen, setAyudaOpen] = useState(false);
  // Menú "Utilidades" (plantillas / sugerencias / métricas) y popup de métricas
  const [utilidadesOpen, setUtilidadesOpen] = useState(false);
  const [metricasOpen, setMetricasOpen] = useState(false);
  const [calRef, setCalRef] = useState(() => new Date());
  const guardadoRef = useRef(null);

  // Switch Libro/Calendario con pastilla deslizante (igual que la web).
  const [toggleW, setToggleW] = useState(0);
  const toggleAnim = useRef(new Animated.Value(0)).current; // 0=libro, 1=calendario
  useEffect(() => {
    Animated.timing(toggleAnim, {
      toValue: vista === "calendario" ? 1 : 0,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [vista, toggleAnim]);

  const editarRef = useRef(() => {});

  const aplicar = useCallback((data) => {
    setEntrada(data?.hoy ? { ...ENTRADA_VACIA, ...data.hoy } : ENTRADA_VACIA);
    setHistorial(Array.isArray(data?.entradas) ? data.entradas : []);
    setRacha(Number(data?.racha) || 0);
    if (data?.preguntas) setPreguntas({ ...PREGUNTAS_DEFAULT, ...data.preguntas });
    setExtras(Array.isArray(data?.extras) ? data.extras : []);
  }, []);

  // Al abrir el panel volvemos siempre al día de hoy.
  useEffect(() => {
    if (visible) {
      setFecha(hoyLocal());
      setVista("libro"); // al abrir, siempre mostramos la hoja para escribir
    }
  }, [visible]);

  // Cargamos el día activo (hoy o el que se abra del calendario/flechas).
  useEffect(() => {
    if (!visible) return;
    setCargando(true);
    journalService
      .get(fecha)
      .then(({ data }) => aplicar(data))
      .catch(() => {})
      .finally(() => setCargando(false));
  }, [visible, fecha, aplicar]);

  // Autoguardado PARCIAL: se mandan solo los campos tocados en esta sesión.
  // Así un estado viejo o vacío jamás puede pisar lo que ya está guardado.
  const pendienteRef = useRef({});
  const guardarDiferido = useCallback(() => {
    if (guardadoRef.current) clearTimeout(guardadoRef.current);
    guardadoRef.current = setTimeout(async () => {
      const cambios = { ...pendienteRef.current };
      if (!Object.keys(cambios).length) return;
      pendienteRef.current = {};
      setGuardando(true);
      try {
        const { data } = await journalService.save({ ...cambios, fecha });
        setHistorial(Array.isArray(data?.entradas) ? data.entradas : []);
        setRacha(Number(data?.racha) || 0);
      } catch {
        // Reencola lo no guardado sin pisar ediciones nuevas.
        pendienteRef.current = { ...cambios, ...pendienteRef.current };
      } finally {
        setGuardando(false);
      }
    }, 800);
  }, [fecha]);

  useEffect(() => () => guardadoRef.current && clearTimeout(guardadoRef.current), []);

  const editar = (campo, valor) => {
    setEntrada((prev) => {
      if (prev[campo] === valor) return prev;
      return { ...prev, [campo]: valor };
    });
    pendienteRef.current[campo] = valor;
    guardarDiferido();
  };
  editarRef.current = editar;

  const editarExtra = (id, valor) => {
    const cur = entrada.extras || [];
    const existente = cur.find((x) => x.id === id);
    // Preserva el texto del snapshot (día viejo) o toma el de la config (hoy).
    const texto = existente?.texto || extras.find((x) => x.id === id)?.texto || "";
    const list = existente
      ? cur.map((x) => (x.id === id ? { ...x, texto, valor } : x))
      : [...cur, { id, texto, valor }];
    pendienteRef.current.extras = list;
    setEntrada((prev) => ({ ...prev, extras: list }));
    guardarDiferido();
  };

  // Preguntas extra a mostrar: hoy usa las definiciones de la config; los días
  // viejos, el snapshot que quedó en esa entrada.
  const extrasVista = () => {
    if (fecha === hoyLocal()) {
      return extras.map((d) => ({
        id: d.id,
        texto: d.texto,
        valor: (entrada.extras || []).find((x) => x.id === d.id)?.valor || "",
      }));
    }
    return (entrada.extras || []).map((x) => ({ id: x.id, texto: x.texto, valor: x.valor || "" }));
  };

  const elegirAnimo = (valor) => {
    editar("animo", Number(entrada.animo) === valor ? 0 : valor);
  };

  const guardarPreguntas = async () => {
    const limpio = borradorExtras
      .map((x) => ({ id: x.id || nuevoId(), texto: String(x.texto || "").trim() }))
      .filter((x) => x.texto);
    // Optimista: se ve el cambio al instante y guarda a la primera.
    setPreguntas({ ...PREGUNTAS_DEFAULT, ...borradorPreguntas });
    setExtras(limpio);
    setEditandoPreguntas(false);
    try {
      // Siempre en HOY: cambiar preguntas nunca reescribe los días viejos.
      const { data } = await journalService.savePreguntas({
        ...borradorPreguntas,
        extras: limpio,
        fecha: hoyLocal(),
      });
      if (data?.preguntas) setPreguntas({ ...PREGUNTAS_DEFAULT, ...data.preguntas });
      if (Array.isArray(data?.extras)) setExtras(data.extras);
    } catch {
      /* quedó lo optimista */
    }
  };

  const aplicarPlantilla = async (pl) => {
    setPlantillasOpen(false);
    const limpio = pl.extras.map((texto) => ({ id: nuevoId(), texto }));
    setPreguntas({ ...PREGUNTAS_DEFAULT, ...pl.base });
    setExtras(limpio);
    try {
      const { data } = await journalService.savePreguntas({ ...pl.base, extras: limpio, fecha: hoyLocal() });
      if (data?.preguntas) setPreguntas({ ...PREGUNTAS_DEFAULT, ...data.preguntas });
      if (Array.isArray(data?.extras)) setExtras(data.extras);
    } catch {
      /* quedó lo optimista */
    }
  };

  // Detecta qué plantilla coincide con las preguntas actuales (para marcarla).
  const eqTxt = (a, b) => String(a || "").trim() === String(b || "").trim();
  const plantillaActivaId =
    PLANTILLAS.find(
      (pl) =>
        eqTxt(pl.base.gratitud, preguntas.gratitud) &&
        eqTxt(pl.base.mejor, preguntas.mejor) &&
        eqTxt(pl.base.distinto, preguntas.distinto) &&
        pl.extras.length === extras.length &&
        pl.extras.every((t, i) => eqTxt(t, extras[i]?.texto))
    )?.id || null;

  // Guarda lo pendiente antes de cambiar de día (para no perder nada) y navega.
  const flushGuardado = async () => {
    if (guardadoRef.current) {
      clearTimeout(guardadoRef.current);
      guardadoRef.current = null;
    }
    const cambios = { ...pendienteRef.current };
    pendienteRef.current = {};
    if (!Object.keys(cambios).length) return;
    try {
      await journalService.save({ ...cambios, fecha });
    } catch {
      pendienteRef.current = { ...cambios, ...pendienteRef.current };
    }
  };

  const irADia = async (f, { libro = false } = {}) => {
    if (!f) return;
    if (f !== fecha) {
      await flushGuardado();
      setFecha(f);
    }
    if (libro) setVista("libro");
  };

  // Historial (otros días con contenido) + el día activo en vivo (editable).
  const mapEntradas = new Map();
  historial.filter(tieneContenido).forEach((e) => mapEntradas.set(e.fecha, e));
  mapEntradas.set(fecha, { ...entrada, fecha });
  const entradas = [...mapEntradas.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
  const porFecha = new Map(entradas.map((e) => [e.fecha, e]));

  // Ánimo en el tiempo (últimos 30 días con ánimo marcado).
  const animoSerie = entradas.filter((e) => Number(e.animo) > 0).slice(-30);

  // La página del libro es el día activo (el que se está editando).
  const libroIdx = entradas.findIndex((e) => e.fecha === fecha);
  // Sólo hoy se pueden cambiar las preguntas o elegir una plantilla.
  const esHoy = fecha === hoyLocal();

  // Semana en curso (lunes a domingo) para los puntitos de arriba.
  const semana = (() => {
    const [y, m, d] = hoyLocal().split("-").map(Number);
    const base = new Date(y, m - 1, d);
    const lunes = d - ((base.getDay() + 6) % 7);
    return WEEKDAYS.map((letra, i) => {
      const key = dayKeyOf(new Date(y, m - 1, lunes + i));
      return { letra, key, entrada: porFecha.get(key) };
    });
  })();

  const diaVecino = (delta) => {
    const [y, m, d] = fecha.split("-").map(Number);
    return dayKeyOf(new Date(y, m - 1, d + delta));
  };

  const animoActual = Number(entrada.animo) || 0;

  // Preguntas de una entrada: el día activo usa las actuales; los días viejos
  // usan el snapshot que quedó guardado ese día.
  const preguntasVista = (e) => {
    if (!e || e.fecha === fecha) return preguntas;
    const snap = e.preguntas || {};
    // Días viejos sin snapshot propio caen al DEFAULT (no a las preguntas
    // actuales): así cambiar las preguntas hoy nunca reescribe los días viejos.
    return {
      gratitud: snap.gratitud || PREGUNTAS_DEFAULT.gratitud,
      mejor: snap.mejor || PREGUNTAS_DEFAULT.mejor,
      distinto: snap.distinto || PREGUNTAS_DEFAULT.distinto,
    };
  };

  // La primera pregunta es la del ánimo: se responde en el bloque de caritas.
  const animoUnido = ES_PREGUNTA_ANIMO.test(
    String(preguntasVista(entradas[libroIdx])?.gratitud || "").trim()
  );

  // Exporta todas las hojas escritas como PDF con estilo de diario (papel
  // crema, renglones, margen coral, portada), igual que la web, y abre el
  // share del sistema para guardarlo o mandarlo.
  const [exportando, setExportando] = useState(false);
  const descargarPDF = async () => {
    const hojas = entradas;
    if (!hojas.length || exportando) return;
    setExportando(true);
    try {
      const fechaCorta = (f) => {
        const [y, m, d] = String(f).split("-");
        return `${d}/${m}/${y}`;
      };
      const animoColor = (v) => (v <= 2 ? "#c96c56" : v === 3 ? "#d4a248" : "#7ca248");
      const rango =
        hojas.length > 1
          ? `${fechaCorta(hojas[0].fecha)} &nbsp;—&nbsp; ${fechaCorta(hojas[hojas.length - 1].fecha)}`
          : fechaCorta(hojas[0].fecha);
      const bloque = (titulo, texto) =>
        String(texto || "").trim()
          ? `<div class="bloque">${titulo ? `<p class="pregunta">${escapeHtml(titulo)}</p>` : ""}<p class="texto">${escapeHtml(texto)}</p></div>`
          : "";
      const paginas = hojas
        .map((e, idx) => {
          const preg = preguntasVista(e);
          const animo = Number(e.animo) > 0 ? Number(e.animo) : 0;
          return `<section class="hoja">
            <div class="margen"></div>
            <header>
              <h2>${escapeHtml(fechaLarga(e.fecha))}</h2>
              ${animo ? `<span class="animo" style="background:${animoColor(animo)}">${ANIMO_LABELS[animo] || ""}</span>` : ""}
            </header>
            ${CAMPOS.map((p) => bloque(preg[p.campo], e[p.campo])).join("")}
            ${(e.extras || []).map((x) => bloque(x.texto, x.valor)).join("")}
            ${bloque(null, e.libre)}
            <footer>${idx + 1}</footer>
          </section>`;
        })
        .join("");
      const html = `<!doctype html><html><head><meta charset="utf-8"/>
        <style>
          @page { size: A5; margin: 0; }
          * { box-sizing: border-box; }
          body { margin: 0; font-family: Georgia, "Times New Roman", serif; color: #2c2620; }
          section { width: 148mm; height: 210mm; page-break-after: always; position: relative; background: #faf5e9; overflow: hidden; }
          section:last-child { page-break-after: auto; }
          .portada { display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
          .portada .marco { position: absolute; inset: 9mm; border: 1.4px solid #cdb28a; }
          .portada .marco2 { position: absolute; inset: 11mm; border: 0.6px solid #cdb28a; }
          .portada .mi { font-style: italic; color: #7a6c5e; font-size: 13pt; margin: 0; }
          .portada h1 { margin: 2mm 0 5mm; font-size: 34pt; color: #3a2d24; }
          .portada .rango { font-size: 12pt; margin: 0 0 2mm; }
          .portada .hojas { font-size: 10pt; color: #7a6c5e; margin: 0; }
          .portada .growth { position: absolute; bottom: 14mm; font-style: italic; font-size: 9pt; color: #7a6c5e; }
          .hoja { padding: 16mm 14mm 14mm 20mm; border: 0; }
          .hoja::before { content: ""; position: absolute; inset: 9mm; border: 0.8px solid #cdb28a; }
          .hoja::after { content: ""; position: absolute; top: 24mm; bottom: 20mm; left: 20mm; right: 14mm;
            background: repeating-linear-gradient(to bottom, transparent 0, transparent 6.4mm, #e6ddc9 6.4mm, #e6ddc9 6.6mm); z-index: 0; }
          .margen { position: absolute; top: 11mm; bottom: 11mm; left: 15mm; width: 1px; background: #c96c56; }
          header { position: relative; z-index: 1; display: flex; align-items: center; justify-content: space-between; border-bottom: 0.6px solid #cdb28a; padding-bottom: 2mm; margin-bottom: 4mm; }
          header h2 { margin: 0; font-size: 15pt; color: #3a2d24; text-transform: capitalize; }
          .animo { font-size: 9.5pt; color: #2d281e; border-radius: 999px; padding: 1mm 3mm; }
          .bloque { position: relative; z-index: 1; margin: 0 0 3mm; }
          .pregunta { margin: 0; font-style: italic; font-weight: bold; color: #4c7020; font-size: 11pt; line-height: 6.5mm; }
          .texto { margin: 0; font-size: 12pt; line-height: 6.5mm; white-space: pre-wrap; }
          footer { position: absolute; bottom: 11mm; left: 0; right: 0; text-align: center; font-style: italic; font-size: 9pt; color: #7a6c5e; }
        </style></head><body>
        <section class="portada">
          <div class="marco"></div><div class="marco2"></div>
          <p class="mi">mi</p>
          <h1>Journaling</h1>
          <p class="rango">${rango}</p>
          <p class="hojas">${hojas.length} ${hojas.length === 1 ? "hoja" : "hojas"}</p>
          <p class="growth">Growth</p>
        </section>
        ${paginas}
      </body></html>`;
      const { uri } = await Print.printToFileAsync({ html, width: 420, height: 595, base64: false });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: "application/pdf",
          UTI: "com.adobe.pdf",
          dialogTitle: "Mi journaling",
        });
      }
    } catch (e) {
      Alert.alert("No se pudo exportar", "Probá de nuevo en un momento.");
    } finally {
      setExportando(false);
    }
  };

  // Panel de métricas del ánimo (caritas): promedio + distribución.
  const renderMetricas = () => {
    const serie = animoSerie;
    if (serie.length < 1) {
      return (
        <View style={styles.metricasVacio}>
          <Ionicons name="stats-chart-outline" size={30} color={colors.muted} />
          <Text style={styles.metricasVacioText}>
            Marcá tu ánimo unos días y acá vas a ver cómo venís.
          </Text>
        </View>
      );
    }
    const LABELS = { 1: "muy bajo", 2: "bajo", 3: "normal", 4: "bien", 5: "muy bien" };
    const prom = Math.max(
      1,
      Math.min(5, Math.round(serie.reduce((a, e) => a + Number(e.animo), 0) / serie.length))
    );
    const distrib = [5, 4, 3, 2, 1].map((v) => ({
      v,
      count: serie.filter((e) => Number(e.animo) === v).length,
    }));
    const maxCount = Math.max(1, ...distrib.map((d) => d.count));
    return (
      <View style={styles.metricasBox}>
        <View style={styles.metricasHead}>
          <Text style={styles.metricasEmoji}>{emojiDe(prom)}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.metricasTit}>Tu ánimo en el tiempo</Text>
            <Text style={styles.metricasSub}>
              {serie.length} {serie.length === 1 ? "día" : "días"} · promedio {LABELS[prom]}
            </Text>
          </View>
        </View>
        {distrib.map((d) => (
          <View key={d.v} style={styles.metricasDistRow}>
            <Text style={styles.metricasCara}>{emojiDe(d.v)}</Text>
            <View style={styles.metricasBarTrack}>
              <View
                style={[
                  styles.metricasBarFill,
                  { width: `${(d.count / maxCount) * 100}%`, backgroundColor: ANIMO_COLORS[d.v] },
                ]}
              />
            </View>
            <Text style={styles.metricasCount}>{d.count}</Text>
          </View>
        ))}
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.safe, { paddingTop: insets.top }]}>
        {/* Encabezado */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.backBtn} accessibilityLabel="Volver">
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <View style={styles.titleRow}>
              <Text style={styles.title} numberOfLines={1}>
                Journaling
              </Text>
              {fecha !== hoyLocal() ? (
                <TouchableOpacity style={styles.hoyBtn} onPress={() => irADia(hoyLocal())}>
                  <Text style={styles.hoyBtnText}>Hoy</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <Text style={styles.rachaSub} numberOfLines={1}>
              {racha > 0
                ? `🔥 Racha de ${racha} ${racha === 1 ? "día" : "días"}`
                : "Escribí hoy y arrancá tu racha"}
            </Text>
          </View>
          {/* Utilidades: despliega Plantillas / Sugerencias / Métricas */}
          <TouchableOpacity
            style={styles.sugerenciasLink}
            onPress={() => setUtilidadesOpen(true)}
            hitSlop={8}
            accessibilityLabel="Utilidades"
          >
            <Text style={styles.sugerenciasLinkText}>Utilidades</Text>
            <Ionicons name="chevron-down" size={13} color={colors.green} />
          </TouchableOpacity>
        </View>

        {cargando ? (
          <View style={styles.loading}>
            <ActivityIndicator color={colors.green} />
          </View>
        ) : (
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
            keyboardVerticalOffset={0}
          >
            <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
              {/* Esta semana: una letra por día y un puntito si ese día se escribió */}
              <View style={styles.semana}>
                {semana.map((dia) => {
                  const escrito = dia.entrada && tieneContenido(dia.entrada);
                  return (
                    <TouchableOpacity
                      key={dia.key}
                      style={[styles.semanaDia, dia.key === fecha && styles.semanaDiaActivo]}
                      disabled={dia.key > hoyLocal()}
                      onPress={() => irADia(dia.key, { libro: true })}
                      accessibilityLabel={fechaLarga(dia.key)}
                    >
                      <Text style={styles.semanaLetra}>{dia.letra}</Text>
                      <View
                        style={[
                          styles.semanaPunto,
                          escrito && {
                            backgroundColor: ANIMO_COLORS[Number(dia.entrada.animo)] || "#5dc72d",
                            borderColor: "transparent",
                          },
                        ]}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Switch Libro / Calendario (solo íconos) + botón Métricas */}
              <View style={styles.vistaRow}>
                <View
                  style={styles.vistaToggle}
                  onLayout={(e) => setToggleW(e.nativeEvent.layout.width)}
                >
                  {toggleW > 0 ? (
                    <Animated.View
                      style={[
                        styles.vistaThumb,
                        {
                          width: (toggleW - 6) / 2,
                          transform: [
                            {
                              translateX: toggleAnim.interpolate({
                                inputRange: [0, 1],
                                outputRange: [0, (toggleW - 6) / 2],
                              }),
                            },
                          ],
                        },
                      ]}
                    />
                  ) : null}
                  <TouchableOpacity
                    style={styles.vistaBtn}
                    activeOpacity={0.8}
                    onPress={() => setVista("libro")}
                    accessibilityLabel="Libro"
                  >
                    <Ionicons
                      name="book-outline"
                      size={15}
                      color={vista === "libro" ? "#0e1a0e" : colors.muted}
                    />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.vistaBtn}
                    activeOpacity={0.8}
                    onPress={() => setVista("calendario")}
                    accessibilityLabel="Calendario"
                  >
                    <Ionicons
                      name="calendar-outline"
                      size={15}
                      color={vista === "calendario" ? "#0e1a0e" : colors.muted}
                    />
                  </TouchableOpacity>
                </View>

              </View>

              {vista === "calendario" ? (
                <View key="v-calendario" style={styles.calBox}>
                  <View style={styles.calNav}>
                    <TouchableOpacity
                      style={styles.calNavBtn}
                      onPress={() => setCalRef(new Date(calRef.getFullYear(), calRef.getMonth() - 1, 1))}
                    >
                      <Ionicons name="chevron-back" size={16} color={colors.text} />
                    </TouchableOpacity>
                    <Text style={styles.calMes}>
                      {calRef.toLocaleDateString("es-AR", { month: "long", year: "numeric" })}
                    </Text>
                    <View style={styles.calNavDerecha}>
                      <TouchableOpacity
                        style={styles.calNavBtn}
                        onPress={() => setCalRef(new Date(calRef.getFullYear(), calRef.getMonth() + 1, 1))}
                      >
                        <Ionicons name="chevron-forward" size={16} color={colors.text} />
                      </TouchableOpacity>
                      {racha > 0 ? (
                        <View style={styles.rachaPill}>
                          <Text style={styles.rachaText}>🔥 {racha} {racha === 1 ? "día" : "días"}</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                  <View style={styles.calWeekRow}>
                    {WEEKDAYS.map((d, i) => (
                      <Text key={`${d}-${i}`} style={styles.calWeekday}>
                        {d}
                      </Text>
                    ))}
                  </View>
                  <View style={styles.calGrid}>
                    {buildMonthGrid(calRef).map((d) => {
                      const key = dayKeyOf(d);
                      const e = porFecha.get(key);
                      const esHoy = key === hoyLocal();
                      const fuera = d.getMonth() !== calRef.getMonth();
                      const esFuturo = key > hoyLocal();
                      return (
                        <TouchableOpacity
                          key={key}
                          style={[
                            styles.calCell,
                            esHoy && styles.calCellHoy,
                            e && tieneContenido(e) && styles.calCellConEntrada,
                            key === fecha && styles.calCellActiva,
                          ]}
                          disabled={esFuturo}
                          onPress={() => irADia(key, { libro: true })}
                        >
                          <Text style={[styles.calDia, fuera && styles.calDiaFuera]}>{d.getDate()}</Text>
                          {e && tieneContenido(e) ? (
                            <View
                              style={[
                                styles.calDot,
                                { backgroundColor: ANIMO_COLORS[Number(e.animo)] || colors.greenBright },
                              ]}
                            />
                          ) : (
                            <View style={styles.calDotVacio} />
                          )}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <Text style={styles.calAyuda}>
                    Tocá cualquier día para abrirlo y escribir; el puntito marca los que ya tienen algo.
                  </Text>
                </View>
              ) : libroIdx < 0 ? (
                <View key="v-libro-vacio" style={styles.libroVacio}>
                  <Ionicons name="book-outline" size={26} color={colors.green} />
                  <Text style={styles.libroVacioText}>
                    Todavía no hay páginas escritas. Lo que escribas hoy va a aparecer acá.
                  </Text>
                </View>
              ) : (
                <View key="v-libro" style={styles.libroPage}>
                  <View style={styles.libroHead}>
                    <Text style={styles.libroFecha}>
                      {capitalizar(fechaLarga(entradas[libroIdx].fecha))}
                    </Text>
                  </View>

                  {true ? (
                    /* Día activo: se escribe directo sobre el papel */
                    <>
                      {fecha === hoyLocal() ? (
                      <View style={styles.libroEditRow}>
                        {editandoPreguntas ? (
                          <>
                            <TouchableOpacity
                              style={[styles.libroEditBtn, styles.libroEditBtnGuardar]}
                              onPress={guardarPreguntas}
                            >
                              <Ionicons name="checkmark" size={13} color={VERDE_PAPEL} />
                              <Text style={[styles.libroEditBtnText, styles.libroEditBtnTextGuardar]}>
                                Guardar preguntas
                              </Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[styles.libroEditBtn, styles.libroEditBtnCancelar]}
                              onPress={() => setEditandoPreguntas(false)}
                            >
                              <Ionicons name="close" size={13} color={ROJO_PAPEL} />
                              <Text style={[styles.libroEditBtnText, styles.libroEditBtnTextCancelar]}>
                                Cancelar
                              </Text>
                            </TouchableOpacity>
                          </>
                        ) : (
                          <TouchableOpacity
                            style={styles.libroEditBtn}
                            onPress={() => {
                              setBorradorPreguntas(preguntas);
                              setBorradorExtras(extras.map((x) => ({ ...x })));
                              setEditandoPreguntas(true);
                            }}
                          >
                            <Ionicons name="pencil" size={12} color="#2b2416" />
                            <Text style={styles.libroEditBtnText}>Personalizar preguntas</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                      ) : null}

                      {/* Ánimo del día, sobre el papel */}
                      <View style={styles.libroBloque}>
                        <Text style={styles.libroPregunta}>
                          {esHoy ? "¿Cómo te sentís hoy?" : "¿Cómo me sentí ese día?"}
                        </Text>
                        <View style={styles.caritas}>
                          {ANIMOS.map((a) => {
                            const elegida = animoActual === a.valor;
                            return (
                              <TouchableOpacity
                                key={a.valor}
                                style={[
                                  styles.carita,
                                  elegida && { borderColor: ANIMO_COLORS[a.valor], backgroundColor: "#ffffff" },
                                ]}
                                onPress={() => editar("animo", elegida ? 0 : a.valor)}
                                accessibilityLabel={ANIMO_LABELS[a.valor]}
                                accessibilityState={{ selected: elegida }}
                              >
                                <Text style={[styles.caritaEmoji, !elegida && styles.caritaEmojiOff]}>
                                  {a.emoji}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                        </View>
                        {animoActual > 0 ? (
                          <Text style={styles.animoTexto}>
                            {esHoy ? "Hoy me siento" : "Me sentí"} {ANIMO_LABELS[animoActual]}
                          </Text>
                        ) : null}
                        {animoUnido && !editandoPreguntas ? (
                          <TextInput
                            style={[styles.libroInput, !entrada.gratitud && styles.libroInputVacio]}
                            value={entrada.gratitud}
                            onChangeText={(v) => editar("gratitud", v)}
                            placeholder="¿Por qué? Contá qué lo provocó…"
                            placeholderTextColor="rgba(43, 36, 22, 0.38)"
                            autoCapitalize="sentences"
                            multiline
                          />
                        ) : null}
                      </View>

                      {CAMPOS.filter(
                        (p) => !(animoUnido && !editandoPreguntas && p.campo === "gratitud")
                      ).map((p) => (
                        <View key={p.campo} style={styles.libroBloque}>
                          {editandoPreguntas ? (
                            <TextInput
                              style={styles.libroPreguntaInput}
                              value={borradorPreguntas[p.campo]}
                              onChangeText={(v) =>
                                setBorradorPreguntas((prev) => ({ ...prev, [p.campo]: v }))
                              }
                              placeholder={PREGUNTAS_DEFAULT[p.campo]}
                              placeholderTextColor="rgba(138, 90, 42, 0.5)"
                              maxLength={200}
                            />
                          ) : (
                            <Text style={styles.libroPregunta}>{preguntasVista(entradas[libroIdx])[p.campo]}</Text>
                          )}
                          <TextInput
                            style={[styles.libroInput, !entrada[p.campo] && styles.libroInputVacio]}
                            value={entrada[p.campo]}
                            onChangeText={(v) => editar(p.campo, v)}
                            placeholder={ayudaDe(preguntasVista(entradas[libroIdx])[p.campo])}
                            placeholderTextColor="rgba(43, 36, 22, 0.38)"
                            autoCapitalize="sentences"
                            multiline
                            editable={!editandoPreguntas}
                          />
                        </View>
                      ))}

                      {/* Preguntas extra */}
                      {editandoPreguntas ? (
                        <>
                          {borradorExtras.map((x) => (
                            <View key={x.id} style={styles.extraEditRow}>
                              <TextInput
                                style={[styles.libroPreguntaInput, { flex: 1 }]}
                                value={x.texto}
                                onChangeText={(v) =>
                                  setBorradorExtras((prev) =>
                                    prev.map((it) => (it.id === x.id ? { ...it, texto: v } : it))
                                  )
                                }
                                placeholder="Tu pregunta…"
                                placeholderTextColor="rgba(138, 90, 42, 0.5)"
                                maxLength={200}
                              />
                              <TouchableOpacity
                                onPress={() =>
                                  setBorradorExtras((prev) => prev.filter((it) => it.id !== x.id))
                                }
                                hitSlop={8}
                              >
                                <Ionicons name="trash-outline" size={16} color="#8a5a2a" />
                              </TouchableOpacity>
                            </View>
                          ))}
                          <TouchableOpacity
                            style={styles.agregarPreguntaBtn}
                            onPress={() =>
                              setBorradorExtras((prev) => [...prev, { id: nuevoId(), texto: "" }])
                            }
                          >
                            <Ionicons name="add" size={15} color="#2b2416" />
                            <Text style={styles.agregarPreguntaText}>Agregar pregunta</Text>
                          </TouchableOpacity>
                        </>
                      ) : (
                        extrasVista().map((x) => (
                          <View key={x.id} style={styles.libroBloque}>
                            <Text style={styles.libroPregunta}>{x.texto}</Text>
                            <TextInput
                              style={[styles.libroInput, !x.valor && styles.libroInputVacio]}
                              value={x.valor}
                              onChangeText={(v) => editarExtra(x.id, v)}
                              placeholder={ayudaDe(x.texto)}
                              placeholderTextColor="rgba(43, 36, 22, 0.38)"
                              autoCapitalize="sentences"
                              multiline
                            />
                          </View>
                        ))
                      )}

                      <View style={styles.libroBloque}>
                        <Text style={styles.libroPregunta}>Notas libres</Text>
                        <TextInput
                          style={[
                            styles.libroInput,
                            styles.libroInputLibre,
                            !entrada.libre && styles.libroInputVacio,
                          ]}
                          value={entrada.libre}
                          onChangeText={(v) => editar("libre", v)}
                          placeholder="Lo que quieras dejar escrito de este día…"
                          placeholderTextColor="rgba(43, 36, 22, 0.38)"
                          autoCapitalize="sentences"
                          multiline
                          editable={!editandoPreguntas}
                        />
                      </View>
                    </>
                  ) : (
                    /* Páginas anteriores: solo lectura */
                    <>
                      {CAMPOS.map((p) =>
                        entradas[libroIdx][p.campo] ? (
                          <View key={p.campo}>
                            <Text style={styles.libroPregunta}>{preguntas[p.campo]}</Text>
                            <Text style={styles.libroTexto}>{entradas[libroIdx][p.campo]}</Text>
                          </View>
                        ) : null
                      )}
                      {entradas[libroIdx].libre ? (
                        <Text style={styles.libroTexto}>{entradas[libroIdx].libre}</Text>
                      ) : null}
                    </>
                  )}

                  <View style={styles.libroNav}>
                    <TouchableOpacity
                      style={styles.libroNavBtn}
                      onPress={() => irADia(diaVecino(-1))}
                      accessibilityLabel="Día anterior"
                    >
                      <Ionicons name="chevron-back" size={16} color="#2b2416" />
                    </TouchableOpacity>
                    <Text style={styles.libroPagina}>
                      {esHoy ? "Hoy" : fecha.split("-").reverse().join("/")}
                    </Text>
                    <TouchableOpacity
                      style={[styles.libroNavBtn, esHoy && styles.libroNavBtnOff]}
                      disabled={esHoy}
                      onPress={() => irADia(diaVecino(1))}
                      accessibilityLabel="Día siguiente"
                    >
                      <Ionicons name="chevron-forward" size={16} color="#2b2416" />
                    </TouchableOpacity>
                    <Text style={styles.libroGuardado}>{guardando ? "Guardando…" : "Guardado ✓"}</Text>
                  </View>
                </View>
              )}
            </ScrollView>
          </KeyboardAvoidingView>
        )}

        {/* Menú Utilidades: se despliega bajo el botón, arriba a la derecha */}
        <Modal
          visible={utilidadesOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setUtilidadesOpen(false)}
        >
          <TouchableOpacity
            style={styles.utilidadesBackdrop}
            activeOpacity={1}
            onPress={() => setUtilidadesOpen(false)}
          >
            <View style={[styles.utilidadesMenu, { top: insets.top + 48 }]}>
              {[
                {
                  key: "plantillas",
                  label: "Plantillas",
                  hint: esHoy ? "Sets de preguntas" : "Solo para el día de hoy",
                  icon: "grid-outline",
                  disabled: !esHoy,
                  onPress: () => setPlantillasOpen(true),
                },
                {
                  key: "sugerencias",
                  label: "Sugerencias",
                  hint: "Preguntas para inspirarte",
                  icon: "help-circle-outline",
                  onPress: () => setAyudaOpen(true),
                },
                {
                  key: "metricas",
                  label: "Métricas de ánimo",
                  hint: "Cómo venís en el tiempo",
                  icon: "stats-chart-outline",
                  onPress: () => setMetricasOpen(true),
                },
                {
                  key: "pdf",
                  label: exportando ? "Exportando…" : "Exportar (PDF)",
                  hint: entradas.length
                    ? `${entradas.length} ${entradas.length === 1 ? "hoja escrita" : "hojas escritas"}`
                    : "Todavía no hay hojas escritas",
                  icon: "download-outline",
                  disabled: !entradas.length || exportando,
                  onPress: descargarPDF,
                },
              ].map((it, i, arr) => (
                <TouchableOpacity
                  key={it.key}
                  style={[
                    styles.utilidadesItem,
                    i === arr.length - 1 && { borderBottomWidth: 0 },
                    it.disabled && { opacity: 0.45 },
                  ]}
                  disabled={it.disabled}
                  onPress={() => {
                    setUtilidadesOpen(false);
                    it.onPress();
                  }}
                >
                  <View style={styles.utilidadesIcon}>
                    <Ionicons name={it.icon} size={16} color={colors.greenBright} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.utilidadesLabel}>{it.label}</Text>
                    <Text style={styles.utilidadesHint}>{it.hint}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={15} color={colors.muted} />
                </TouchableOpacity>
              ))}
            </View>
          </TouchableOpacity>
        </Modal>

        {/* Popup de métricas del ánimo */}
        <Modal
          visible={metricasOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setMetricasOpen(false)}
        >
          <TouchableOpacity
            style={styles.plantillasBackdrop}
            activeOpacity={1}
            onPress={() => setMetricasOpen(false)}
          >
            <View style={styles.metricasSheet}>
              <View style={styles.metricasSheetHead}>
                <Text style={styles.plantillasTitulo}>Métricas de ánimo</Text>
                <TouchableOpacity onPress={() => setMetricasOpen(false)} hitSlop={10}>
                  <Ionicons name="close" size={20} color={colors.muted} />
                </TouchableOpacity>
              </View>
              {renderMetricas()}
            </View>
          </TouchableOpacity>
        </Modal>

        {/* Menú de plantillas */}
        <Modal
          visible={plantillasOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setPlantillasOpen(false)}
        >
          <TouchableOpacity
            style={styles.plantillasBackdrop}
            activeOpacity={1}
            onPress={() => setPlantillasOpen(false)}
          >
            <View style={styles.plantillasSheet}>
              <Text style={styles.plantillasTitulo}>Elegí un set de preguntas</Text>
              {PLANTILLAS.map((pl) => {
                const activa = pl.id === plantillaActivaId;
                return (
                  <TouchableOpacity
                    key={pl.id}
                    style={[styles.plantillaItem, activa && styles.plantillaItemActivo]}
                    onPress={() => aplicarPlantilla(pl)}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.plantillaNivel, activa && styles.plantillaTxtActivo]}>
                        {pl.nivel}
                      </Text>
                      <Text style={[styles.plantillaTema, activa && styles.plantillaTxtActivo]}>
                        {pl.tema}
                      </Text>
                      <Text style={[styles.plantillaHint, activa && styles.plantillaTxtActivo]}>
                        {pl.hint}
                      </Text>
                    </View>
                    {activa ? <Ionicons name="checkmark" size={18} color="#0e1a0e" /> : null}
                  </TouchableOpacity>
                );
              })}
              <Text style={styles.plantillasPie}>Después las podés editar o escribir las tuyas.</Text>
            </View>
          </TouchableOpacity>
        </Modal>

        {/* Centro de ayuda: preguntas por tema para inspirarte */}
        <JournalAyudaModal visible={ayudaOpen} onClose={() => setAyudaOpen(false)} />
      </View>
    </Modal>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    loading: { flex: 1, alignItems: "center", justifyContent: "center" },

    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 12,
      paddingTop: 10,
      paddingBottom: 10,
    },
    backBtn: { padding: 4 },
    kicker: { color: colors.greenDark, fontSize: 11, fontWeight: "800", letterSpacing: 1.5 },
    kickerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    title: { color: colors.text, fontSize: 16, fontWeight: "500", marginTop: 1 },
    rachaSub: { color: colors.muted, fontSize: 11.5, fontWeight: "400", marginTop: 2 },

    // Esta semana: letra + puntito por día
    semana: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 2 },
    semanaDia: {
      alignItems: "center",
      gap: 5,
      paddingVertical: 6,
      paddingHorizontal: 9,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: "transparent",
    },
    semanaDiaActivo: { borderColor: colors.cardBorder },
    semanaLetra: { color: colors.muted, fontSize: 11, fontWeight: "400" },
    semanaPunto: {
      width: 8,
      height: 8,
      borderRadius: 4,
      borderWidth: 1,
      borderColor: colors.muted,
    },
    titleRow: { flexDirection: "row", alignItems: "flex-end", gap: 8, flexWrap: "nowrap" },
    rachaPill: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.greenBorder,
      backgroundColor: colors.greenSoft,
    },
    rachaText: { color: colors.green, fontSize: 13, fontWeight: "800" },

    scroll: { flexGrow: 1, paddingHorizontal: 16, paddingBottom: 30, gap: 12 },

    fechaRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      paddingVertical: 6,
    },
    fecha: { color: colors.text, fontSize: 16, fontWeight: "800", textTransform: "capitalize" },

    /* Sin caja: el slider vive suelto sobre el fondo */
    animoBox: { gap: 10, paddingHorizontal: 2 },
    animoLabelRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "flex-start",
      gap: 8,
    },
    animoLabel: { color: colors.muted, fontSize: 10.5, fontWeight: "800", letterSpacing: 1 },
    sugerenciasLink: { flexDirection: "row", alignItems: "center", gap: 4 },
    sugerenciasLinkText: { color: colors.green, fontSize: 12, fontWeight: "800" },
    // Menú Utilidades
    utilidadesBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.25)" },
    utilidadesMenu: {
      position: "absolute",
      right: 12,
      width: 250,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      overflow: "hidden",
    },
    utilidadesItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 11,
      paddingHorizontal: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.cardBorder,
    },
    utilidadesIcon: {
      width: 30,
      height: 30,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "rgba(93,199,45,0.14)",
    },
    utilidadesLabel: { color: colors.text, fontSize: 14, fontWeight: "800" },
    utilidadesHint: { color: colors.muted, fontSize: 11.5, fontWeight: "600", marginTop: 1 },
    // Popup de métricas
    metricasSheet: {
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.bg,
      padding: 12,
      gap: 8,
    },
    metricasSheetHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 4,
    },
    animoSliderRow: { flexDirection: "row", alignItems: "center" },
    animoSliderWrap: { flex: 1, height: 40, justifyContent: "center" },
    animoTrack: {
      height: 6,
      borderRadius: 999,
      backgroundColor: colors.cardSoft,
      overflow: "hidden",
    },
    animoFill: { height: "100%", borderRadius: 999, backgroundColor: colors.greenBright },
    /* Puntito vacío en cada posición donde cambia la cara */
    animoTick: {
      position: "absolute",
      top: 17,
      width: 6,
      height: 6,
      borderRadius: 999,
      borderWidth: 1.5,
      borderColor: colors.muted,
      backgroundColor: colors.card,
    },
    animoThumb: {
      position: "absolute",
      top: 5,
      width: 30,
      height: 30,
      alignItems: "center",
      justifyContent: "center",
    },
    animoThumbEmoji: { fontSize: 24 },
    calNavDerecha: { flexDirection: "row", alignItems: "center", gap: 8 },
    rachaEnHoja: {
      position: "absolute",
      top: 10,
      right: 10,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 999,
      backgroundColor: "rgba(93, 199, 45, 0.22)",
    },
    rachaEnHojaText: { color: "#2f6f35", fontSize: 11.5, fontWeight: "800" },
    hoyBtn: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.greenBorder,
      backgroundColor: colors.greenSoft,
    },
    hoyBtnText: { color: colors.green, fontSize: 12.5, fontWeight: "800" },
    calCellActiva: { borderColor: colors.greenBright },

    campoLabel: {
      color: colors.green,
      fontSize: 13,
      fontWeight: "800",
      marginBottom: 5,
    },
    input: {
      minHeight: 46,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      color: colors.text,
      fontSize: 15,
      lineHeight: 20,
    },
    inputLibre: { minHeight: 90, textAlignVertical: "top" },
    // Campo enfocado: borde verde brillante, como en Afirmaciones
    inputFoco: { borderColor: colors.greenBright, borderWidth: 1.5 },

    guardandoText: { color: colors.muted, fontSize: 12 },

    preguntasHead: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
    preguntasBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: colors.cardBorder,
    },
    preguntasBtnText: { color: colors.muted, fontSize: 11.5, fontWeight: "700" },
    preguntaInput: {
      minHeight: 38,
      paddingHorizontal: 10,
      paddingVertical: 8,
      marginBottom: 5,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.greenBorder,
      backgroundColor: colors.card,
      color: colors.green,
      fontSize: 13,
      fontWeight: "800",
    },

    animoChartBox: {
      padding: 12,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      gap: 8,
    },
    chartBars: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: 3,
      height: 64,
    },
    chartBar: { flex: 1, maxWidth: 22, borderRadius: 3 },
    chartLeyenda: { flexDirection: "row", justifyContent: "space-between" },
    chartLeyendaText: {
      color: colors.muted,
      fontSize: 10.5,
      fontWeight: "600",
      textTransform: "capitalize",
    },

    vistaRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
    vistaToggle: {
      position: "relative",
      alignSelf: "center",
      width: 150,
      flexDirection: "row",
      padding: 3,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
    },
    metricasBtn: {
      width: 46,
      height: 46,
      borderRadius: 999,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
    },
    metricasBtnActivo: {
      backgroundColor: colors.greenBright,
      borderColor: colors.greenBright,
    },
    // Panel de métricas del ánimo (caritas)
    metricasVacio: {
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
      paddingVertical: 40,
      paddingHorizontal: 20,
    },
    metricasVacioText: { color: colors.muted, textAlign: "center", fontSize: 13 },
    metricasBox: {
      gap: 12,
      padding: 16,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
    },
    metricasHead: { flexDirection: "row", alignItems: "center", gap: 12 },
    metricasEmoji: { fontSize: 34 },
    metricasTit: { color: colors.text, fontSize: 15, fontWeight: "800" },
    metricasSub: { color: colors.muted, fontSize: 12, marginTop: 2 },
    metricasDistRow: { flexDirection: "row", alignItems: "center", gap: 10 },
    metricasCara: { fontSize: 18, width: 26, textAlign: "center" },
    metricasBarTrack: {
      flex: 1,
      height: 12,
      borderRadius: 999,
      backgroundColor: "rgba(127,137,129,0.18)",
      overflow: "hidden",
    },
    metricasBarFill: { height: "100%", borderRadius: 999, minWidth: 4 },
    metricasCount: {
      width: 22,
      textAlign: "right",
      color: colors.muted,
      fontSize: 13,
      fontWeight: "700",
    },
    vistaThumb: {
      position: "absolute",
      top: 3,
      bottom: 3,
      left: 3,
      borderRadius: 999,
      backgroundColor: colors.greenBright,
    },
    vistaBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingVertical: 6,
      borderRadius: 999,
    },
    vistaBtnText: { color: colors.muted, fontSize: 13, fontWeight: "800" },
    vistaBtnTextActivo: { color: "#0e1a0e" },

    calBox: {
      flexGrow: 1,
      padding: 12,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      gap: 8,
    },
    calNav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    calNavBtn: {
      width: 30,
      height: 30,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    calMes: { color: colors.text, fontSize: 13.5, fontWeight: "800", textTransform: "capitalize" },
    calWeekRow: { flexDirection: "row" },
    calWeekday: {
      flex: 1,
      textAlign: "center",
      color: colors.muted,
      fontSize: 10.5,
      fontWeight: "800",
    },
    calGrid: { flexDirection: "row", flexWrap: "wrap" },
    calCell: {
      width: `${100 / 7}%`,
      minHeight: 42,
      alignItems: "center",
      justifyContent: "center",
      gap: 3,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: "transparent",
      paddingVertical: 4,
    },
    calCellHoy: { borderColor: colors.greenBorder },
    calCellConEntrada: { backgroundColor: colors.greenSoft },
    calDia: { color: colors.text, fontSize: 12.5, fontWeight: "600" },
    calDiaFuera: { opacity: 0.3 },
    calDot: { width: 6, height: 6, borderRadius: 999 },
    calDotVacio: { width: 6, height: 6 },
    calAyuda: { color: colors.muted, fontSize: 11.5 },

    /* Hoja de cuaderno: papel crema a propósito, no cambia con el tema */
    libroPage: {
      flexGrow: 1,
      minHeight: 440,
      padding: 18,
      borderRadius: 12,
      backgroundColor: "#faf5e9",
      overflow: "hidden",
      gap: 4,
    },
    // Fecha en serif con una línea debajo, como en la web
    libroHead: {
      paddingBottom: 10,
      marginBottom: 6,
      borderBottomWidth: 1,
      borderBottomColor: "rgba(138, 90, 42, 0.45)",
    },
    libroFecha: { color: "#2b2416", fontSize: 18, fontWeight: "700", fontFamily: SERIF },
    // Cada pregunta con su respuesta; una línea fina las separa
    libroBloque: {
      paddingTop: 8,
      paddingBottom: 4,
      borderBottomWidth: 1,
      borderBottomColor: "rgba(43, 36, 22, 0.14)",
    },
    libroPregunta: {
      color: VERDE_PAPEL,
      fontSize: 15,
      fontWeight: "700",
      fontStyle: "italic",
      fontFamily: SERIF,
    },
    libroTexto: { color: "#2b2416", fontSize: 15, lineHeight: 23, fontFamily: SERIF },
    // Caritas de ánimo
    caritas: { flexDirection: "row", gap: 8, marginTop: 8 },
    carita: {
      width: 40,
      height: 40,
      borderRadius: 10,
      borderWidth: 1.5,
      borderColor: "rgba(43, 36, 22, 0.16)",
      backgroundColor: "rgba(255, 255, 255, 0.55)",
      alignItems: "center",
      justifyContent: "center",
    },
    caritaEmoji: { fontSize: 20 },
    caritaEmojiOff: { opacity: 0.45 },
    animoTexto: {
      color: "#2b2416",
      fontSize: 13,
      fontStyle: "italic",
      fontFamily: SERIF,
      marginTop: 8,
    },
    // Fila propia alineada a la derecha, entre la fecha y las preguntas.
    libroEditRow: {
      flexDirection: "row",
      justifyContent: "flex-end",
      gap: 7,
      marginTop: 10,
      marginBottom: 4,
    },
    libroEditBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: "rgba(43, 36, 22, 0.3)",
    },
    libroEditBtnText: { color: "#2b2416", fontSize: 11, fontWeight: "400" },
    // Guardar / Cancelar mientras se editan las preguntas: borde fino de rayas, verde y rojo
    libroEditBtnGuardar: { borderColor: VERDE_PAPEL },
    libroEditBtnTextGuardar: { color: VERDE_PAPEL },
    libroEditBtnCancelar: { borderColor: ROJO_PAPEL },
    libroEditBtnTextCancelar: { color: ROJO_PAPEL },
    libroPreguntaInput: {
      color: VERDE_PAPEL,
      fontSize: 15,
      fontWeight: "700",
      fontStyle: "italic",
      paddingVertical: 4,
      paddingHorizontal: 0,
      borderBottomWidth: 1,
      borderBottomColor: "rgba(76, 112, 32, 0.4)",
      fontFamily: SERIF,
    },
    libroInput: {
      minHeight: 34,
      paddingVertical: 5,
      paddingHorizontal: 0,
      color: "#2b2416",
      fontSize: 15,
      lineHeight: 23,
      fontFamily: SERIF,
      textAlignVertical: "top",
    },
    // Sin texto: la ayuda se ve en cursiva
    libroInputVacio: { fontStyle: "italic" },
    libroInputLibre: { minHeight: 90 },
    plantillasBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 5,
      paddingVertical: 7,
      paddingHorizontal: 12,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
    },
    plantillasBtnText: { color: colors.text, fontSize: 13, fontWeight: "800" },
    plantillasBackdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.45)",
      justifyContent: "center",
      paddingHorizontal: 22,
    },
    plantillasSheet: {
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      padding: 10,
    },
    plantillasTitulo: {
      color: colors.muted,
      fontSize: 11,
      fontWeight: "800",
      letterSpacing: 0.6,
      textTransform: "uppercase",
      marginHorizontal: 6,
      marginBottom: 6,
      marginTop: 2,
    },
    plantillaItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      padding: 12,
      borderRadius: 12,
    },
    plantillaItemActivo: { backgroundColor: colors.greenBright },
    plantillaNivel: {
      color: colors.green,
      fontSize: 10.5,
      fontWeight: "800",
      letterSpacing: 0.4,
      textTransform: "uppercase",
    },
    plantillaTema: { color: colors.text, fontSize: 15, fontWeight: "800", marginTop: 1 },
    plantillaHint: { color: colors.muted, fontSize: 12.5, marginTop: 1 },
    plantillaTxtActivo: { color: "#0e1a0e" },
    plantillasPie: { color: colors.muted, fontSize: 11.5, marginHorizontal: 6, marginTop: 4, marginBottom: 2 },

    extraEditRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    agregarPreguntaBtn: {
      alignSelf: "flex-start",
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: "rgba(43, 36, 22, 0.4)",
    },
    agregarPreguntaText: { color: "#2b2416", fontSize: 12.5, fontWeight: "800" },
    libroGuardando: { color: "rgba(43, 36, 22, 0.5)", fontSize: 11.5 },

    // Pie de la hoja: día anterior / siguiente y estado de guardado
    libroNav: {
      marginTop: "auto",
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingTop: 12,
      borderTopWidth: 1,
      borderTopColor: "rgba(138, 90, 42, 0.45)",
    },
    libroNavBtn: {
      width: 30,
      height: 30,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: "rgba(43, 36, 22, 0.3)",
      alignItems: "center",
      justifyContent: "center",
    },
    libroGuardado: { marginLeft: "auto", color: VERDE_PAPEL, fontSize: 12, fontWeight: "400" },
    libroNavBtnOff: { opacity: 0.3 },
    libroPagina: { color: "#2b2416", fontSize: 13, fontStyle: "italic", fontFamily: SERIF },
    libroVacio: {
      alignItems: "center",
      gap: 8,
      paddingVertical: 30,
      paddingHorizontal: 16,
      borderRadius: 14,
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: colors.cardBorder,
    },
    libroVacioText: { color: colors.muted, fontSize: 12.5, textAlign: "center", lineHeight: 17 },

    historial: {
      marginTop: 6,
      paddingTop: 14,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
      gap: 8,
    },
    historialTitulo: {
      color: colors.muted,
      fontSize: 10.5,
      fontWeight: "800",
      letterSpacing: 1.2,
      marginBottom: 2,
    },
    entrada: {
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      overflow: "hidden",
    },
    entradaHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: 9,
      paddingHorizontal: 12,
      paddingVertical: 11,
    },
    entradaEmoji: { width: 24, textAlign: "center", fontSize: 16 },
    entradaFecha: {
      flex: 1,
      color: colors.text,
      fontSize: 13.5,
      fontWeight: "700",
      textTransform: "capitalize",
    },
    entradaBody: { paddingHorizontal: 12, paddingBottom: 12, gap: 9 },
    entradaCampo: { gap: 2 },
    entradaCampoLabel: { color: colors.green, fontSize: 11.5, fontWeight: "800" },
    entradaCampoTexto: { color: colors.text, fontSize: 13.5, lineHeight: 19 },
  });
