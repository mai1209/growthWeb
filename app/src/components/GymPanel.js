import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path, Circle } from "react-native-svg";
import { useTheme } from "../theme";
import { gymService } from "../api";
import { EJERCICIOS_BASE } from "../utils/ejerciciosBase";

const VERDE = "#75f94c"; // verde de los botones y de lo seleccionado
const VERDE_TXT = "#06210a";

const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hoyKey = () => dayKey(new Date());
const addDays = (key, delta) => {
  const d = new Date(`${key}T00:00:00`);
  d.setDate(d.getDate() + delta);
  return dayKey(d);
};
const fechaLabel = (key) => {
  const hoy = hoyKey();
  if (key === hoy) return "Hoy";
  if (key === addDays(hoy, -1)) return "Ayer";
  if (key === addDays(hoy, 1)) return "Mañana";
  return new Date(`${key}T00:00:00`).toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "short" });
};
const fechaCorta = (key) =>
  new Date(`${key}T00:00:00`).toLocaleDateString("es-AR", { day: "numeric", month: "short" });
const norm = (s) =>
  String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();
const uid = () => `${Date.now()}${Math.floor(Math.random() * 1000)}`;
const soloNum = (v) => v.replace(",", ".").replace(/[^0-9.]/g, "");
const fmt = (n) => (Number(n) || 0).toLocaleString("es-AR", { maximumFractionDigits: 1 });

const DIAS_G = ["D", "L", "M", "M", "J", "V", "S"];
const DIA_NOMBRE = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const MESES_G = ["E", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
const RANGO = { semana: "los últimos 7 días", mes: "los últimos 30 días", anio: "los últimos 12 meses" };

const setsHechos = (ej) => (ej?.sets || []).filter((s) => s.hecha);
const volumenDe = (sets) => sets.reduce((a, s) => a + (Number(s.kg) || 0) * (Number(s.reps) || 0), 0);
const textoSet = (s) => (Number(s.kg) > 0 ? `${fmt(s.kg)} kg × ${Number(s.reps) || 0}` : `${Number(s.reps) || 0} reps`);

// La última vez que se hizo un ejercicio antes de una fecha: las series tildadas
// y, si ese día no se tildó ninguna, las que tengan repeticiones cargadas.
const sesionAnterior = (entrenos, nombre, fecha) => {
  const k = norm(nombre);
  const fechas = Object.keys(entrenos || {})
    .filter((f) => f < fecha)
    .sort()
    .reverse();
  for (const f of fechas) {
    const ej = (entrenos[f] || []).find((e) => norm(e.nombre) === k);
    if (!ej) continue;
    const hechas = setsHechos(ej);
    const sets = hechas.length ? hechas : (ej.sets || []).filter((s) => Number(s.reps) > 0);
    if (sets.length) return { fecha: f, sets };
  }
  return null;
};

// Path SVG suavizado (curvas) a partir de puntos [x,y].
function smoothPath(pts) {
  if (pts.length < 2) return pts.length ? `M ${pts[0][0]} ${pts[0][1]}` : "";
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    d += ` C ${p1[0] + (p2[0] - p0[0]) / 6} ${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6} ${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]} ${p2[1]}`;
  }
  return d;
}

