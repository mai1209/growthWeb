import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Alert,
  RefreshControl,
  Keyboard,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Rect, Line, G, Circle, Text as SvgText } from "react-native-svg";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useFocusEffect } from "@react-navigation/native";
import { metaService } from "../api";
import TaskFormModal from "../components/TaskFormModal";
import { useTheme } from "../theme";

const HORIZONTES = [
  { value: "corto", label: "Corto plazo" },
  { value: "mediano", label: "Mediano plazo" },
  { value: "largo", label: "Largo plazo" },
];

const MEDICIONES = [
  { value: "hitos", label: "Por hitos" },
  { value: "numero", label: "Por número" },
  { value: "manual", label: "Manual" },
];

const AREAS_EJEMPLO = ["Finanzas", "Salud", "Carrera", "Personal", "Aprendizaje"];

// Chips de área = ejemplos + las áreas que ya usaste en tus metas, sin repetir
// (comparando sin distinguir mayúsculas). Las usadas van primero.
const areasSugeridas = (metas) => {
  const usadas = [];
  const vistas = new Set();
  metas.forEach((m) => {
    const a = String(m.area || "").trim();
    const k = a.toLowerCase();
    if (a && !vistas.has(k)) {
      vistas.add(k);
      usadas.push(a);
    }
  });
  const extra = AREAS_EJEMPLO.filter((a) => !vistas.has(a.toLowerCase()));
  return [...usadas, ...extra];
};

// Colores por plazo (los mismos que la web).
const PLAZO_COLORS = { corto: "#5b8ad6", mediano: "#c9a23a", largo: "#b06ad6" };
const VERDE = "#75f94c";
const VERDE_TXT = "#06210a";
const ROJO = "#E03625";

// Primera letra en mayúscula (los títulos se muestran así en la web).
const capitalizar = (t) => {
  const s = String(t || "");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

const FORM_VACIO = {
  id: null,
  titulo: "",
  descripcion: "",
  horizonte: "corto",
  area: "",
  fechaObjetivo: "",
  medicion: "hitos",
  hitos: [],
  objetivoNumero: "",
  actualNumero: "",
  unidad: "",
  progresoManual: 0,
};

const hoyLocal = () => {
  const d = new Date();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

const progressOf = (m) => {
  if (m.estado === "completada") return 100;
  if (m.medicion === "hitos") {
    const total = m.hitos?.length || 0;
    if (!total) return 0;
    return Math.round((100 * m.hitos.filter((h) => h.hecho).length) / total);
  }
  if (m.medicion === "numero") {
    const objetivo = Number(m.objetivoNumero) || 0;
    if (objetivo <= 0) return 0;
    return Math.min(100, Math.round((100 * (Number(m.actualNumero) || 0)) / objetivo));
  }
  return Math.min(100, Math.max(0, Math.round(Number(m.progresoManual) || 0)));
};

const daysUntil = (fecha) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || "")) return null;
  const [y, m, d] = fecha.split("-").map(Number);
  const [hy, hm, hd] = hoyLocal().split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(hy, hm - 1, hd)) / 86400000);
};

const dueLabel = (m) => {
  if (m.estado === "completada") {
    return m.completadaEn
      ? `Completada el ${m.completadaEn.split("-").reverse().join("/")}`
      : "Completada";
  }
  const dias = daysUntil(m.fechaObjetivo);
  if (dias === null) return "Sin fecha límite";
  if (dias === 0) return "Vence hoy";
  if (dias > 0) return dias === 1 ? "Falta 1 día" : `Faltan ${dias} días`;
  return `Venció hace ${Math.abs(dias)} ${Math.abs(dias) === 1 ? "día" : "días"}`;
};

const fmtNum = (n) => Number(n || 0).toLocaleString("es-AR");

// Un símbolo ($, €, %) va pegado adelante; una palabra (km, libros) va atrás.
const esSimbolo = (u) => /^[^\p{L}\p{N}]{1,3}$/u.test(String(u || "").trim());
const conUnidad = (n, unidad) => {
  const u = String(unidad || "").trim();
  if (!u) return fmtNum(n);
  return esSimbolo(u) ? `${u}${fmtNum(n)}` : `${fmtNum(n)} ${u}`;
};

const horizonteLabel = (value) => HORIZONTES.find((h) => h.value === value)?.label || value;

export default function MetasScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = makeStyles(colors);

  const [metas, setMetas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [horizonteFiltro, setHorizonteFiltro] = useState("todas");
  const [estadoFiltro, setEstadoFiltro] = useState("activa");
  const [detalle, setDetalle] = useState(null);
  const [form, setForm] = useState(null);
  const [hitoNuevo, setHitoNuevo] = useState("");
  const [numeroNuevo, setNumeroNuevo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  // Hito que se está mandando a Tareas: { meta, indice, texto }
  const [taskLink, setTaskLink] = useState(null);
  const [tecladoAbierto, setTecladoAbierto] = useState(false);

  useEffect(() => {
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const s1 = Keyboard.addListener(showEvt, () => setTecladoAbierto(true));
    const s2 = Keyboard.addListener(hideEvt, () => setTecladoAbierto(false));
    return () => {
      s1.remove();
      s2.remove();
    };
  }, []);
  const [chartsOpen, setChartsOpen] = useState(false);
  // Desplegable de "Área" del formulario (como el de la web)
  const [areaOpen, setAreaOpen] = useState(false);
  const [areaNueva, setAreaNueva] = useState(null); // texto de "+ Agregar nueva" (null = cerrado)
  const hayForm = Boolean(form);
  useEffect(() => {
    setAreaOpen(false);
    setAreaNueva(null);
  }, [hayForm]);

  const elegirArea = (area) => {
    setForm((prev) => ({ ...prev, area }));
    setAreaOpen(false);
  };
  const confirmarAreaNueva = () => {
    const texto = String(areaNueva || "").trim().slice(0, 60);
    if (texto) setForm((prev) => ({ ...prev, area: texto }));
    setAreaNueva(null);
  };

  const cargar = useCallback(async () => {
    try {
      const { data } = await metaService.getAll();
      setMetas(Array.isArray(data) ? data : []);
    } catch {
      /* dejamos lo que haya */
    } finally {
      setCargando(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      cargar();
    }, [cargar])
  );

  const reemplazar = (metaActualizada) => {
    setMetas((prev) => prev.map((m) => (m._id === metaActualizada._id ? metaActualizada : m)));
    setDetalle((prev) => (prev && prev._id === metaActualizada._id ? metaActualizada : prev));
  };

  const actualizar = async (meta, cambios) => {
    try {
      const { data } = await metaService.update(meta._id, cambios);
      reemplazar(data);
    } catch {
      /* optimista: queda lo local */
    }
  };

  const toggleHito = (meta, indice) => {
    const hitos = meta.hitos.map((h, i) => (i === indice ? { ...h, hecho: !h.hecho } : h));
    reemplazar({ ...meta, hitos });
    actualizar(meta, { hitos });
  };

  const agregarHito = (meta) => {
    const texto = hitoNuevo.trim();
    if (!texto) return;
    const hitos = [...(meta.hitos || []), { texto, hecho: false }];
    setHitoNuevo("");
    reemplazar({ ...meta, hitos });
    actualizar(meta, { hitos });
  };

  const borrarHito = (meta, indice) => {
    const hito = meta.hitos[indice];
    if (!hito) return;
    Alert.alert("Borrar hito", `¿Borrar "${hito.texto}"?`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Borrar",
        style: "destructive",
        onPress: () => {
          const hitos = meta.hitos.filter((_, i) => i !== indice);
          reemplazar({ ...meta, hitos });
          actualizar(meta, { hitos });
        },
      },
    ]);
  };

  const registrarAvance = (meta) => {
    const texto = String(numeroNuevo).trim().replace(",", ".");
    if (!texto) return; // vacío no es cero: no pisa el avance
    const valor = Number(texto);
    if (!Number.isFinite(valor)) return;
    setNumeroNuevo("");
    reemplazar({ ...meta, actualNumero: valor });
    actualizar(meta, { actualNumero: valor });
  };

  const ajustarManual = (meta, delta) => {
    const valor = Math.min(100, Math.max(0, (Number(meta.progresoManual) || 0) + delta));
    reemplazar({ ...meta, progresoManual: valor });
    actualizar(meta, { progresoManual: valor });
  };

  const cambiarEstado = (meta, estado) => {
    reemplazar({ ...meta, estado, completadaEn: estado === "completada" ? hoyLocal() : "" });
    actualizar(meta, { estado, fechaLocal: hoyLocal() });
  };

  const eliminar = (meta) => {
    Alert.alert("Eliminar meta", `¿Borrar "${meta.titulo}"?`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Eliminar",
        style: "destructive",
        onPress: async () => {
          try {
            await metaService.delete(meta._id);
            setMetas((prev) => prev.filter((m) => m._id !== meta._id));
            setDetalle(null);
          } catch {
            /* nada */
          }
        },
      },
    ]);
  };

  const abrirCrear = () => setForm({ ...FORM_VACIO });

  const abrirEditar = (meta) => {
    // Cerramos el detalle para que el form de edición quede visible (antes
    // quedaba detrás del detalle y sólo aparecía al volver atrás).
    setDetalle(null);
    setForm({
      id: meta._id,
      titulo: meta.titulo || "",
      descripcion: meta.descripcion || "",
      horizonte: meta.horizonte || "corto",
      area: meta.area || "",
      fechaObjetivo: meta.fechaObjetivo || "",
      medicion: meta.medicion || "hitos",
      hitos: (meta.hitos || []).map((h) => ({ ...h })),
      objetivoNumero: String(meta.objetivoNumero || ""),
      actualNumero: String(meta.actualNumero || ""),
      unidad: meta.unidad || "",
      progresoManual: meta.progresoManual || 0,
    });
  };

  const guardarForm = async () => {
    if (!form.titulo.trim() || guardando) return;
    setGuardando(true);
    const payload = {
      titulo: form.titulo,
      descripcion: form.descripcion,
      horizonte: form.horizonte,
      area: form.area,
      fechaObjetivo: form.fechaObjetivo,
      medicion: form.medicion,
      hitos: form.hitos,
      objetivoNumero: Number(form.objetivoNumero) || 0,
      actualNumero: Number(form.actualNumero) || 0,
      unidad: form.unidad,
      progresoManual: Number(form.progresoManual) || 0,
    };
    try {
      if (form.id) {
        const { data } = await metaService.update(form.id, payload);
        reemplazar(data);
      } else {
        const { data } = await metaService.create(payload);
        setMetas((prev) => [data, ...prev]);
      }
      setForm(null);
    } catch {
      /* reintenta guardando de nuevo */
    } finally {
      setGuardando(false);
    }
  };

  const visibles = useMemo(
    () =>
      metas.filter((m) => {
        if (horizonteFiltro !== "todas" && m.horizonte !== horizonteFiltro) return false;
        if (estadoFiltro !== "todas" && m.estado !== estadoFiltro) return false;
        return true;
      }),
    [metas, horizonteFiltro, estadoFiltro]
  );

  const stats = useMemo(() => {
    const activas = metas.filter((m) => m.estado === "activa");
    const completadas = metas.filter((m) => m.estado === "completada");
    const promedio = activas.length
      ? Math.round(activas.reduce((acc, m) => acc + progressOf(m), 0) / activas.length)
      : 0;
    return { activas: activas.length, completadas: completadas.length, promedio };
  }, [metas]);

  // Distribución por plazo (sin las completadas) para la barra apilada.
  const plazoItems = useMemo(() => {
    const items = HORIZONTES.map((h) => ({
      ...h,
      color: PLAZO_COLORS[h.value],
      value: metas.filter((m) => m.horizonte === h.value && m.estado !== "completada").length,
    }));
    const total = items.reduce((a, i) => a + i.value, 0);
    return { items, total };
  }, [metas]);

  const barrasAvance = useMemo(
    () =>
      metas
        .filter((m) => m.estado === "activa")
        .map((m) => ({ id: m._id, titulo: m.titulo, progreso: progressOf(m), horizonte: m.horizonte }))
        .sort((a, b) => b.progreso - a.progreso)
        .slice(0, 5),
    [metas]
  );

  const medidaLabel = (m) => {
    if (m.medicion === "hitos") {
      const hechos = (m.hitos || []).filter((h) => h.hecho).length;
      return `${hechos} de ${(m.hitos || []).length} hitos`;
    }
    if (m.medicion === "numero") {
      return esSimbolo(m.unidad)
        ? `${conUnidad(m.actualNumero, m.unidad)} de ${conUnidad(m.objetivoNumero, m.unidad)}`
        : `${fmtNum(m.actualNumero)} de ${conUnidad(m.objetivoNumero, m.unidad)}`;
    }
    return "Avance manual";
  };

  /* ===== Render ===== */

  const renderProgress = (progreso) => (
    <View style={styles.progressRow}>
      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            { width: `${progreso}%` },
            progreso >= 100 && { backgroundColor: colors.segActive },
          ]}
        />
      </View>
      <Text style={styles.progressPct}>{progreso}%</Text>
    </View>
  );

  const renderCard = (meta) => {
    const progreso = progressOf(meta);
    const dias = daysUntil(meta.fechaObjetivo);
    const vencida = meta.estado === "activa" && dias !== null && dias < 0;

    return (
      <TouchableOpacity
        key={meta._id}
        style={[
          styles.card,
          // Borde del color del plazo, como en la web
          { borderColor: `${PLAZO_COLORS[meta.horizonte] || "#5dc72d"}8c` },
          meta.estado === "completada" && styles.cardCompletada,
          meta.estado === "pausada" && { opacity: 0.6 },
        ]}
        onPress={() => setDetalle(meta)}
        activeOpacity={0.85}
      >
        <View style={styles.cardTop}>
          <View style={styles.pill}>
            <Text style={[styles.pillText, { color: PLAZO_COLORS[meta.horizonte] }]}>
              {horizonteLabel(meta.horizonte)}
            </Text>
          </View>
          {meta.area ? (
            <View style={styles.pillArea}>
              <Text style={styles.pillAreaText}>{meta.area}</Text>
            </View>
          ) : null}
          {meta.estado === "no_cumplida" ? (
            <View style={styles.pillArea}>
              <Text style={styles.pillAreaText}>No cumplida</Text>
            </View>
          ) : null}
          {meta.estado === "pausada" ? (
            <View style={styles.pillArea}>
              <Text style={styles.pillAreaText}>En pausa</Text>
            </View>
          ) : null}
        </View>

        <Text style={styles.cardTitulo}>{capitalizar(meta.titulo)}</Text>
        {meta.descripcion ? (
          <Text style={styles.cardDesc} numberOfLines={2}>
            {meta.descripcion}
          </Text>
        ) : null}

        {renderProgress(progreso)}

        <View style={styles.cardFoot}>
          <Text style={styles.medida}>{medidaLabel(meta)}</Text>
          <Text style={[styles.due, vencida && { color: colors.red }]}>{dueLabel(meta)}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  const chipRow = (opciones, valor, onChange) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
      {opciones.map((o) => {
        const activo = valor === o.value;
        return (
          <TouchableOpacity
            key={o.value}
            style={[styles.chip, activo && styles.chipActivo]}
            onPress={() => onChange(o.value)}
          >
            <Text style={[styles.chipText, activo && styles.chipTextActivo]}>{o.label}</Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );

  /* ===== Detalle ===== */
  const renderDetalle = () => {
    const meta = detalle;
    const progreso = progressOf(meta);
    const hitos = meta.hitos || [];
    const hechos = hitos.filter((h) => h.hecho).length;
    const todosHechos = meta.medicion === "hitos" && hitos.length > 0 && hechos === hitos.length;
    const dias = daysUntil(meta.fechaObjetivo);
    const vencida = meta.estado === "activa" && dias !== null && dias < 0;
    const manual = Number(meta.progresoManual) || 0;

    return (
      <Modal visible animationType="slide" onRequestClose={() => setDetalle(null)}>
        <View style={[styles.modalSafe, { paddingTop: insets.top }]}>
          <View style={styles.modalHead}>
            <TouchableOpacity
              onPress={() => setDetalle(null)}
              style={styles.headBtn}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Volver"
            >
              <Ionicons name="chevron-back" size={18} color={colors.text} />
            </TouchableOpacity>
            <Text style={styles.modalTitulo} numberOfLines={1}>
              Meta
            </Text>
            <TouchableOpacity
              style={styles.headBtn}
              onPress={() => abrirEditar(meta)}
              accessibilityRole="button"
              accessibilityLabel="Editar meta"
            >
              <Ionicons name="pencil-outline" size={16} color={colors.text} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.headBtn}
              onPress={() => eliminar(meta)}
              accessibilityRole="button"
              accessibilityLabel="Eliminar meta"
            >
              <Ionicons name="trash-outline" size={16} color={ROJO} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={[styles.modalScroll, { paddingBottom: insets.bottom + 28 }]}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
          >
            <View style={styles.cardTop}>
              <View style={styles.pill}>
                <Text style={[styles.pillText, { color: PLAZO_COLORS[meta.horizonte] }]}>
                  {horizonteLabel(meta.horizonte)}
                </Text>
              </View>
              {meta.area ? (
                <View style={styles.pillArea}>
                  <Text style={styles.pillAreaText}>{meta.area}</Text>
                </View>
              ) : null}
              {meta.estado === "pausada" || meta.estado === "no_cumplida" ? (
                <View style={styles.pillArea}>
                  <Text style={styles.pillAreaText}>
                    {meta.estado === "pausada" ? "En pausa" : "No cumplida"}
                  </Text>
                </View>
              ) : null}
            </View>

            <Text style={styles.detalleTitulo}>{capitalizar(meta.titulo)}</Text>
            {meta.descripcion ? <Text style={styles.detalleDesc}>{meta.descripcion}</Text> : null}

            <View style={styles.detalleAvance}>
              {renderProgress(progreso)}
              <Text style={[styles.due, vencida && { color: ROJO }]}>{dueLabel(meta)}</Text>
            </View>

            {meta.medicion === "hitos" ? (
              <View style={styles.box}>
                <View style={styles.boxHead}>
                  <Text style={styles.boxLabel}>Hitos</Text>
                  {hitos.length ? (
                    <Text style={styles.boxLabel}>
                      {hechos} de {hitos.length}
                    </Text>
                  ) : null}
                </View>
                {hitos.length === 0 ? (
                  <Text style={styles.boxVacio}>
                    Sumá pasos chicos: hacen que la meta grande se sienta alcanzable.
                  </Text>
                ) : (
                  hitos.map((hito, indice) => (
                    <View key={indice} style={[styles.hitoRow, indice === 0 && styles.hitoRowPrimero]}>
                      <View style={styles.hitoItem}>
                        <TouchableOpacity
                          style={[styles.hitoCheck, hito.hecho && styles.hitoCheckOn]}
                          onPress={() => toggleHito(meta, indice)}
                          hitSlop={8}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked: !!hito.hecho }}
                          accessibilityLabel={hito.texto}
                        >
                          {hito.hecho ? <Ionicons name="checkmark" size={13} color={VERDE_TXT} /> : null}
                        </TouchableOpacity>
                        <Text style={[styles.hitoTexto, hito.hecho && styles.hitoHecho]}>
                          {hito.texto}
                        </Text>
                        <TouchableOpacity
                          onPress={() => borrarHito(meta, indice)}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={`Borrar hito ${hito.texto}`}
                        >
                          <Ionicons name="trash-outline" size={15} color={colors.muted} />
                        </TouchableOpacity>
                      </View>
                      {hito.taskId ? (
                        <View style={styles.hitoEnTareas}>
                          <Ionicons name="checkbox-outline" size={12} color={colors.green} />
                          <Text style={styles.hitoEnTareasText}>En tareas</Text>
                        </View>
                      ) : (
                        <TouchableOpacity
                          style={styles.hitoAddTarea}
                          onPress={() => setTaskLink({ meta, indice, texto: hito.texto })}
                          accessibilityRole="button"
                        >
                          <Ionicons name="add" size={13} color={colors.green} />
                          <Text style={styles.hitoAddTareaText}>Agregar a tarea</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  ))
                )}
                <View style={styles.addRow}>
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    value={hitoNuevo}
                    onChangeText={setHitoNuevo}
                    placeholder="Nuevo hito…"
                    placeholderTextColor={colors.muted}
                    returnKeyType="done"
                    onSubmitEditing={() => agregarHito(meta)}
                  />
                  <TouchableOpacity
                    style={[styles.btnChico, !hitoNuevo.trim() && { opacity: 0.5 }]}
                    onPress={() => agregarHito(meta)}
                    disabled={!hitoNuevo.trim()}
                    accessibilityRole="button"
                  >
                    <Ionicons name="add" size={15} color={colors.text} />
                    <Text style={styles.btnChicoText}>Agregar</Text>
                  </TouchableOpacity>
                </View>
                {todosHechos && meta.estado === "activa" ? (
                  <Text style={styles.festejo}>Todos los hitos cumplidos. Ya podés marcarla como completada.</Text>
                ) : null}
              </View>
            ) : null}

            {meta.medicion === "numero" ? (
              <View style={styles.box}>
                <Text style={styles.boxLabel}>Avance</Text>
                <Text style={styles.numeroActual}>
                  {esSimbolo(meta.unidad) ? conUnidad(meta.actualNumero, meta.unidad) : fmtNum(meta.actualNumero)}{" "}
                  <Text style={styles.numeroObjetivo}>de {conUnidad(meta.objetivoNumero, meta.unidad)}</Text>
                </Text>
                <View style={styles.addRow}>
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    value={numeroNuevo}
                    onChangeText={setNumeroNuevo}
                    keyboardType="numeric"
                    placeholder="Nuevo total acumulado"
                    placeholderTextColor={colors.muted}
                    returnKeyType="done"
                    onSubmitEditing={() => registrarAvance(meta)}
                  />
                  <TouchableOpacity
                    style={[styles.btnChico, !numeroNuevo.trim() && { opacity: 0.5 }]}
                    onPress={() => registrarAvance(meta)}
                    disabled={!numeroNuevo.trim()}
                    accessibilityRole="button"
                  >
                    <Ionicons name="checkmark" size={15} color={colors.text} />
                    <Text style={styles.btnChicoText}>Guardar</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {meta.medicion === "manual" ? (
              <View style={styles.box}>
                <Text style={styles.boxLabel}>Avance manual</Text>
                <View style={styles.manualRow}>
                  <TouchableOpacity
                    style={[styles.manualBtn, manual <= 0 && { opacity: 0.4 }]}
                    onPress={() => ajustarManual(meta, -5)}
                    disabled={manual <= 0}
                    accessibilityRole="button"
                    accessibilityLabel="Bajar 5%"
                  >
                    <Ionicons name="remove" size={17} color={colors.text} />
                  </TouchableOpacity>
                  <Text style={styles.manualValor}>{manual}%</Text>
                  <TouchableOpacity
                    style={[styles.manualBtn, manual >= 100 && { opacity: 0.4 }]}
                    onPress={() => ajustarManual(meta, 5)}
                    disabled={manual >= 100}
                    accessibilityRole="button"
                    accessibilityLabel="Subir 5%"
                  >
                    <Ionicons name="add" size={17} color={colors.text} />
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            <View style={styles.accionesRow}>
              {meta.estado === "activa" ? (
                <>
                  <TouchableOpacity
                    style={styles.btnCompletar}
                    onPress={() => cambiarEstado(meta, "completada")}
                    accessibilityRole="button"
                  >
                    <Ionicons name="checkmark-circle-outline" size={17} color={VERDE_TXT} />
                    <Text style={styles.btnCompletarText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>
                      Marcar completada
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.btnSecundario}
                    onPress={() => cambiarEstado(meta, "pausada")}
                    accessibilityRole="button"
                  >
                    <Ionicons name="pause" size={15} color={colors.text} />
                    <Text style={styles.btnSecundarioText}>Pausar</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <TouchableOpacity
                  style={styles.btnCompletar}
                  onPress={() => cambiarEstado(meta, "activa")}
                  accessibilityRole="button"
                >
                  <Ionicons name="play" size={15} color={VERDE_TXT} />
                  <Text style={styles.btnCompletarText}>
                    {meta.estado === "completada" ? "Reabrir meta" : "Reactivar"}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </ScrollView>
        </View>
      </Modal>
    );
  };

  /* ===== Formulario ===== */
  const renderForm = () => (
    <Modal visible animationType="slide" onRequestClose={() => setForm(null)}>
      <View style={[styles.modalSafe, { paddingTop: insets.top }]}>
        <View style={styles.modalHead}>
          <TouchableOpacity
            onPress={() => setForm(null)}
            style={styles.headBtn}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <Ionicons name="chevron-back" size={18} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.modalTitulo} numberOfLines={1}>
            {form.id ? "Editar meta" : "Nueva meta"}
          </Text>
        </View>

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          keyboardVerticalOffset={0}
        >
          <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
            <Text style={styles.campoLabel}>¿Qué querés lograr?</Text>
            <TextInput
              style={styles.input}
              value={form.titulo}
              onChangeText={(v) => setForm({ ...form, titulo: v })}
              placeholder="Ej: Ahorrar para el viaje"
              placeholderTextColor={colors.muted}
            />

            <Text style={styles.campoLabel}>Detalle (opcional)</Text>
            <TextInput
              style={[styles.input, styles.inputMultiline]}
              value={form.descripcion}
              onChangeText={(v) => setForm({ ...form, descripcion: v })}
              placeholder="Por qué importa, cómo lo vas a encarar…"
              placeholderTextColor={colors.muted}
              multiline
            />

            <Text style={styles.campoLabel}>Plazo</Text>
            <View style={styles.chipsWrap}>
              {HORIZONTES.map((h) => {
                const activo = form.horizonte === h.value;
                return (
                  <TouchableOpacity
                    key={h.value}
                    style={[styles.chip, activo && styles.chipActivo]}
                    onPress={() => setForm({ ...form, horizonte: h.value })}
                  >
                    <Text style={[styles.chipText, activo && styles.chipTextActivo]}>{h.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.campoLabel}>Área</Text>
            {areaNueva === null ? (
              <>
                <TouchableOpacity
                  style={[styles.input, styles.selectBtn]}
                  onPress={() => {
                    Keyboard.dismiss();
                    setAreaOpen((v) => !v);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Elegir área"
                  accessibilityState={{ expanded: areaOpen }}
                >
                  <Text style={form.area ? styles.dateText : styles.datePlaceholder}>
                    {form.area || "Sin área"}
                  </Text>
                  <Ionicons name={areaOpen ? "chevron-up" : "chevron-down"} size={16} color={colors.muted} />
                </TouchableOpacity>
                {areaOpen ? (
                  <View style={styles.selectLista}>
                    {(() => {
                      const sugeridas = areasSugeridas(metas);
                      const actual = String(form.area || "").trim();
                      const falta =
                        actual && !sugeridas.some((a) => a.toLowerCase() === actual.toLowerCase());
                      return ["", ...(falta ? [actual] : []), ...sugeridas];
                    })().map((a) => {
                      const activo = String(form.area || "").trim().toLowerCase() === a.toLowerCase();
                      return (
                        <TouchableOpacity
                          key={a || "sin-area"}
                          style={styles.selectItem}
                          onPress={() => elegirArea(a)}
                          accessibilityState={{ selected: activo }}
                        >
                          <Text style={[styles.selectItemText, activo && styles.selectItemActivo]}>
                            {a || "Sin área"}
                          </Text>
                          {activo ? <Ionicons name="checkmark" size={16} color={colors.green} /> : null}
                        </TouchableOpacity>
                      );
                    })}
                    <TouchableOpacity
                      style={styles.selectItem}
                      onPress={() => {
                        setAreaOpen(false);
                        setAreaNueva("");
                      }}
                    >
                      <Text style={[styles.selectItemText, styles.selectItemActivo]}>+ Agregar nueva…</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </>
            ) : (
              <>
                <TextInput
                  style={styles.input}
                  value={areaNueva}
                  onChangeText={setAreaNueva}
                  placeholder="Nombre del área (ej: Estudio)"
                  placeholderTextColor={colors.muted}
                  maxLength={60}
                  autoFocus
                  returnKeyType="done"
                  onSubmitEditing={confirmarAreaNueva}
                />
                <View style={styles.addRow}>
                  <TouchableOpacity style={styles.btnChico} onPress={confirmarAreaNueva}>
                    <Ionicons name="checkmark" size={15} color={colors.text} />
                    <Text style={styles.btnChicoText}>Agregar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setAreaNueva(null)} hitSlop={8}>
                    <Text style={styles.btnChicoText}>Cancelar</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            <Text style={styles.campoLabel}>Fecha objetivo (opcional)</Text>
            <View style={styles.addRow}>
              <TouchableOpacity style={[styles.input, styles.dateBtn]} onPress={() => setShowDatePicker(true)}>
                <Ionicons name="calendar-outline" size={16} color={colors.muted} />
                <Text style={form.fechaObjetivo ? styles.dateText : styles.datePlaceholder}>
                  {form.fechaObjetivo
                    ? form.fechaObjetivo.split("-").reverse().join("/")
                    : "Elegir fecha"}
                </Text>
              </TouchableOpacity>
              {form.fechaObjetivo ? (
                <TouchableOpacity
                  style={styles.btnChico}
                  onPress={() => setForm({ ...form, fechaObjetivo: "" })}
                >
                  <Ionicons name="close" size={15} color={colors.text} />
                  <Text style={styles.btnChicoText}>Quitar</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            {showDatePicker ? (
              <View style={Platform.OS === "ios" ? styles.datePickerBox : null}>
                <DateTimePicker
                  value={
                    form.fechaObjetivo
                      ? new Date(`${form.fechaObjetivo}T12:00:00`)
                      : new Date()
                  }
                  mode="date"
                  display={Platform.OS === "ios" ? "spinner" : "default"}
                  onChange={(event, selected) => {
                    // Android se cierra solo; en iOS queda abierta hasta el Listo.
                    if (Platform.OS !== "ios") setShowDatePicker(false);
                    if (selected) {
                      const local = new Date(
                        selected.getTime() - selected.getTimezoneOffset() * 60000
                      );
                      setForm((prev) => ({ ...prev, fechaObjetivo: local.toISOString().slice(0, 10) }));
                    }
                  }}
                />
                {Platform.OS === "ios" ? (
                  <TouchableOpacity
                    style={styles.dateListoBtn}
                    onPress={() => setShowDatePicker(false)}
                  >
                    <Ionicons name="checkmark" size={15} color={VERDE_TXT} />
                    <Text style={styles.dateListoText}>Listo</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}

            <Text style={styles.campoLabel}>¿Cómo medís el avance?</Text>
            <View style={styles.chipsWrap}>
              {MEDICIONES.map((m) => {
                const activo = form.medicion === m.value;
                return (
                  <TouchableOpacity
                    key={m.value}
                    style={[styles.chip, activo && styles.chipActivo]}
                    onPress={() => setForm({ ...form, medicion: m.value })}
                  >
                    <Text style={[styles.chipText, activo && styles.chipTextActivo]}>{m.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {form.medicion === "numero" ? (
              <View style={styles.numRow}>
                <View style={styles.numCampo}>
                  <Text style={styles.campoLabel}>Objetivo</Text>
                  <TextInput
                    style={styles.input}
                    value={String(form.objetivoNumero)}
                    onChangeText={(v) => setForm({ ...form, objetivoNumero: v })}
                    keyboardType="numeric"
                    placeholder="500000"
                    placeholderTextColor={colors.muted}
                  />
                </View>
                <View style={styles.numCampo}>
                  <Text style={styles.campoLabel}>Llevás</Text>
                  <TextInput
                    style={styles.input}
                    value={String(form.actualNumero)}
                    onChangeText={(v) => setForm({ ...form, actualNumero: v })}
                    keyboardType="numeric"
                    placeholder="0"
                    placeholderTextColor={colors.muted}
                  />
                </View>
                <View style={styles.numCampoUnidad}>
                  <Text style={styles.campoLabel}>Unidad</Text>
                  <TextInput
                    style={styles.input}
                    value={form.unidad}
                    onChangeText={(v) => setForm({ ...form, unidad: v })}
                    placeholder="$"
                    placeholderTextColor={colors.muted}
                  />
                </View>
              </View>
            ) : null}

            {form.medicion === "hitos" ? (
              <>
                <Text style={styles.campoLabel}>Hitos iniciales</Text>
                {form.hitos.map((hito, indice) => (
                  <View key={indice} style={styles.addRow}>
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      value={hito.texto}
                      onChangeText={(v) =>
                        setForm({
                          ...form,
                          hitos: form.hitos.map((h, i) => (i === indice ? { ...h, texto: v } : h)),
                        })
                      }
                      placeholder={`Hito ${indice + 1}`}
                      placeholderTextColor={colors.muted}
                    />
                    <TouchableOpacity
                      onPress={() =>
                        setForm({ ...form, hitos: form.hitos.filter((_, i) => i !== indice) })
                      }
                      hitSlop={8}
                    >
                      <Ionicons name="trash-outline" size={16} color={colors.muted} />
                    </TouchableOpacity>
                  </View>
                ))}
                <TouchableOpacity
                  style={[styles.btnChico, { alignSelf: "flex-start" }]}
                  onPress={() => setForm({ ...form, hitos: [...form.hitos, { texto: "", hecho: false }] })}
                >
                  <Ionicons name="add" size={15} color={colors.text} />
                  <Text style={styles.btnChicoText}>Agregar hito</Text>
                </TouchableOpacity>
              </>
            ) : null}
          </ScrollView>

          <View style={[styles.modalFoot, { paddingBottom: tecladoAbierto ? 10 : insets.bottom + 12 }]}>
            <TouchableOpacity
              style={[styles.btnGuardar, (!form.titulo.trim() || guardando) && { opacity: 0.5 }]}
              onPress={guardarForm}
              disabled={!form.titulo.trim() || guardando}
            >
              <Text style={styles.btnGuardarText}>
                {guardando ? "Guardando…" : form.id ? "Guardar cambios" : "Crear meta"}
              </Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );

  return (
    <SafeAreaView style={styles.safe} edges={[]}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Tus metas</Text>
        </View>
        <View style={styles.headerAcciones}>
          <TouchableOpacity
            style={[styles.chartBtn, chartsOpen && styles.chartBtnActivo]}
            onPress={() => setChartsOpen((prev) => !prev)}
            accessibilityLabel={chartsOpen ? "Ocultar gráficos" : "Ver gráficos"}
          >
            <Ionicons
              name={chartsOpen ? "stats-chart" : "stats-chart-outline"}
              size={18}
              color={chartsOpen ? colors.green : colors.muted}
            />
          </TouchableOpacity>
          <TouchableOpacity style={styles.newBtn} onPress={abrirCrear}>
            <Ionicons name="add" size={16} color="#06210a" />
            <Text style={styles.newBtnText}>Nueva meta</Text>
          </TouchableOpacity>
        </View>
      </View>

      {cargando ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.green} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                cargar();
              }}
              tintColor={colors.green}
            />
          }
        >
          {/* Resumen */}
          <View style={styles.statsRow}>
            <View style={styles.stat}>
              <View style={styles.statTop}>
                <Ionicons name="locate-outline" size={15} color={colors.green} />
                <Text style={styles.statNumero}>{stats.activas}</Text>
              </View>
              <Text style={styles.statLabel}>En curso</Text>
            </View>
            <View style={styles.stat}>
              <View style={styles.statTop}>
                <Ionicons name="checkmark-circle-outline" size={15} color={colors.green} />
                <Text style={styles.statNumero}>{stats.completadas}</Text>
              </View>
              <Text style={styles.statLabel}>Completadas</Text>
            </View>
            <View style={styles.stat}>
              <View style={styles.statTop}>
                <Ionicons name="flag-outline" size={15} color={colors.green} />
                <Text style={styles.statNumero}>{stats.promedio}%</Text>
              </View>
              <Text style={styles.statLabel}>Avance prom.</Text>
            </View>
          </View>

          {/* Gráfico: distribución por plazo (barra apilada) */}
          {chartsOpen && plazoItems.total > 0 ? (
            <View style={styles.box}>
              <Text style={styles.boxLabel}>Metas por plazo</Text>
              <View style={styles.donutLayout}>
                <View style={styles.donutWrap}>
                  {(() => {
                    const R = 47;
                    const C = 2 * Math.PI * R;
                    let acumulado = 0;
                    return (
                      <Svg width={100} height={100} viewBox="0 0 100 100">
                        <G rotation={-90} origin="50, 50">
                          {plazoItems.items
                            .filter((i) => i.value > 0)
                            .map((i) => {
                              const largo = (i.value / plazoItems.total) * C;
                              const desde = acumulado;
                              acumulado += largo;
                              return (
                                <Circle
                                  key={i.label}
                                  cx={50}
                                  cy={50}
                                  r={R}
                                  fill="none"
                                  stroke={i.color}
                                  strokeWidth={6}
                                  strokeDasharray={`${largo} ${C - largo}`}
                                  strokeDashoffset={-desde}
                                />
                              );
                            })}
                        </G>
                      </Svg>
                    );
                  })()}
                  <View style={styles.donutHole}>
                    <Text style={styles.donutNum}>{plazoItems.total}</Text>
                    <Text style={styles.donutSub}>en curso</Text>
                  </View>
                </View>
                <View style={styles.legend}>
                  {plazoItems.items.map((i) => (
                    <View key={i.label} style={styles.legendItem}>
                      <View style={[styles.legendDot, { backgroundColor: i.color }]} />
                      <Text style={styles.legendText}>{i.label}</Text>
                      <Text style={styles.legendNum}>{i.value}</Text>
                    </View>
                  ))}
                </View>
              </View>
            </View>
          ) : null}

          {/* Gráfico: avance de las activas */}
          {chartsOpen && barrasAvance.length > 0 ? (
            <View style={styles.box}>
              <Text style={styles.boxLabel}>Avance de tus metas activas</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingVertical: 6 }}
              >
                {(() => {
                  const LEFT = 32;
                  const COL = 78;
                  const BODY = 6;
                  const TOP = 12;
                  const PLOT = 140;
                  const H = 202;
                  const W = LEFT + barrasAvance.length * COL;
                  const yVal = (pct) => TOP + PLOT * (1 - pct / 100);
                  return (
                    <Svg width={Math.max(W, 1)} height={H}>
                      {[0, 25, 50, 75, 100].map((pct) => (
                        <G key={pct}>
                          <Line
                            x1={LEFT}
                            x2={W}
                            y1={yVal(pct)}
                            y2={yVal(pct)}
                            stroke={colors.cardBorder}
                            strokeWidth={1}
                          />
                          <SvgText
                            x={LEFT - 5}
                            y={yVal(pct) + 3}
                            fontSize={9}
                            fontFamily="Menda-Medium"
                            fill={colors.muted}
                            textAnchor="end"
                          >
                            {`${pct}%`}
                          </SvgText>
                        </G>
                      ))}
                      {barrasAvance.map((b, i) => {
                        const color = PLAZO_COLORS[b.horizonte] || "#5dc72d";
                        const cx = LEFT + i * COL + COL / 2;
                        const bodyTop = yVal(b.progreso);
                        const bodyH = Math.max(3, yVal(0) - bodyTop);
                        const palabras = capitalizar(b.titulo).split(" ");
                        let l1 = "";
                        let l2 = "";
                        palabras.forEach((w) => {
                          if (!l2 && `${l1} ${w}`.trim().length <= 11) l1 = `${l1} ${w}`.trim();
                          else l2 = `${l2} ${w}`.trim();
                        });
                        if (l2.length > 11) l2 = `${l2.slice(0, 10)}…`;
                        return (
                          <G key={b.id}>
                            <Rect
                              x={cx - BODY / 2}
                              y={bodyTop}
                              width={BODY}
                              height={bodyH}
                              rx={3}
                              fill={color}
                            />
                            <SvgText
                              x={cx}
                              y={Math.max(bodyTop - 5, 9)}
                              fontSize={10}
                              fill={color}
                              textAnchor="middle"
                              fontFamily="Menda-Medium"
                            >
                              {`${b.progreso}%`}
                            </SvgText>
                            <SvgText
                              x={cx}
                              y={H - 16}
                              fontSize={9.5}
                              fontFamily="Menda-Medium"
                              fill={colors.muted}
                              textAnchor="middle"
                            >
                              {l1}
                            </SvgText>
                            {l2 ? (
                              <SvgText
                                x={cx}
                                y={H - 5}
                                fontSize={9.5}
                                fontFamily="Menda-Medium"
                                fill={colors.muted}
                                textAnchor="middle"
                              >
                                {l2}
                              </SvgText>
                            ) : null}
                          </G>
                        );
                      })}
                    </Svg>
                  );
                })()}
              </ScrollView>
            </View>
          ) : null}

          {/* Filtros */}
          {chipRow(
            [{ value: "todas", label: "Todas" }, ...HORIZONTES],
            horizonteFiltro,
            setHorizonteFiltro
          )}
          {chipRow(
            [
              { value: "activa", label: "Activas" },
              { value: "pausada", label: "Pausadas" },
              { value: "completada", label: "Completadas" },
              { value: "no_cumplida", label: "No cumplidas" },
              { value: "todas", label: "Todas" },
            ],
            estadoFiltro,
            setEstadoFiltro
          )}

          {/* Lista */}
          {visibles.length === 0 ? (
            <View style={styles.vacioBox}>
              <Ionicons name="flag-outline" size={30} color={colors.green} />
              <Text style={styles.vacioTitulo}>
                {metas.length === 0 ? "Todavía no tenés metas" : "Nada con estos filtros"}
              </Text>
              <Text style={styles.vacioTexto}>
                {metas.length === 0
                  ? "Arrancá con una meta corta y concreta: es la forma más fácil de agarrar ritmo."
                  : "Probá cambiando el plazo o el estado."}
              </Text>
            </View>
          ) : (
            visibles.map(renderCard)
          )}
        </ScrollView>
      )}

      {detalle ? renderDetalle() : null}

      {/* Mandar un hito a Tareas: form precargado con el nombre del hito */}
      <TaskFormModal
        visible={!!taskLink}
        prefillMeta={taskLink?.texto || ""}
        link={taskLink ? { metaId: taskLink.meta._id, hitoIndex: taskLink.indice } : null}
        onClose={() => setTaskLink(null)}
        onSaved={async () => {
          setTaskLink(null);
          // Recargamos metas y el detalle abierto para ver el hito ya vinculado.
          try {
            const { data } = await metaService.getAll();
            const lista = Array.isArray(data) ? data : [];
            setMetas(lista);
            setDetalle((prev) => (prev ? lista.find((m) => m._id === prev._id) || prev : prev));
          } catch {
            /* nada */
          }
        }}
      />
      {form ? renderForm() : null}
    </SafeAreaView>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    loading: { flex: 1, alignItems: "center", justifyContent: "center" },

    header: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingTop: 2,
      paddingBottom: 8,
      gap: 10,
    },
    kicker: { color: colors.greenDark, fontSize: 11, fontWeight: "800", letterSpacing: 1.5 },
    title: { color: colors.text, fontSize: 17, fontWeight: "500", marginTop: 6 },
    headerAcciones: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
    chartBtn: {
      width: 36,
      height: 36,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      alignItems: "center",
      justifyContent: "center",
    },
    chartBtnActivo: { backgroundColor: colors.greenSoft, borderColor: colors.greenBorder },
    newBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      backgroundColor: VERDE,
      borderRadius: 10,
      paddingHorizontal: 12,
      height: 36,
    },
    newBtnText: { color: "#06210a", fontWeight: "500", fontSize: 13 },

    scroll: { paddingHorizontal: 16, paddingBottom: 30, gap: 10 },

    statsRow: { flexDirection: "row", gap: 8 },
    stat: {
      flex: 1,
      alignItems: "flex-start",
      gap: 3,
      paddingVertical: 9,
      paddingHorizontal: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: "transparent",
    },
    statTop: { flexDirection: "row", alignItems: "center", gap: 6 },
    statNumero: { color: colors.text, fontSize: 16, fontWeight: "500" },
    statLabel: { color: colors.muted, fontSize: 11, fontWeight: "400" },

    box: {
      padding: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: "transparent",
      gap: 10,
    },
    boxLabel: { color: colors.muted, fontSize: 12, fontWeight: "400" },

    donutLayout: { flexDirection: "row", alignItems: "center", gap: 18 },
    donutWrap: { width: 100, height: 100, alignItems: "center", justifyContent: "center" },
    donutHole: { position: "absolute", alignItems: "center", justifyContent: "center" },
    donutNum: { color: colors.text, fontSize: 18, fontWeight: "500" },
    donutSub: { color: colors.muted, fontSize: 10.5, fontWeight: "400" },
    legend: { flex: 1, gap: 7 },
    legendNum: { color: colors.text, fontSize: 12, fontWeight: "400", minWidth: 16, textAlign: "right" },
    boxVacio: { color: colors.muted, fontSize: 13 },

    stackTrack: {
      flexDirection: "row",
      height: 10,
      borderRadius: 999,
      overflow: "hidden",
      backgroundColor: colors.cardSoft,
    },
    legendRow: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
    legendItem: { flexDirection: "row", alignItems: "center", gap: 7 },
    legendDot: { width: 8, height: 8, borderRadius: 2 },
    legendText: { flex: 1, color: colors.muted, fontSize: 12, fontWeight: "400" },

    barRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    barNombre: { width: 110, color: colors.text, fontSize: 12, fontWeight: "700" },
    barTrack: {
      flex: 1,
      height: 8,
      borderRadius: 999,
      backgroundColor: colors.cardSoft,
      overflow: "hidden",
    },
    barFill: { height: "100%", borderRadius: 999 },
    barPct: { width: 38, textAlign: "right", color: colors.muted, fontSize: 12, fontWeight: "800" },

    chipsRow: { gap: 7, paddingVertical: 2 },
    chipsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
    chip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: "transparent",
    },
    chipActivo: { backgroundColor: colors.greenSoft, borderColor: colors.greenBorder },
    chipText: { color: colors.muted, fontSize: 12.5, fontWeight: "400" },
    chipTextActivo: { color: colors.green },

    card: {
      padding: 13,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: "transparent",
      gap: 9,
    },
    cardCompletada: { borderColor: colors.greenBorder, backgroundColor: colors.greenSoft },
    cardTop: { flexDirection: "row", flexWrap: "wrap", gap: 7, alignItems: "center" },
    // El plazo es solo texto del color que le corresponde
    pill: { paddingVertical: 2 },
    pillText: { fontSize: 11, fontWeight: "400" },
    pillArea: {
      paddingHorizontal: 9,
      paddingVertical: 2.5,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    pillAreaText: { color: colors.muted, fontSize: 11, fontWeight: "400" },
    cardTitulo: { color: colors.text, fontSize: 14, fontWeight: "500", lineHeight: 19 },
    cardDesc: { color: colors.muted, fontSize: 12, lineHeight: 17 },
    cardFoot: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      flexWrap: "wrap",
    },
    medida: { color: colors.muted, fontSize: 11, fontWeight: "400" },
    due: { color: colors.muted, fontSize: 11, fontWeight: "400" },

    progressRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    progressTrack: {
      flex: 1,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.cardSoft,
      overflow: "hidden",
    },
    progressFill: { height: "100%", borderRadius: 2, backgroundColor: colors.greenBright },
    progressPct: {
      width: 36,
      textAlign: "right",
      color: colors.text,
      fontSize: 11.5,
      fontWeight: "400",
    },

    vacioBox: {
      alignItems: "center",
      gap: 6,
      paddingVertical: 30,
      paddingHorizontal: 18,
      borderRadius: 12,
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: colors.cardBorder,
    },
    vacioTitulo: { color: colors.text, fontSize: 14, fontWeight: "500" },
    vacioTexto: { color: colors.muted, fontSize: 12.5, fontWeight: "400", textAlign: "center", lineHeight: 17 },

    /* Modales (detalle y formulario) */
    modalSafe: { flex: 1, backgroundColor: colors.bg },
    modalHead: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    headBtn: {
      width: 34,
      height: 34,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      alignItems: "center",
      justifyContent: "center",
    },
    modalTitulo: { flex: 1, marginLeft: 2, color: colors.text, fontSize: 16, fontWeight: "500" },
    modalScroll: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 40, gap: 10 },

    detalleTitulo: { color: colors.text, fontSize: 18, fontWeight: "500", lineHeight: 24 },
    detalleDesc: { color: colors.muted, fontSize: 13, fontWeight: "400", lineHeight: 19 },
    detalleAvance: { gap: 7, marginTop: 2 },
    boxHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },

    hitoRow: { gap: 5, paddingTop: 9, borderTopWidth: 1, borderTopColor: colors.cardBorder },
    hitoRowPrimero: { paddingTop: 0, borderTopWidth: 0 },
    hitoItem: { flexDirection: "row", alignItems: "center", gap: 9 },
    hitoAddTarea: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      alignSelf: "flex-start",
      marginLeft: 29,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: colors.greenBorder,
    },
    hitoAddTareaText: { color: colors.green, fontSize: 11, fontWeight: "400" },
    hitoEnTareas: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      alignSelf: "flex-start",
      marginLeft: 29,
    },
    hitoEnTareasText: { color: colors.green, fontSize: 11, fontWeight: "400" },
    hitoCheck: {
      width: 20,
      height: 20,
      borderRadius: 6,
      borderWidth: 1.5,
      borderColor: colors.muted,
      alignItems: "center",
      justifyContent: "center",
    },
    hitoCheckOn: { backgroundColor: VERDE, borderColor: VERDE },
    hitoTexto: { flex: 1, color: colors.text, fontSize: 13.5, fontWeight: "400", lineHeight: 18 },
    hitoHecho: { color: colors.muted, textDecorationLine: "line-through" },

    addRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    input: {
      minHeight: 40,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      color: colors.text,
      fontSize: 13.5,
      fontWeight: "400",
    },
    inputMultiline: { minHeight: 64, textAlignVertical: "top" },
    dateBtn: { flex: 1, flexDirection: "row", alignItems: "center", gap: 7 },
    datePickerBox: {
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      paddingBottom: 10,
      alignItems: "center",
    },
    dateListoBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 22,
      height: 36,
      borderRadius: 10,
      backgroundColor: VERDE,
    },
    dateListoText: { color: VERDE_TXT, fontSize: 13, fontWeight: "500" },
    dateText: { color: colors.text, fontSize: 13.5, fontWeight: "400" },
    datePlaceholder: { color: colors.muted, fontSize: 13.5, fontWeight: "400" },

    btnChico: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 11,
      height: 40,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
    },
    btnChicoText: { color: colors.text, fontSize: 12.5, fontWeight: "400" },

    festejo: { color: colors.green, fontSize: 12.5, fontWeight: "400", lineHeight: 17 },
    numeroActual: { color: colors.text, fontSize: 20, fontWeight: "500" },
    numeroObjetivo: { color: colors.muted, fontSize: 13, fontWeight: "400" },

    manualRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 18 },
    manualBtn: {
      width: 40,
      height: 40,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      alignItems: "center",
      justifyContent: "center",
    },
    manualValor: { color: colors.text, fontSize: 22, fontWeight: "500", minWidth: 70, textAlign: "center" },

    accionesRow: { flexDirection: "row", gap: 8, marginTop: 4 },
    btnCompletar: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      height: 44,
      paddingHorizontal: 12,
      borderRadius: 10,
      backgroundColor: VERDE,
    },
    btnCompletarText: { flexShrink: 1, color: VERDE_TXT, fontSize: 14, fontWeight: "500" },
    btnSecundario: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingHorizontal: 16,
      height: 44,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
    },
    btnSecundarioText: { color: colors.text, fontSize: 14, fontWeight: "400" },

    modalFoot: {
      paddingHorizontal: 16,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
      backgroundColor: colors.bg,
    },
    btnGuardar: {
      alignItems: "center",
      justifyContent: "center",
      height: 44,
      borderRadius: 10,
      backgroundColor: VERDE,
    },
    btnGuardarText: { color: VERDE_TXT, fontSize: 14, fontWeight: "500" },

    campoLabel: { color: colors.muted, fontSize: 12, fontWeight: "400", marginTop: 4, marginBottom: -3 },
    numCampo: { flex: 1, minWidth: 0, gap: 10 },
    numCampoUnidad: { width: 76, gap: 10 },
    numRow: { flexDirection: "row", gap: 8 },
    selectBtn: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    selectLista: {
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      paddingVertical: 4,
    },
    selectItem: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 11,
    },
    selectItemText: { color: colors.text, fontSize: 14, fontWeight: "400" },
    selectItemActivo: { color: colors.green },
  });