export default function GymPanel() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [data, setData] = useState({ ejercicios: [], rutinas: [], entrenos: {} });
  const [cargando, setCargando] = useState(true);
  const [tab, setTab] = useState("hoy"); // hoy | rutinas | progreso
  const [fecha, setFecha] = useState(hoyKey());
  const [abrirRutinaNueva, setAbrirRutinaNueva] = useState(false); // desde Hoy se pidió crear una rutina
  const timerRef = useRef(null);
  const pendiente = useRef(null);

  useEffect(() => {
    gymService
      .get()
      .then(({ data: d }) => {
        setData({ ejercicios: d?.ejercicios || [], rutinas: d?.rutinas || [], entrenos: d?.entrenos || {} });
      })
      .catch(() => {})
      .finally(() => setCargando(false));
  }, []);

  // Guardado en el servidor, juntando lo que cambia en medio segundo. Los cambios
  // se acumulan (por día y por sección) para que uno no pise a otro que todavía no salió.
  const enviar = () => {
    const p = pendiente.current;
    pendiente.current = null;
    if (p) gymService.update(p).catch(() => {});
  };
  const push = (partial) => {
    const prev = pendiente.current || {};
    const junto = { ...prev, ...partial };
    if (prev.entrenos || partial.entrenos) junto.entrenos = { ...(prev.entrenos || {}), ...(partial.entrenos || {}) };
    pendiente.current = junto;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(enviar, 500);
  };
  // Al salir de la pantalla se manda lo que hubiera quedado esperando.
  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      enviar();
    },
    []
  );

  const dia = data.entrenos[fecha] || [];
  const guardarDiaDe = (f, nuevo) => {
    setData((prev) => ({ ...prev, entrenos: { ...prev.entrenos, [f]: nuevo } }));
    push({ entrenos: { [f]: nuevo } });
  };
  const guardarDia = (nuevo) => guardarDiaDe(fecha, nuevo);
  const guardarRutinas = (rutinas) => {
    setData((prev) => ({ ...prev, rutinas }));
    push({ rutinas });
  };

  const historialEj = useMemo(() => {
    const map = new Map();
    Object.values(data.entrenos || {}).forEach((arr) =>
      (arr || []).forEach((e) => {
        const k = norm(e.nombre);
        if (k && !map.has(k)) map.set(k, { nombre: e.nombre, grupo: e.grupo || "" });
      })
    );
    return [...map.values()];
  }, [data.entrenos]);

  const buscarEjercicios = (q) => {
    const nq = norm(q);
    if (nq.length < 1) return EJERCICIOS_BASE.slice(0, 8);
    const propios = [...historialEj, ...(data.ejercicios || [])];
    const dePropios = propios.filter((e) => norm(e.nombre).includes(nq));
    const deBase = EJERCICIOS_BASE.filter(
      (e) => (norm(e.nombre).includes(nq) || norm(e.grupo).includes(nq)) && !dePropios.some((p) => norm(p.nombre) === norm(e.nombre))
    );
    return [...dePropios, ...deBase].slice(0, 8);
  };

  const agregarEjercicio = (ej) => guardarDia([...dia, { id: uid(), nombre: ej.nombre, grupo: ej.grupo || "", sets: [{ kg: 0, reps: 0, hecha: false }] }]);
  const borrarEjercicio = (ej) =>
    Alert.alert("Quitar ejercicio", `Se quita "${ej.nombre}" de este día, con sus series.`, [
      { text: "Cancelar", style: "cancel" },
      { text: "Quitar", style: "destructive", onPress: () => guardarDia(dia.filter((e) => e.id !== ej.id)) },
    ]);
  const editarSets = (id, sets) => guardarDia(dia.map((e) => (e.id === id ? { ...e, sets } : e)));
  const vaciarDia = () =>
    Alert.alert("Vaciar día", "Se borran los ejercicios de este día y podés elegir otra rutina.", [
      { text: "Cancelar", style: "cancel" },
      { text: "Vaciar", style: "destructive", onPress: () => guardarDia([]) },
    ]);
  const ejerciciosDeRutina = (r) =>
    (r.ejercicios || []).map((e) => ({
      id: uid(),
      nombre: e.nombre,
      grupo: e.grupo || "",
      sets: Array.from({ length: Math.max(1, e.series || 1) }, () => ({ kg: e.kg || 0, reps: e.reps || 0, hecha: false })),
    }));
  const usarRutina = (r) => guardarDia([...dia, ...ejerciciosDeRutina(r)]);

  // Desde Rutinas: llevar una rutina al día de hoy y pasar a la pestaña Hoy.
  const entrenarHoy = (r) => {
    const hoy = hoyKey();
    const actual = data.entrenos[hoy] || [];
    const hacer = () => {
      guardarDiaDe(hoy, [...actual, ...ejerciciosDeRutina(r)]);
      setFecha(hoy);
      setTab("hoy");
    };
    if (!actual.length) return hacer();
    Alert.alert("Hoy ya tiene ejercicios", `¿Sumar también los de "${r.nombre}"?`, [
      { text: "Cancelar", style: "cancel" },
      { text: "Sumar", onPress: hacer },
    ]);
  };

  const TABS = [
    { k: "hoy", label: "Hoy" },
    { k: "rutinas", label: "Rutinas" },
    { k: "progreso", label: "Progreso" },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={[]}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Ionicons name="barbell-outline" size={20} color={colors.greenBright} />
          <Text style={styles.title}>Gym</Text>
        </View>
      </View>
      <View style={styles.tabs}>
        {TABS.map((t) => (
          <TouchableOpacity
            key={t.k}
            style={[styles.tab, tab === t.k && styles.tabOn]}
            onPress={() => setTab(t.k)}
            accessibilityRole="button"
            accessibilityState={{ selected: tab === t.k }}
          >
            <Text style={[styles.tabText, tab === t.k && styles.tabTextOn]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {cargando ? (
        <Text style={[styles.muted, styles.cargando]}>Cargando tu gym…</Text>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.scroll, tab === "rutinas" && styles.scrollFill]}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          keyboardDismissMode="interactive"
        >
          {tab === "hoy" ? (
            <Registro
              styles={styles}
              colors={colors}
              dia={dia}
              fecha={fecha}
              setFecha={setFecha}
              entrenos={data.entrenos}
              rutinas={data.rutinas}
              buscarEjercicios={buscarEjercicios}
              agregarEjercicio={agregarEjercicio}
              borrarEjercicio={borrarEjercicio}
              editarSets={editarSets}
              usarRutina={usarRutina}
              vaciarDia={vaciarDia}
              crearRutina={() => {
                setAbrirRutinaNueva(true);
                setTab("rutinas");
              }}
            />
          ) : tab === "rutinas" ? (
            <Rutinas
              styles={styles}
              colors={colors}
              rutinas={data.rutinas}
              guardarRutinas={guardarRutinas}
              buscarEjercicios={buscarEjercicios}
              entrenarHoy={entrenarHoy}
              abrirNueva={abrirRutinaNueva}
              alAbrirNueva={() => setAbrirRutinaNueva(false)}
            />
          ) : (
            <Progreso styles={styles} colors={colors} entrenos={data.entrenos} />
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

/* ---------------- Calendario ---------------- */
function Calendario({ styles, colors, fecha, setFecha, entrenos }) {
  const [expandido, setExpandido] = useState(false);
  const [mes, setMes] = useState(() => {
    const d = new Date(`${fecha}T00:00:00`);
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const hoy = hoyKey();

  const shiftFecha = (n) => setFecha(addDays(fecha, n));

  const renderDia = (dObj, key) => {
    const k = dayKey(dObj);
    const tiene = (entrenos[k] || []).length > 0;
    const sel = k === fecha;
    const esHoy = k === hoy;
    return (
      <View key={key} style={styles.calCell}>
        <TouchableOpacity
          style={[styles.calDia, sel && styles.calDiaSel, esHoy && !sel && styles.calDiaHoy]}
          onPress={() => setFecha(k)}
        >
          <Text style={[styles.calDiaText, sel && styles.calDiaTextSel]}>{dObj.getDate()}</Text>
          {tiene ? <View style={[styles.calDot, sel && styles.calDotSel]} /> : null}
        </TouchableOpacity>
      </View>
    );
  };

  const dowHeader = ["L", "M", "M", "J", "V", "S", "D"].map((d, i) => (
    <View key={`d${i}`} style={styles.calCell}>
      <Text style={styles.calDow}>{d}</Text>
    </View>
  ));

  const volverHoy =
    fecha !== hoy ? (
      <TouchableOpacity
        style={styles.volverHoy}
        onPress={() => {
          const d = new Date();
          setMes(new Date(d.getFullYear(), d.getMonth(), 1));
          setFecha(hoy);
        }}
        accessibilityRole="button"
      >
        <Ionicons name="return-up-back" size={14} color={colors.greenBright} />
        <Text style={styles.volverHoyText}>Volver a hoy</Text>
      </TouchableOpacity>
    ) : null;

  // ----- Colapsado: solo la semana de la fecha seleccionada -----
  if (!expandido) {
    const sel = new Date(`${fecha}T00:00:00`);
    const dow = (sel.getDay() + 6) % 7; // 0 = lunes
    const lunes = new Date(sel);
    lunes.setDate(sel.getDate() - dow);
    const semana = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(lunes);
      d.setDate(lunes.getDate() + i);
      return d;
    });
    return (
      <View style={styles.card}>
        <View style={styles.calHead}>
          <TouchableOpacity onPress={() => shiftFecha(-7)} hitSlop={8} accessibilityLabel="Semana anterior">
            <Ionicons name="chevron-back" size={18} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.calMes}>{sel.toLocaleDateString("es-AR", { month: "long", year: "numeric" })}</Text>
          <TouchableOpacity onPress={() => shiftFecha(7)} hitSlop={8} accessibilityLabel="Semana siguiente">
            <Ionicons name="chevron-forward" size={18} color={colors.text} />
          </TouchableOpacity>
        </View>
        <View style={styles.calGrid}>
          {dowHeader}
          {semana.map((d, i) => renderDia(d, i))}
        </View>
        <View style={styles.calPie}>
          <TouchableOpacity
            style={styles.calToggle}
            onPress={() => {
              setMes(new Date(sel.getFullYear(), sel.getMonth(), 1));
              setExpandido(true);
            }}
          >
            <Ionicons name="chevron-down" size={15} color={colors.muted} />
            <Text style={styles.calToggleText}>Ver mes</Text>
          </TouchableOpacity>
          {volverHoy}
        </View>
      </View>
    );
  }

  // ----- Expandido: mes completo -----
  const y = mes.getFullYear();
  const m = mes.getMonth();
  const dim = new Date(y, m + 1, 0).getDate();
  const primerDow = (new Date(y, m, 1).getDay() + 6) % 7;
  const celdas = [...Array(primerDow).fill(null), ...Array.from({ length: dim }, (_, i) => i + 1)];

  return (
    <View style={styles.card}>
      <View style={styles.calHead}>
        <TouchableOpacity onPress={() => setMes(new Date(y, m - 1, 1))} hitSlop={8} accessibilityLabel="Mes anterior">
          <Ionicons name="chevron-back" size={18} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.calMes}>{mes.toLocaleDateString("es-AR", { month: "long", year: "numeric" })}</Text>
        <TouchableOpacity onPress={() => setMes(new Date(y, m + 1, 1))} hitSlop={8} accessibilityLabel="Mes siguiente">
          <Ionicons name="chevron-forward" size={18} color={colors.text} />
        </TouchableOpacity>
      </View>
      <View style={styles.calGrid}>
        {dowHeader}
        {celdas.map((d, i) => (d == null ? <View key={i} style={styles.calCell} /> : renderDia(new Date(y, m, d), i)))}
      </View>
      <View style={styles.calPie}>
        <TouchableOpacity style={styles.calToggle} onPress={() => setExpandido(false)}>
          <Ionicons name="chevron-up" size={15} color={colors.muted} />
          <Text style={styles.calToggleText}>Ver semana</Text>
        </TouchableOpacity>
        {volverHoy}
      </View>
    </View>
  );
}

/* ---------------- Hoy: el entrenamiento del día ---------------- */
function Registro({ styles, colors, dia, fecha, setFecha, entrenos, rutinas, buscarEjercicios, agregarEjercicio, borrarEjercicio, editarSets, usarRutina, vaciarDia, crearRutina }) {
  const [agregando, setAgregando] = useState(false);
  const [q, setQ] = useState("");
  const sugerencias = agregando ? buscarEjercicios(q) : [];
  const totalSeries = dia.reduce((a, e) => a + (e.sets || []).length, 0);
  const hechas = dia.reduce((a, e) => a + setsHechos(e).length, 0);
  const volumen = dia.reduce((a, e) => a + volumenDe(setsHechos(e)), 0);
  const esFuturo = fecha > hoyKey();
  const sinEntreno = dia.length === 0;
  const completo = totalSeries > 0 && hechas === totalSeries;

  // Rutina que toca según el día de la semana de la fecha elegida.
  const nombreDia = DIA_NOMBRE[new Date(`${fecha}T00:00:00`).getDay()];
  const rutinaDelDia = rutinas.find((r) => r.dia === nombreDia);
  const otras = rutinas.filter((r) => r !== rutinaDelDia);

  const buscador = (
    <View style={styles.card}>
      <TextInput
        style={styles.input}
        autoFocus
        value={q}
        onChangeText={setQ}
        placeholder="Buscá un ejercicio…"
        placeholderTextColor={colors.muted}
      />
      {sugerencias.map((s, i) => (
        <TouchableOpacity
          key={i}
          style={styles.sugRow}
          onPress={() => {
            agregarEjercicio(s);
            setQ("");
            setAgregando(false);
          }}
        >
          <Text style={styles.sugNombre}>{s.nombre}</Text>
          {s.grupo ? <Text style={styles.sugGrupo}>{s.grupo}</Text> : null}
        </TouchableOpacity>
      ))}
      {q.trim() && !sugerencias.some((s) => norm(s.nombre) === norm(q)) ? (
        <TouchableOpacity
          style={styles.sugRow}
          onPress={() => {
            agregarEjercicio({ nombre: q.trim(), grupo: "" });
            setQ("");
            setAgregando(false);
          }}
        >
          <Ionicons name="add" size={16} color={colors.greenBright} />
          <Text style={styles.sugNombre}>Crear "{q.trim()}"</Text>
        </TouchableOpacity>
      ) : null}
      <TouchableOpacity style={styles.linkRow} onPress={() => setAgregando(false)}>
        <Text style={styles.muted}>Cancelar</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <>
      <Calendario styles={styles} colors={colors} fecha={fecha} setFecha={setFecha} entrenos={entrenos} />

      <View style={styles.dayBar}>
        <Text style={styles.diaSel}>{fechaLabel(fecha)}</Text>
        {dia.length ? (
          <View style={styles.dayBarDer}>
            <Text style={styles.muted}>
              {esFuturo ? `${dia.length} ${dia.length === 1 ? "ejercicio" : "ejercicios"}` : `${hechas} de ${totalSeries} series`}
            </Text>
            <TouchableOpacity style={styles.chicoBtn} onPress={vaciarDia}>
              <Ionicons name="trash-outline" size={14} color={colors.text} />
              <Text style={styles.chicoBtnText}>Vaciar</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      {dia.length && !esFuturo ? (
        <View style={styles.avanceTrack}>
          <View style={[styles.avanceFill, { width: `${totalSeries ? Math.round((hechas / totalSeries) * 100) : 0}%` }]} />
        </View>
      ) : null}

      {completo && !esFuturo ? (
        <View style={styles.completo}>
          <Ionicons name="checkmark-circle-outline" size={18} color={colors.greenBright} />
          <Text style={styles.completoText}>
            Entrenamiento completo · {hechas} series{volumen > 0 ? ` · ${fmt(volumen)} kg movidos` : ""}
          </Text>
        </View>
      ) : null}

      {dia.map((ej) => (
        <Ejercicio
          key={ej.id}
          styles={styles}
          colors={colors}
          ej={ej}
          previo={sesionAnterior(entrenos, ej.nombre, fecha)}
          onSets={(s) => editarSets(ej.id, s)}
          onBorrar={() => borrarEjercicio(ej)}
        />
      ))}

      {sinEntreno && !agregando ? (
        <View style={styles.card}>
          {rutinaDelDia ? (
            <>
              <Text style={styles.muted}>{esFuturo ? `El ${nombreDia.toLowerCase()} te toca` : "Hoy te toca"}</Text>
              <Text style={styles.heroNombre}>{rutinaDelDia.nombre}</Text>
              <Text style={styles.muted}>
                {(rutinaDelDia.ejercicios || []).map((e) => e.nombre).join(" · ") || "Sin ejercicios cargados"}
              </Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={() => usarRutina(rutinaDelDia)}>
                <Ionicons name={esFuturo ? "calendar-outline" : "play"} size={15} color={VERDE_TXT} />
                <Text style={styles.primaryBtnText}>{esFuturo ? "Planificar este día" : "Empezar entrenamiento"}</Text>
              </TouchableOpacity>
            </>
          ) : (
            <Text style={styles.cardTitle}>
              {rutinas.length ? (esFuturo ? "¿Qué vas a entrenar?" : "¿Qué entrenás?") : "Todavía no tenés rutinas"}
            </Text>
          )}

          {otras.length ? (
            <>
              {rutinaDelDia ? <Text style={[styles.muted, styles.otrasTitulo]}>O elegí otra rutina</Text> : null}
              {otras.map((r) => (
                <TouchableOpacity key={r.id} style={styles.rutinaMenuItem} onPress={() => usarRutina(r)}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rutinaMenuNombre}>{r.nombre}</Text>
                    <Text style={styles.muted}>
                      {(r.ejercicios || []).length} {(r.ejercicios || []).length === 1 ? "ejercicio" : "ejercicios"}
                      {r.dia ? ` · ${r.dia}` : ""}
                    </Text>
                  </View>
                  <Ionicons name={esFuturo ? "add" : "play"} size={16} color={colors.greenBright} />
                </TouchableOpacity>
              ))}
            </>
          ) : null}

          {!rutinas.length ? (
            <>
              <Text style={styles.muted}>Armá una rutina una vez y después empezás a entrenar con un toque.</Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={crearRutina}>
                <Ionicons name="add" size={16} color={VERDE_TXT} />
                <Text style={styles.primaryBtnText}>Crear rutina</Text>
              </TouchableOpacity>
            </>
          ) : null}

          <TouchableOpacity style={styles.linkRow} onPress={() => setAgregando(true)}>
            <Ionicons name="add" size={16} color={colors.greenBright} />
            <Text style={styles.linkText}>Cargar ejercicios sueltos</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {agregando ? (
        buscador
      ) : dia.length ? (
        <TouchableOpacity style={styles.addBtn} onPress={() => setAgregando(true)}>
          <Ionicons name="add" size={17} color={colors.text} />
          <Text style={styles.addBtnText}>Agregar ejercicio</Text>
        </TouchableOpacity>
      ) : null}
    </>
  );
}

function Ejercicio({ styles, colors, ej, previo, onSets, onBorrar }) {
  const setSet = (i, campo, val) => onSets(ej.sets.map((s, j) => (j === i ? { ...s, [campo]: val } : s)));
  const addSet = () => {
    const u = ej.sets[ej.sets.length - 1] || { kg: 0, reps: 0 };
    onSets([...ej.sets, { kg: u.kg, reps: u.reps, hecha: false }]);
  };
  const delSet = (i) => onSets(ej.sets.filter((_, j) => j !== i));
  const algunaHecha = ej.sets.some((s) => s.hecha);
  const repetirPrevio = () =>
    onSets(previo.sets.map((s) => ({ kg: Number(s.kg) || 0, reps: Number(s.reps) || 0, hecha: false })));

  return (
    <View style={styles.card}>
      <View style={styles.ejHead}>
        <View style={styles.ejHeadLeft}>
          <Text style={styles.cardTitle}>{ej.nombre}</Text>
          {ej.grupo ? <Text style={styles.ejGrupo}>{ej.grupo}</Text> : null}
        </View>
        <TouchableOpacity onPress={onBorrar} hitSlop={8} accessibilityLabel={`Quitar ${ej.nombre}`}>
          <Ionicons name="trash-outline" size={17} color={colors.muted} />
        </TouchableOpacity>
      </View>

      {/* Lo que se hizo la última vez, para saber de dónde partir */}
      {previo ? (
        <View style={styles.previoRow}>
          <Text style={styles.previoText}>
            Última vez · {fechaCorta(previo.fecha)}: {previo.sets.slice(0, 5).map(textoSet).join(" · ")}
            {previo.sets.length > 5 ? " …" : ""}
          </Text>
          {!algunaHecha ? (
            <TouchableOpacity style={styles.chicoBtn} onPress={repetirPrevio}>
              <Ionicons name="repeat-outline" size={14} color={colors.text} />
              <Text style={styles.chicoBtnText}>Repetir</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      <View style={styles.setsHeadRow}>
        <Text style={[styles.setsHeadTxt, { width: 26 }]}>#</Text>
        <Text style={[styles.setsHeadTxt, { flex: 1 }]}>Kg</Text>
        <Text style={[styles.setsHeadTxt, { flex: 1 }]}>Reps</Text>
        <View style={{ width: 68 }} />
      </View>
      {ej.sets.map((s, i) => (
        <View key={i} style={styles.setRow}>
          <Text style={styles.setNum}>{i + 1}</Text>
          <TextInput
            style={[styles.setInput, s.hecha && styles.setInputOn]}
            value={s.kg ? String(s.kg) : ""}
            onChangeText={(v) => setSet(i, "kg", Number(soloNum(v)) || 0)}
            keyboardType="decimal-pad"
            placeholder={previo?.sets[i]?.kg ? String(previo.sets[i].kg) : "0"}
            placeholderTextColor={colors.muted}
          />
          <TextInput
            style={[styles.setInput, s.hecha && styles.setInputOn]}
            value={s.reps ? String(s.reps) : ""}
            onChangeText={(v) => setSet(i, "reps", Number(soloNum(v)) || 0)}
            keyboardType="number-pad"
            placeholder={previo?.sets[i]?.reps ? String(previo.sets[i].reps) : "0"}
            placeholderTextColor={colors.muted}
          />
          <View style={styles.setActions}>
            <TouchableOpacity
              style={[styles.check, s.hecha && styles.checkOn]}
              onPress={() => setSet(i, "hecha", !s.hecha)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: !!s.hecha }}
              accessibilityLabel={`Serie ${i + 1} hecha`}
            >
              <Ionicons name="checkmark" size={16} color={s.hecha ? VERDE_TXT : colors.muted} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => delSet(i)} hitSlop={6} accessibilityLabel={`Quitar serie ${i + 1}`}>
              <Ionicons name="close" size={16} color={colors.muted} />
            </TouchableOpacity>
          </View>
        </View>
      ))}
      <TouchableOpacity style={styles.addSet} onPress={addSet}>
        <Ionicons name="add" size={15} color={colors.muted} />
        <Text style={styles.muted}>Agregar serie</Text>
      </TouchableOpacity>
    </View>
  );
}

/* ---------------- Rutinas ---------------- */
function Rutinas({ styles, colors, rutinas, guardarRutinas, buscarEjercicios, entrenarHoy, abrirNueva, alAbrirNueva }) {
  const nueva = () => ({ id: uid(), nombre: "", dia: "", ejercicios: [] });
  // Si se llega desde "Crear rutina" de la pestaña Hoy, se abre directo el editor
  // (una sola vez: el pedido se da por atendido apenas se abre).
  const [editando, setEditando] = useState(() => (abrirNueva ? nueva() : null));
  useEffect(() => {
    if (abrirNueva) alAbrirNueva();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const guardar = (r) => {
    if (!r.nombre.trim()) return;
    const existe = rutinas.some((x) => x.id === r.id);
    guardarRutinas(existe ? rutinas.map((x) => (x.id === r.id ? r : x)) : [...rutinas, r]);
    setEditando(null);
  };
  const borrar = (r) =>
    Alert.alert("Borrar rutina", `Se borra "${r.nombre}". Los entrenamientos ya cargados no se tocan.`, [
      { text: "Cancelar", style: "cancel" },
      { text: "Borrar", style: "destructive", onPress: () => guardarRutinas(rutinas.filter((x) => x.id !== r.id)) },
    ]);

  if (editando) {
    return <RutinaEditor styles={styles} colors={colors} rutina={editando} onGuardar={guardar} onCancelar={() => setEditando(null)} buscarEjercicios={buscarEjercicios} />;
  }

  return (
    <>
      <TouchableOpacity style={[styles.primaryBtn, styles.primaryBtnAncho]} onPress={() => setEditando(nueva())}>
        <Ionicons name="add" size={16} color={VERDE_TXT} />
        <Text style={styles.primaryBtnText}>Nueva rutina</Text>
      </TouchableOpacity>
      {rutinas.length === 0 ? (
        <Text style={styles.muted}>Todavía no tenés rutinas. Creá una para empezar a entrenar con un toque.</Text>
      ) : null}
      {rutinas.map((r) => (
        <View key={r.id} style={styles.card}>
          <View style={styles.ejHead}>
            <View style={styles.ejHeadLeft}>
              <Text style={styles.cardTitle}>{r.nombre}</Text>
              {r.dia ? <Text style={styles.ejGrupo}>{r.dia}</Text> : null}
            </View>
            <View style={styles.rowGap}>
              <TouchableOpacity onPress={() => setEditando(r)} hitSlop={6} accessibilityLabel={`Editar ${r.nombre}`}>
                <Ionicons name="create-outline" size={17} color={colors.muted} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => borrar(r)} hitSlop={6} accessibilityLabel={`Borrar ${r.nombre}`}>
                <Ionicons name="trash-outline" size={17} color={colors.muted} />
              </TouchableOpacity>
            </View>
          </View>
          {(r.ejercicios || []).map((e, i) => (
            <View key={i} style={styles.rutinaEjLi}>
              <Text style={styles.rutinaEjNombre}>{e.nombre}</Text>
              <Text style={styles.muted}>
                {e.series || 0} × {e.reps || 0}
                {e.kg ? ` · ${fmt(e.kg)} kg` : ""}
              </Text>
            </View>
          ))}
          {(r.ejercicios || []).length ? (
            <TouchableOpacity style={[styles.chicoBtn, styles.entrenarHoy]} onPress={() => entrenarHoy(r)}>
              <Ionicons name="play" size={13} color={colors.text} />
              <Text style={styles.chicoBtnText}>Entrenar hoy</Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.muted}>Sin ejercicios. Tocá el lápiz para sumarle.</Text>
          )}
        </View>
      ))}
    </>
  );
}

function RutinaEditor({ styles, colors, rutina, onGuardar, onCancelar, buscarEjercicios }) {
  const [nombre, setNombre] = useState(rutina.nombre);
  const [dia, setDia] = useState(rutina.dia || "");
  const [ejercicios, setEjercicios] = useState(rutina.ejercicios || []);
  const [q, setQ] = useState("");
  const sug = q.length >= 1 ? buscarEjercicios(q) : [];

  const addEj = (e) => {
    setEjercicios([...ejercicios, { nombre: e.nombre, grupo: e.grupo || "", series: 3, reps: 10, kg: 0 }]);
    setQ("");
  };
  const setEj = (i, c, v) => setEjercicios(ejercicios.map((e, j) => (j === i ? { ...e, [c]: v } : e)));
  const delEj = (i) => setEjercicios(ejercicios.filter((_, j) => j !== i));
  const DIAS = ["", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

  return (
    <View style={[styles.card, styles.editorFill]}>
      <Text style={styles.campoTitulo}>Nombre</Text>
      <TextInput style={styles.input} value={nombre} onChangeText={setNombre} placeholder="Push, Piernas, Full body…" placeholderTextColor={colors.muted} />
      <Text style={styles.campoTitulo}>Día de la semana</Text>
      <View style={styles.diaChips}>
        {DIAS.map((d) => (
          <TouchableOpacity key={d || "libre"} style={[styles.chip, dia === d && styles.chipOn]} onPress={() => setDia(d)}>
            <Text style={[styles.chipText, dia === d && styles.chipTextOn]}>{d || "Sin día"}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.campoTitulo}>Ejercicios</Text>
      {ejercicios.map((e, i) => (
        <View key={i} style={styles.rutinaEjEdit}>
          <View style={styles.rutinaEjTop}>
            <Text style={styles.rutinaEjNombreBig} numberOfLines={1}>
              {e.nombre}
            </Text>
            <TouchableOpacity onPress={() => delEj(i)} hitSlop={8} accessibilityLabel={`Quitar ${e.nombre}`}>
              <Ionicons name="close" size={18} color={colors.muted} />
            </TouchableOpacity>
          </View>
          <View style={styles.campoRow}>
            <View style={styles.campo}>
              <Text style={styles.campoLabel}>Series</Text>
              <TextInput style={styles.campoInput} value={e.series ? String(e.series) : ""} onChangeText={(v) => setEj(i, "series", Number(soloNum(v)) || 0)} keyboardType="number-pad" placeholder="0" placeholderTextColor={colors.muted} />
            </View>
            <View style={styles.campo}>
              <Text style={styles.campoLabel}>Reps</Text>
              <TextInput style={styles.campoInput} value={e.reps ? String(e.reps) : ""} onChangeText={(v) => setEj(i, "reps", Number(soloNum(v)) || 0)} keyboardType="number-pad" placeholder="0" placeholderTextColor={colors.muted} />
            </View>
            <View style={styles.campo}>
              <Text style={styles.campoLabel}>Kg</Text>
              <TextInput style={styles.campoInput} value={e.kg ? String(e.kg) : ""} onChangeText={(v) => setEj(i, "kg", Number(soloNum(v)) || 0)} keyboardType="decimal-pad" placeholder="0" placeholderTextColor={colors.muted} />
            </View>
          </View>
        </View>
      ))}

      <TextInput style={styles.input} value={q} onChangeText={setQ} placeholder="Agregar ejercicio…" placeholderTextColor={colors.muted} />
      {sug.map((s, i) => (
        <TouchableOpacity key={i} style={styles.sugRow} onPress={() => addEj(s)}>
          <Text style={styles.sugNombre}>{s.nombre}</Text>
          {s.grupo ? <Text style={styles.sugGrupo}>{s.grupo}</Text> : null}
        </TouchableOpacity>
      ))}
      {q.trim() && !sug.some((s) => norm(s.nombre) === norm(q)) ? (
        <TouchableOpacity style={styles.sugRow} onPress={() => addEj({ nombre: q.trim(), grupo: "" })}>
          <Ionicons name="add" size={16} color={colors.greenBright} />
          <Text style={styles.sugNombre}>Crear "{q.trim()}"</Text>
        </TouchableOpacity>
      ) : null}

      <View style={styles.editorSpacer} />

      <View style={styles.editorActions}>
        <TouchableOpacity style={styles.linkRow} onPress={onCancelar}>
          <Text style={styles.muted}>Cancelar</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.primaryBtn, !nombre.trim() && styles.primaryBtnOff]}
          onPress={() => onGuardar({ id: rutina.id, nombre, dia, ejercicios })}
        >
          <Text style={styles.primaryBtnText}>Guardar rutina</Text>
        </TouchableOpacity>
      </View>
      {!nombre.trim() ? <Text style={[styles.muted, styles.editorAyuda]}>Ponele un nombre para guardarla.</Text> : null}
    </View>
  );
}

/* ---------------- Progreso ---------------- */
function Progreso({ styles, colors, entrenos }) {
  const ejercicios = useMemo(() => {
    const map = new Map();
    Object.values(entrenos || {}).forEach((arr) => (arr || []).forEach((e) => map.set(norm(e.nombre), e.nombre)));
    return [...map.values()].sort();
  }, [entrenos]);
  const [idx, setIdx] = useState(0);
  const [periodo, setPeriodo] = useState("mes");
  const [metrica, setMetrica] = useState("kg");
  const elegido = ejercicios[idx] || ejercicios[0] || "";

  // Resumen de los últimos 7 días (solo series tildadas como hechas).
  const semana = useMemo(() => {
    const hoy = hoyKey();
    const desde = addDays(hoy, -6);
    const desdeAnt = addDays(hoy, -13);
    let dias = 0;
    let diasAnt = 0;
    let series = 0;
    let volumen = 0;
    const maxAntes = new Map();
    const maxSemana = new Map();
    const entrenados = new Set();
    Object.keys(entrenos || {})
      .sort()
      .forEach((k) => {
        if (k > hoy) return;
        let hechasDia = 0;
        (entrenos[k] || []).forEach((e) => {
          const hs = setsHechos(e);
          if (!hs.length) return;
          hechasDia += hs.length;
          const mx = Math.max(0, ...hs.map((s) => Number(s.kg) || 0));
          const nk = norm(e.nombre);
          if (k >= desde) {
            series += hs.length;
            volumen += volumenDe(hs);
            if (mx > 0) maxSemana.set(nk, Math.max(maxSemana.get(nk) || 0, mx));
          } else if (mx > 0) {
            maxAntes.set(nk, Math.max(maxAntes.get(nk) || 0, mx));
          }
        });
        if (!hechasDia) return;
        if (k >= desde) {
          dias += 1;
          entrenados.add(k);
        } else if (k >= desdeAnt) diasAnt += 1;
      });
    // Récord: se superó en la semana la mejor marca anterior de ese ejercicio.
    let records = 0;
    maxSemana.forEach((v, nk) => {
      if (maxAntes.has(nk) && v > maxAntes.get(nk)) records += 1;
    });
    const tira = Array.from({ length: 7 }, (_, i) => {
      const k = addDays(desde, i);
      return { k, label: DIAS_G[new Date(`${k}T00:00:00`).getDay()], on: entrenados.has(k) };
    });
    return { dias, diasAnt, series, volumen, records, tira };
  }, [entrenos]);

  const datosDia = (k) => {
    const ej = (entrenos[k] || []).find((e) => norm(e.nombre) === norm(elegido));
    if (!ej) return null;
    return {
      maxKg: Math.max(0, ...ej.sets.map((s) => Number(s.kg) || 0)),
      reps: ej.sets.reduce((a, s) => a + (Number(s.reps) || 0), 0),
      series: ej.sets.length,
    };
  };

  const buckets = useMemo(() => {
    const ahora = new Date();
    if (periodo === "anio") {
      const arr = [];
      for (let i = 11; i >= 0; i--) {
        const d = new Date(ahora.getFullYear(), ahora.getMonth() - i, 1);
        const y = d.getFullYear();
        const m = d.getMonth();
        const dim = new Date(y, m + 1, 0).getDate();
        const dias = [];
        for (let dd = 1; dd <= dim; dd++) dias.push(`${y}-${pad(m + 1)}-${pad(dd)}`);
        arr.push({ label: MESES_G[m], dias });
      }
      return arr;
    }
    const n = periodo === "mes" ? 30 : 7;
    const arr = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(ahora);
      d.setDate(d.getDate() - i);
      arr.push({ label: periodo === "semana" ? DIAS_G[d.getDay()] : String(d.getDate()), dias: [dayKey(d)] });
    }
    return arr;
  }, [periodo]);

  const { points, sesiones } = useMemo(() => {
    let ses = 0;
    const pts = [];
    buckets.forEach((b) => {
      let vKg = 0;
      let vReps = 0;
      let vSeries = 0;
      let tiene = false;
      b.dias.forEach((k) => {
        const d = datosDia(k);
        if (!d) return;
        tiene = true;
        ses += 1;
        vKg = Math.max(vKg, d.maxKg);
        vReps += d.reps;
        vSeries += d.series;
      });
      if (!tiene) return;
      const value = metrica === "kg" ? vKg : metrica === "reps" ? vReps : vSeries;
      if (value > 0) pts.push({ label: b.label, value });
    });
    return { points: pts, sesiones: ses };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buckets, entrenos, elegido, metrica]);

  const sesionesKg = useMemo(() => {
    const out = [];
    Object.keys(entrenos || {})
      .sort()
      .forEach((k) => {
        const d = datosDia(k);
        if (d && d.maxKg > 0) out.push(d.maxKg);
      });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entrenos, elegido]);
  const record = sesionesKg.length ? Math.max(...sesionesKg) : 0;
  const delta = sesionesKg.length >= 2 ? sesionesKg[sesionesKg.length - 1] - sesionesKg[sesionesKg.length - 2] : null;

  const grande = !points.length ? 0 : metrica === "kg" ? Math.max(...points.map((p) => p.value)) : points.reduce((a, p) => a + p.value, 0);
  const INFO = {
    kg: { unidad: "kg", texto: `máximo de ${RANGO[periodo]}`, color: colors.greenBright },
    reps: { unidad: "reps", texto: `total de ${RANGO[periodo]}`, color: "#b68b35" },
    series: { unidad: "series", texto: `total de ${RANGO[periodo]}`, color: "#cf522a" },
  };
  const info = INFO[metrica];

  if (!ejercicios.length) return <Text style={styles.muted}>Cuando registres entrenamientos, acá vas a ver tu progreso.</Text>;

  return (
    <>
      {/* Resumen de la semana */}
      <View style={styles.card}>
        <View style={styles.ejHead}>
          <Text style={styles.cardTitle}>Últimos 7 días</Text>
          <Text style={styles.muted}>
            {semana.diasAnt
              ? `los 7 anteriores: ${semana.diasAnt} ${semana.diasAnt === 1 ? "día" : "días"}`
              : ""}
          </Text>
        </View>
        <View style={styles.tira}>
          {semana.tira.map((d) => (
            <View key={d.k} style={styles.tiraCol}>
              <View style={[styles.tiraDia, d.on && styles.tiraDiaOn]}>
                {d.on ? <Ionicons name="checkmark" size={13} color={VERDE_TXT} /> : null}
              </View>
              <Text style={styles.tiraLabel}>{d.label}</Text>
            </View>
          ))}
        </View>
        <View style={styles.tiles}>
          <View style={styles.tile}>
            <Text style={styles.tileNum}>{semana.dias}</Text>
            <Text style={styles.tileLbl}>{semana.dias === 1 ? "día" : "días"}</Text>
          </View>
          <View style={[styles.tile, styles.tileBorde]}>
            <Text style={styles.tileNum}>{semana.series}</Text>
            <Text style={styles.tileLbl}>series</Text>
          </View>
          <View style={[styles.tile, styles.tileBorde]}>
            <Text style={styles.tileNum}>{fmt(semana.volumen)}</Text>
            <Text style={styles.tileLbl}>kg movidos</Text>
          </View>
          <View style={[styles.tile, styles.tileBorde]}>
            <Text style={styles.tileNum}>{semana.records}</Text>
            <Text style={styles.tileLbl}>{semana.records === 1 ? "récord" : "récords"}</Text>
          </View>
        </View>
        {semana.series === 0 ? (
          <Text style={styles.muted}>Tildá las series que hacés en Hoy para que cuenten acá.</Text>
        ) : null}
      </View>

      {/* Detalle por ejercicio */}
      <Text style={styles.seccion}>Por ejercicio</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsScroll}>
        {ejercicios.map((n, i) => (
          <TouchableOpacity key={n} style={[styles.chip, idx === i && styles.chipOn]} onPress={() => setIdx(i)}>
            <Text style={[styles.chipText, idx === i && styles.chipTextOn]}>{n}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={styles.card}>
        <View style={styles.progHead}>
          <View style={styles.rowGapSm}>
            {[
              { k: "kg", label: "Peso" },
              { k: "reps", label: "Reps" },
              { k: "series", label: "Series" },
            ].map((mm) => (
              <TouchableOpacity key={mm.k} style={[styles.chip, metrica === mm.k && styles.chipOn]} onPress={() => setMetrica(mm.k)}>
                <Text style={[styles.chipText, metrica === mm.k && styles.chipTextOn]}>{mm.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.periodoSel}>
            {[
              { k: "semana", label: "Sem" },
              { k: "mes", label: "Mes" },
              { k: "anio", label: "Año" },
            ].map((p) => (
              <TouchableOpacity key={p.k} style={[styles.periodoBtn, periodo === p.k && styles.periodoBtnOn]} onPress={() => setPeriodo(p.k)}>
                <Text style={[styles.periodoText, periodo === p.k && styles.periodoTextOn]}>{p.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.progTop}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.progValor, { color: info.color }]}>
              {grande.toLocaleString("es-AR")} {info.unidad}
              {metrica === "kg" && delta != null && delta !== 0 ? (
                <Text style={{ color: colors.muted, fontSize: 13 }}>
                  {"  "}
                  {delta > 0 ? "▲" : "▼"} {fmt(Math.abs(delta))} kg
                </Text>
              ) : null}
            </Text>
            <Text style={styles.muted}>
              {info.texto}
              {metrica === "kg" && delta != null ? " · vs tu sesión anterior" : ""}
            </Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={styles.muted}>
              {sesiones} {sesiones === 1 ? "sesión" : "sesiones"}
            </Text>
            {record > 0 ? (
              <View style={styles.recordRow}>
                <Ionicons name="trophy-outline" size={14} color={colors.text} />
                <Text style={styles.muted}> récord: {fmt(record)} kg</Text>
              </View>
            ) : null}
          </View>
        </View>

        {points.length >= 1 ? (
          <GymChart points={points} color={info.color} unidad={info.unidad} />
        ) : (
          <Text style={styles.muted}>No entrenaste este ejercicio en {RANGO[periodo]}. Probá con Mes o Año.</Text>
        )}
      </View>
    </>
  );
}

// Gráfico de línea suavizado con toque para ver el valor.
function GymChart({ points, color, unidad }) {
  const [sel, setSel] = useState(null);
  const [ancho, setAncho] = useState(0);
  const W = 320;
  const H = 120;
  const padTop = 16;
  const padBottom = 20;
  const n = points.length;
  const max = Math.max(...points.map((p) => p.value), 1) * 1.15;
  const innerH = H - padTop - padBottom;
  const x = (i) => (n <= 1 ? W / 2 : 8 + (i / (n - 1)) * (W - 16));
  const y = (v) => padTop + innerH - (v / max) * innerH;
  const xy = points.map((p, i) => [x(i), y(p.value)]);
  const linea = smoothPath(xy);
  const selEff = sel != null ? sel : n - 1;

  const tocar = (e) => {
    if (!ancho) return;
    const rel = Math.max(0, Math.min(1, e.nativeEvent.locationX / ancho));
    setSel(n <= 1 ? 0 : Math.round(rel * (n - 1)));
  };

  return (
    <View
      onLayout={(e) => setAncho(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={tocar}
      onResponderMove={tocar}
    >
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
        <Path d={linea} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
        {points[selEff] ? <Circle cx={xy[selEff][0]} cy={xy[selEff][1]} r={4.5} fill={color} /> : null}
      </Svg>
      {points[selEff] ? (
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, alignItems: "center" }}>
          <Text style={{ color, fontWeight: "500", fontSize: 12 }}>
            {points[selEff].value.toLocaleString("es-AR")} {unidad}
            {points[selEff].label ? ` · ${points[selEff].label}` : ""}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    header: { paddingHorizontal: 16, paddingTop: 4 },
    titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    title: { color: colors.text, fontSize: 18, fontWeight: "500" },
    // Pestañas: una sola caja con tres partes, la elegida en verde
    tabs: {
      flexDirection: "row",
      gap: 2,
      marginHorizontal: 16,
      marginVertical: 10,
      padding: 2,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    tab: { flex: 1, paddingVertical: 7, borderRadius: 6, alignItems: "center" },
    tabOn: { backgroundColor: VERDE },
    tabText: { color: colors.muted, fontWeight: "400", fontSize: 13 },
    tabTextOn: { color: VERDE_TXT },
    scroll: { paddingHorizontal: 16, paddingBottom: 120, gap: 10 },
    scrollFill: { flexGrow: 1 },
    muted: { color: colors.muted, fontSize: 12.5, fontWeight: "400" },
    cargando: { paddingHorizontal: 16 },
    seccion: { color: colors.text, fontSize: 14, fontWeight: "500", marginTop: 6 },

    card: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
      padding: 12,
      gap: 8,
    },
    cardTitle: { color: colors.text, fontSize: 15, fontWeight: "500" },

    // Botones
    primaryBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      backgroundColor: VERDE,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 8,
    },
    primaryBtnAncho: { alignSelf: "stretch" },
    primaryBtnOff: { opacity: 0.45 },
    primaryBtnText: { color: VERDE_TXT, fontWeight: "400", fontSize: 14 },
    chicoBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
    },
    chicoBtnText: { color: colors.text, fontSize: 12, fontWeight: "400" },
    addBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingVertical: 11,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    addBtnText: { color: colors.text, fontWeight: "400", fontSize: 13.5 },
    linkRow: { flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 6 },
    linkText: { color: colors.greenBright, fontWeight: "400", fontSize: 13 },

    // Calendario
    calHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    calMes: { color: colors.text, fontSize: 13.5, fontWeight: "500", textTransform: "capitalize" },
    calGrid: { flexDirection: "row", flexWrap: "wrap", marginTop: 4 },
    calCell: { width: `${100 / 7}%`, alignItems: "center", paddingVertical: 2 },
    calDow: { color: colors.muted, fontSize: 11, fontWeight: "400" },
    calDia: { width: 36, height: 36, borderRadius: 8, alignItems: "center", justifyContent: "center" },
    calDiaSel: { backgroundColor: VERDE },
    calDiaHoy: { borderWidth: 1, borderColor: colors.greenBright },
    calDiaText: { color: colors.text, fontSize: 13, fontWeight: "400" },
    calDiaTextSel: { color: VERDE_TXT },
    calDot: { position: "absolute", bottom: 4, width: 4, height: 4, borderRadius: 2, backgroundColor: colors.greenBright },
    calDotSel: { backgroundColor: VERDE_TXT },
    calPie: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: 2,
      paddingTop: 8,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
    },
    calToggle: { flexDirection: "row", alignItems: "center", gap: 5 },
    calToggleText: { color: colors.muted, fontSize: 12, fontWeight: "400" },
    volverHoy: { flexDirection: "row", alignItems: "center", gap: 5 },
    volverHoyText: { color: colors.greenBright, fontSize: 12, fontWeight: "400" },

    // Cabecera del día
    dayBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 2 },
    diaSel: { color: colors.text, fontSize: 15, fontWeight: "500", textTransform: "capitalize" },
    dayBarDer: { flexDirection: "row", alignItems: "center", gap: 10 },
    avanceTrack: { height: 4, borderRadius: 2, backgroundColor: colors.cardBorder, overflow: "hidden" },
    avanceFill: { height: 4, borderRadius: 2, backgroundColor: VERDE },
    completo: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.greenBright,
    },
    completoText: { flex: 1, color: colors.text, fontSize: 13, fontWeight: "400" },
    heroNombre: { color: colors.text, fontSize: 19, fontWeight: "500" },
    otrasTitulo: { marginTop: 6 },

    // Ejercicio
    ejHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    ejHeadLeft: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, flex: 1 },
    ejGrupo: {
      color: colors.muted,
      fontSize: 11,
      fontWeight: "400",
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 6,
      paddingHorizontal: 7,
      paddingVertical: 2,
    },
    previoRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    previoText: { flex: 1, color: colors.muted, fontSize: 12, fontWeight: "400", lineHeight: 17 },
    setsHeadRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 2 },
    setsHeadTxt: { color: colors.muted, fontSize: 11, fontWeight: "400", textAlign: "center" },
    setRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    setNum: { width: 26, textAlign: "center", color: colors.muted, fontSize: 13, fontWeight: "400" },
    setInput: {
      flex: 1,
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 8,
      paddingVertical: 8,
      color: colors.text,
      fontSize: 15,
      fontWeight: "400",
      textAlign: "center",
    },
    setInputOn: { borderColor: colors.greenBright },
    setActions: { width: 68, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 8 },
    check: {
      width: 34,
      height: 34,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    checkOn: { backgroundColor: VERDE, borderColor: VERDE },
    addSet: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", paddingVertical: 4 },

    // Buscador de ejercicios
    input: {
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      color: colors.text,
      fontSize: 14.5,
    },
    sugRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 6,
      paddingVertical: 10,
      paddingHorizontal: 4,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
    },
    sugNombre: { color: colors.text, fontSize: 13.5, fontWeight: "400", flex: 1 },
    sugGrupo: { color: colors.muted, fontSize: 12, fontWeight: "400" },

    // Rutinas
    rutinaMenuItem: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      paddingVertical: 10,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
    },
    rutinaMenuNombre: { color: colors.text, fontSize: 14, fontWeight: "500" },
    rutinaEjLi: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      paddingVertical: 7,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
    },
    rutinaEjNombre: { color: colors.text, fontSize: 13, fontWeight: "400", flex: 1 },
    entrenarHoy: { alignSelf: "flex-start", marginTop: 2 },
    rutinaEjEdit: {
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 8,
      padding: 10,
      gap: 8,
    },
    rutinaEjTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    rutinaEjNombreBig: { color: colors.text, fontSize: 14, fontWeight: "500", flex: 1 },
    campoTitulo: { color: colors.muted, fontSize: 12, fontWeight: "400", marginTop: 2 },
    campoRow: { flexDirection: "row", gap: 8 },
    campo: { flex: 1, gap: 4 },
    campoLabel: { color: colors.muted, fontSize: 11, fontWeight: "400", textAlign: "center" },
    campoInput: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 8,
      paddingVertical: 10,
      color: colors.text,
      fontWeight: "400",
      textAlign: "center",
      fontSize: 16,
    },
    editorFill: { flex: 1 },
    editorSpacer: { flexGrow: 1, minHeight: 8 },
    editorActions: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 12, marginTop: 4 },
    editorAyuda: { textAlign: "right" },
    diaChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    rowGap: { flexDirection: "row", gap: 14 },
    rowGapSm: { flexDirection: "row", gap: 6, flexWrap: "wrap" },

    // Selectores
    chipsScroll: { gap: 6, paddingRight: 8 },
    chip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: colors.cardBorder },
    chipOn: { borderColor: colors.greenBright, backgroundColor: "rgba(117,249,76,0.14)" },
    chipText: { color: colors.muted, fontSize: 12, fontWeight: "400" },
    chipTextOn: { color: colors.greenBright },
    periodoSel: { flexDirection: "row", gap: 2, borderWidth: 1, borderColor: colors.cardBorder, borderRadius: 8, padding: 2 },
    periodoBtn: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6, alignItems: "center", justifyContent: "center" },
    periodoBtnOn: { backgroundColor: VERDE },
    periodoText: { color: colors.muted, fontSize: 12, fontWeight: "400" },
    periodoTextOn: { color: VERDE_TXT },

    // Progreso
    tira: { flexDirection: "row", justifyContent: "space-between" },
    tiraCol: { alignItems: "center", gap: 4, flex: 1 },
    tiraDia: {
      width: 26,
      height: 26,
      borderRadius: 7,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    tiraDiaOn: { backgroundColor: VERDE, borderColor: VERDE },
    tiraLabel: { color: colors.muted, fontSize: 11, fontWeight: "400" },
    tiles: { flexDirection: "row", borderTopWidth: 1, borderTopColor: colors.cardBorder, paddingTop: 10 },
    tile: { flex: 1, alignItems: "center", gap: 2 },
    tileBorde: { borderLeftWidth: 1, borderLeftColor: colors.cardBorder },
    tileNum: { color: colors.text, fontSize: 19, fontWeight: "500" },
    tileLbl: { color: colors.muted, fontSize: 11, fontWeight: "400" },
    progHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
    progTop: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 10, marginTop: 4 },
    progValor: { fontSize: 24, fontWeight: "500" },
    recordRow: { flexDirection: "row", alignItems: "center", marginTop: 2 },
  });
