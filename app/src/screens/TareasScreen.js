import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Defs, LinearGradient, Stop, Rect } from "react-native-svg";
import * as SecureStore from "expo-secure-store";
import { taskService } from "../api";
import { useTheme } from "../theme";
import { guardarTareasWidget } from "../services/tareasWidget";
import {
  filterTasksForDate,
  isTaskCompletedOnDate,
  getIsoDate,
  getPeriodRange,
  summarizePeriod,
} from "../utils/tasks";
import { loadNotifSettings } from "../utils/notifSettings";
import { syncTaskReminders } from "../utils/taskReminders";
import TaskFormModal from "../components/TaskFormModal";
import { DEFAULT_PRIORIDADES, colorDeTarea } from "../utils/prioridades";
import TaskCalendar from "../components/TaskCalendar";
import TaskHistory from "../components/TaskHistory";
import ProgressRing from "../components/ProgressRing";
import CompartirTareaModal from "../components/CompartirTareaModal";
import AvisosTareasSheet from "../components/AvisosTareasSheet";

// Riel de horarios (como en la web): etiqueta de hora a la izquierda de cada
// tarea y orden por horario (exactas por minuto, luego Mañana/Tarde/Noche, y las
// "Sin hora" al final).
const isExactTime = (h) => /^\d{1,2}:\d{2}$/.test(String(h || "").trim());
const MOMENTO_RANK = { Mañana: 8 * 60, Tarde: 14 * 60, Noche: 20 * 60 };

const agendaKey = (t) => {
  const h = String(t.horario || "").trim();
  if (isExactTime(h)) {
    const [hh, mm] = h.split(":").map(Number);
    return hh * 60 + mm;
  }
  if (MOMENTO_RANK[h] != null) return MOMENTO_RANK[h];
  return 100000; // sin hora al final
};

const agendaLabel = (h) => {
  const s = String(h || "").trim();
  if (isExactTime(s)) return s;
  if (s === "Mañana" || s === "Tarde" || s === "Noche") return s;
  return "Sin hora";
};

// 30 frases de motivación: se muestra 1 por día (rota sola).
const FRASES_TAREAS = [
  "Las personas que cumplen sus tareas rinden más que las que las postergan. Hoy te toca a vos.",
  "Cada tarea que tachás es un ladrillo de la persona que querés ser.",
  "La disciplina es elegir lo que querés a largo plazo por sobre lo que querés ahora.",
  "No tenés que hacerlo perfecto, tenés que empezarlo.",
  "Una tarea hecha vale más que diez planeadas.",
  "El futuro se construye con lo que hacés hoy, no mañana.",
  "Los que hacen, avanzan. Los que esperan motivación, siguen igual.",
  "Hecho es mejor que perfecto. Dale para adelante.",
  "Pequeños pasos todos los días te llevan lejos.",
  "La constancia le gana al talento cuando el talento no es constante.",
  "Tu yo del futuro te va a agradecer lo que hagas ahora.",
  "Empezá aunque no tengas ganas: las ganas vienen después.",
  "Ordená tu día y tu cabeza se ordena sola.",
  "No cuentes los días, hacé que los días cuenten.",
  "El progreso, no la perfección, es lo que te mantiene en movimiento.",
  "Lo difícil de hoy es lo fácil de mañana si lo practicás.",
  "Menos excusas, más tareas tachadas.",
  "La motivación te arranca, el hábito te sostiene.",
  "Cada 'sí' a tu tarea es un 'no' a la mediocridad.",
  "Enfocate en una sola cosa y hacela bien.",
  "Los grandes resultados son la suma de pequeñas tareas cumplidas.",
  "Dejá de esperar el momento perfecto: crealo.",
  "Tu energía sigue a tu acción, no al revés.",
  "Cumplir con vos mismo es la mejor forma de subir tu autoestima.",
  "Hoy es un buen día para hacer eso que venís posponiendo.",
  "La suerte aparece cuando la preparación se encuentra con la acción.",
  "Terminar lo que empezás es un superpoder. Usalo.",
  "Un día productivo empieza con una sola tarea bien hecha.",
  "No busques hacer todo, buscá hacer lo importante.",
  "Sé constante en lo chico y lo grande llega solo.",
];

const diaDelAnio = (date) => {
  const inicio = new Date(date.getFullYear(), 0, 0);
  return Math.floor((date - inicio) / 86400000);
};

export default function TareasScreen() {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [allTasks, setAllTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [showForm, setShowForm] = useState(false);
  // Avisos de tareas (campana de arriba)
  const [avisosAbierto, setAvisosAbierto] = useState(false);
  const [avisosOn, setAvisosOn] = useState(false);
  const [busyIds, setBusyIds] = useState([]);
  const [viewMode, setViewMode] = useState("day"); // day | calendar | history
  const [formDate, setFormDate] = useState(null);
  const [editTask, setEditTask] = useState(null);
  const [openMenu, setOpenMenu] = useState(null);
  const [tipWidget, setTipWidget] = useState(false); // aviso "agregá el widget"
  const [compartirTask, setCompartirTask] = useState(null); // tarea a compartir
  const [invitaciones, setInvitaciones] = useState([]); // invitaciones pendientes

  // Mostrar el aviso del widget una sola vez (hasta que lo cierren).
  useEffect(() => {
    SecureStore.getItemAsync("tip_widget_tareas")
      .then((v) => setTipWidget(v !== "1"))
      .catch(() => {});
  }, []);
  const cerrarTipWidget = () => {
    setTipWidget(false);
    SecureStore.setItemAsync("tip_widget_tareas", "1").catch(() => {});
  };

  // Prioridades del usuario (nombre + color) para pintar el chip de cada tarea
  const [prioridades, setPrioridades] = useState(DEFAULT_PRIORIDADES);

  const fetchTasks = useCallback(async () => {
    setError("");
    try {
      const res = await taskService.getAll({ tipo: "task" });
      const list = Array.isArray(res.data) ? res.data : [];
      setAllTasks(list);
      // Las prioridades definen el color de cada tarea, también en el widget.
      const prioridadesListas = taskService
        .getPrioridades()
        .then(({ data }) => {
          if (!Array.isArray(data?.prioridades) || !data.prioridades.length) return [];
          setPrioridades(data.prioridades);
          return data.prioridades;
        })
        .catch(() => []);
      // Invitaciones a tareas compartidas (para el banner de arriba).
      taskService
        .invitaciones()
        // Las de listas de compras se muestran en Compras, no acá.
        .then(({ data }) => setInvitaciones((data?.invitaciones || []).filter((i) => i.tipo !== "shopping")))
        .catch(() => {});
      // Espeja las tareas pendientes de hoy al widget de iOS (App Group),
      // ordenadas por horario y con la hora que muestra el widget.
      const hoy = new Date();
      prioridadesListas.then((lista) => {
        const pendientesHoy = filterTasksForDate(list, hoy)
          .filter((t) => !isTaskCompletedOnDate(t, hoy))
          .sort((a, b) => agendaKey(a) - agendaKey(b))
          .map((t) => {
            const lbl = agendaLabel(t.horario);
            return {
              titulo: t.meta || "",
              hora: lbl === "Sin hora" ? "" : lbl,
              color: colorDeTarea(lista, t),
            };
          });
        guardarTareasWidget(pendientesHoy);
      });
      // Reprogramamos los recordatorios "X min antes" con las tareas frescas.
      loadNotifSettings()
        .then((s) => {
          setAvisosOn(!!s.avisarAntesTarea);
          return syncTaskReminders(list, s);
        })
        .catch(() => {});
    } catch (err) {
      setError("No se pudieron cargar las tareas.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  const aceptarInvitacion = async (inv) => {
    setInvitaciones((prev) => prev.filter((x) => x.id !== inv.id));
    try {
      const { data } = await taskService.aceptarInvitacion(inv.id);
      // La mostramos al toque con lo que devuelve el backend...
      if (data?.tarea) {
        setAllTasks((prev) => [
          ...prev.filter((t) => String(t._id) !== String(data.tarea._id)),
          data.tarea,
        ]);
      }
    } catch {
      /* no-op */
    }
    fetchTasks(); // ...y reconciliamos con el servidor.
  };
  const rechazarInvitacion = async (inv) => {
    setInvitaciones((prev) => prev.filter((x) => x.id !== inv.id));
    try {
      await taskService.salir(inv.id);
    } catch {
      /* no-op */
    }
  };

  const dayTasks = useMemo(
    () => filterTasksForDate(allTasks, selectedDate),
    [allTasks, selectedDate]
  );
  const completedCount = dayTasks.filter((t) => isTaskCompletedOnDate(t, selectedDate)).length;
  const pendingCount = Math.max(dayTasks.length - completedCount, 0);
  const progressPercent = dayTasks.length ? Math.round((completedCount / dayTasks.length) * 100) : 0;

  // Progreso del mes vs. el mes pasado + frase del día.
  const comparativaMes = useMemo(() => {
    const hoy = new Date();
    const act = getPeriodRange("month", hoy);
    const ant = getPeriodRange(
      "month",
      new Date(hoy.getFullYear(), hoy.getMonth() - 1, 15)
    );
    const a = summarizePeriod(allTasks, act.from, act.to);
    const b = summarizePeriod(allTasks, ant.from, ant.to);
    return {
      actual: a.percent,
      anterior: b.percent,
      diff: a.percent - b.percent,
      total: a.total,
      totalAnt: b.total,
    };
  }, [allTasks]);
  const fraseDelDia = FRASES_TAREAS[diaDelAnio(new Date()) % FRASES_TAREAS.length];

  // Filtro de la lista del día: todas / pendientes / completadas
  const [dayFilter, setDayFilter] = useState("all");
  // Tamaño de la tarjeta de la frase, para dibujarle el degradado de fondo
  const [fraseSize, setFraseSize] = useState({ w: 0, h: 0 });
  // Progreso/frase del panel: plegado por defecto, se abre al tocar
  const [panelAbierto, setPanelAbierto] = useState(false);

  // Tareas ordenadas por horario para el riel de la izquierda (según el filtro).
  const sortedTasks = useMemo(
    () =>
      dayTasks
        .filter((t) => {
          if (dayFilter === "pending") return !isTaskCompletedOnDate(t, selectedDate);
          if (dayFilter === "done") return isTaskCompletedOnDate(t, selectedDate);
          return true;
        })
        .sort((a, b) => agendaKey(a) - agendaKey(b)),
    [dayTasks, dayFilter, selectedDate]
  );

  const shiftSelectedDay = (delta) =>
    setSelectedDate((prev) => {
      const d = new Date(prev);
      d.setDate(d.getDate() + delta);
      return d;
    });

  const toggleComplete = async (task) => {
    const id = task._id;
    const iso = getIsoDate(selectedDate);
    const wasDone = isTaskCompletedOnDate(task, selectedDate);

    // Optimista: marcamos/desmarcamos al toque, sin esperar la red ni refetch.
    const applyLocal = (done) =>
      setAllTasks((prev) =>
        prev.map((t) => {
          if (t._id !== id) return t;
          const set = new Set(t.completadasEn || []);
          if (done) set.add(iso);
          else set.delete(iso);
          return { ...t, completadasEn: Array.from(set) };
        })
      );

    applyLocal(!wasDone);

    try {
      const res = await taskService.updateStatus(id, { fecha: iso });
      // Reconciliamos con el server si nos manda el estado real.
      if (res?.data && Array.isArray(res.data.completadasEn)) {
        setAllTasks((prev) =>
          prev.map((t) => (t._id === id ? { ...t, completadasEn: res.data.completadasEn } : t))
        );
      }
    } catch {
      applyLocal(wasDone); // revertimos
      Alert.alert("Error", "No se pudo actualizar la tarea.");
    }
  };

  const handleDelete = (task) => {
    Alert.alert("Eliminar tarea", `¿Borrar "${task.meta}"?`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Eliminar",
        style: "destructive",
        onPress: async () => {
          try {
            await taskService.delete(task._id);
            await fetchTasks();
          } catch {
            Alert.alert("Error", "No se pudo eliminar.");
          }
        },
      },
    ]);
  };

  const handleSalir = (task) => {
    Alert.alert("Salir de la tarea", `¿Dejar de colaborar en "${task.meta}"?`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Salir",
        style: "destructive",
        onPress: async () => {
          try {
            await taskService.salir(task._id);
            await fetchTasks();
          } catch {
            Alert.alert("Error", "No se pudo salir de la tarea.");
          }
        },
      },
    ]);
  };

  const esHoySeleccionado = (() => {
    const hoy = new Date();
    return (
      selectedDate.getFullYear() === hoy.getFullYear() &&
      selectedDate.getMonth() === hoy.getMonth() &&
      selectedDate.getDate() === hoy.getDate()
    );
  })();

  const dateLabel = selectedDate.toLocaleDateString("es-AR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
  });

  const handleDayPress = (date) => {
    Alert.alert(
      date.toLocaleDateString("es-AR", { weekday: "long", day: "2-digit", month: "long" }),
      "¿Qué querés hacer?",
      [
        { text: "Ver tareas del día", onPress: () => { setSelectedDate(date); setViewMode("day"); } },
        { text: "Crear tarea", onPress: () => { setEditTask(null); setFormDate(date); setShowForm(true); } },
        { text: "Cancelar", style: "cancel" },
      ]
    );
  };

  const openNewTask = () => {
    setEditTask(null);
    setFormDate(selectedDate);
    setShowForm(true);
  };

  return (
    <SafeAreaView style={styles.safe} edges={[]}>
      {/* Switcher de vistas + campana de avisos */}
      <View style={styles.topRow}>
        <View style={styles.switchRow}>
          {[
            ["day", "Día"],
            ["calendar", "Calendario"],
            ["history", "Historial"],
          ].map(([key, label]) => (
            <TouchableOpacity
              key={key}
              style={[styles.switchBtn, viewMode === key && styles.switchActive]}
              onPress={() => setViewMode(key)}
            >
              <Text style={[styles.switchText, viewMode === key && styles.switchTextActive]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity
          style={styles.avisosBtn}
          onPress={() => setAvisosAbierto(true)}
          hitSlop={6}
          accessibilityLabel={avisosOn ? "Avisos de tareas, prendidos" : "Avisos de tareas, apagados"}
        >
          <Ionicons
            name={avisosOn ? "notifications" : "notifications-outline"}
            size={18}
            color={avisosOn ? colors.greenBright : colors.muted}
          />
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator color={colors.green} style={{ marginTop: 30 }} />
      ) : error ? (
        <Text style={styles.error}>{error}</Text>
      ) : viewMode === "calendar" ? (
        <TaskCalendar tasks={allTasks} prioridades={prioridades} onDayPress={handleDayPress} />
      ) : viewMode === "history" ? (
        <TaskHistory tasks={allTasks} />
      ) : (
        <>
          <FlatList
            data={sortedTasks}
            keyExtractor={(item) => item._id}
            contentContainerStyle={{ padding: 16, paddingTop: 10, gap: 10, paddingBottom: 90 }}
            refreshControl={
              <RefreshControl refreshing={false} onRefresh={fetchTasks} tintColor={colors.green} />
            }
            ListHeaderComponent={
              <View>
                {tipWidget ? (
                  <View style={styles.tipCard}>
                    <Ionicons name="phone-portrait-outline" size={20} color={colors.greenBright} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.tipTitulo}>Sumá el widget de Tareas 📱</Text>
                      <Text style={styles.tipTexto}>
                        Mirá tus tareas de hoy desde la pantalla de inicio: mantené apretada la home →
                        botón + → buscá “Growth”.
                      </Text>
                    </View>
                    <TouchableOpacity onPress={cerrarTipWidget} hitSlop={8}>
                      <Ionicons name="close" size={18} color={colors.muted} />
                    </TouchableOpacity>
                  </View>
                ) : null}

                {invitaciones.map((inv) => (
                  <View key={inv.id} style={styles.invCard}>
                    <Ionicons name="people" size={20} color={colors.greenBright} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.invTitulo} numberOfLines={2}>
                        {inv.de?.fullName || inv.de?.username || "Alguien"} te invitó a la tarea “{inv.meta}”
                      </Text>
                    </View>
                    <TouchableOpacity style={styles.invAceptar} onPress={() => aceptarInvitacion(inv)} hitSlop={6}>
                      <Text style={styles.invAceptarTxt}>Aceptar</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => rechazarInvitacion(inv)} hitSlop={8}>
                      <Ionicons name="close" size={20} color={colors.muted} />
                    </TouchableOpacity>
                  </View>
                ))}

                {/* Panel del día (mismo diseño que la web): fecha, HOY, anillo, stats y tarjetas */}
                <View style={styles.panel}>
                  <View style={styles.panelDateRow}>
                    <TouchableOpacity
                      style={styles.panelNavBtn}
                      onPress={() => shiftSelectedDay(-1)}
                      hitSlop={6}
                      accessibilityLabel="Día anterior"
                    >
                      <Ionicons name="chevron-back" size={18} color={colors.muted} />
                    </TouchableOpacity>
                    <Text style={styles.panelDateText} numberOfLines={1}>
                      {dateLabel}
                    </Text>
                    <TouchableOpacity
                      style={styles.panelNavBtn}
                      onPress={() => shiftSelectedDay(1)}
                      hitSlop={6}
                      accessibilityLabel="Día siguiente"
                    >
                      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                    </TouchableOpacity>
                  </View>
                  {/* "Volver a hoy": solo cuando se está mirando otra fecha (igual que la web) */}
                  {esHoySeleccionado ? null : (
                    <TouchableOpacity
                      style={styles.volverHoy}
                      onPress={() => setSelectedDate(new Date())}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel="Volver a hoy"
                    >
                      <Ionicons name="return-up-back" size={14} color={colors.greenBright} />
                      <Text style={styles.volverHoyText}>Volver a hoy</Text>
                    </TouchableOpacity>
                  )}
                  {/* Toggle: lo de abajo (anillo, stats, tarjetas) queda oculto hasta tocar */}
                  <TouchableOpacity
                    style={styles.panelToggle}
                    onPress={() => setPanelAbierto((v) => !v)}
                    accessibilityLabel={panelAbierto ? "Ocultar progreso" : "Ver progreso"}
                  >
                    <Text style={styles.panelToggleText}>
                      {panelAbierto ? "Ocultar progreso" : `Progreso del día · ${progressPercent}%`}
                    </Text>
                    <Ionicons
                      name={panelAbierto ? "chevron-up" : "chevron-down"}
                      size={15}
                      color={colors.muted}
                    />
                  </TouchableOpacity>

                  {panelAbierto ? (
                  <>
                  <View style={styles.panelRing}>
                    <ProgressRing percent={progressPercent} size={150} stroke={7} />
                  </View>
                  <Text style={styles.panelKicker}>Progreso del día</Text>

                  <View style={styles.statRow}>
                    <View style={[styles.statDot, { backgroundColor: "#75F94C" }]} />
                    <Text style={styles.statLabel}>Tareas completadas</Text>
                    <Text style={styles.statCompletadas}>{completedCount}</Text>
                  </View>
                  <View style={[styles.statRow, styles.statRowLast]}>
                    <View style={[styles.statDot, { backgroundColor: "#e03625" }]} />
                    <Text style={styles.statLabel}>Tareas pendientes</Text>
                    <Text style={styles.statPendientes}>{pendingCount}</Text>
                  </View>

                  {comparativaMes.total > 0 || comparativaMes.totalAnt > 0 ? (
                    <View style={styles.panelCard}>
                      <View style={styles.panelIcon}>
                        <Ionicons name="locate-outline" size={15} color={colors.greenBright} />
                      </View>
                      <Text style={styles.comparativa}>
                        Este mes cumpliste el{" "}
                        <Text style={styles.comparativaStrong}>{comparativaMes.actual}%</Text> de tus
                        tareas · el mes pasado fue{" "}
                        <Text style={styles.comparativaStrong}>{comparativaMes.anterior}%</Text>
                      </Text>
                    </View>
                  ) : null}

                  <View
                    style={[styles.panelCard, styles.fraseCard]}
                    onLayout={(e) =>
                      setFraseSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })
                    }
                  >
                    {fraseSize.w > 0 ? (
                      <Svg width={fraseSize.w} height={fraseSize.h} style={StyleSheet.absoluteFill}>
                        <Defs>
                          <LinearGradient id="fraseGrad" x1="0" y1="0" x2="1" y2="1">
                            <Stop offset="0" stopColor="#3bcb23" />
                            <Stop offset="0.5" stopColor="#75f94c" />
                            <Stop offset="1" stopColor="#cf522a" />
                          </LinearGradient>
                        </Defs>
                        <Rect width={fraseSize.w} height={fraseSize.h} fill="url(#fraseGrad)" />
                      </Svg>
                    ) : null}
                    <View style={styles.panelIcon}>
                      <Ionicons name="sparkles-outline" size={15} color="#0b1f12" />
                    </View>
                    <View style={{ flex: 1, gap: 3 }}>
                      <Text style={styles.fraseLabel}>Frase del día</Text>
                      <Text style={styles.fraseTexto}>“{fraseDelDia}”</Text>
                    </View>
                  </View>
                  </>
                  ) : null}
                </View>

                {/* Filtros: Todas / Pendientes / Completadas */}
                <View style={styles.filtersRow}>
                  {[
                    { value: "all", label: "Todas", count: null },
                    { value: "pending", label: "Pendientes", count: pendingCount, tone: "pending" },
                    { value: "done", label: "Completadas", count: completedCount, tone: "done" },
                  ].map((f) => {
                    const active = dayFilter === f.value;
                    return (
                      <TouchableOpacity
                        key={f.value}
                        style={[styles.filterBtn, active && styles.filterBtnActive]}
                        onPress={() => setDayFilter(f.value)}
                      >
                        <Text style={[styles.filterText, active && styles.filterTextActive]}>{f.label}</Text>
                        {f.count !== null ? (
                          <View
                            style={[
                              styles.filterCount,
                              f.tone === "done" ? styles.filterCountDone : styles.filterCountPending,
                              active && styles.filterCountActive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.filterCountText,
                                { color: f.tone === "done" ? colors.text : "#e03625" },
                                active && { color: "#06210a" },
                              ]}
                            >
                              {f.count}
                            </Text>
                          </View>
                        ) : null}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            }
            ListEmptyComponent={
              <Text style={styles.empty}>
                {dayTasks.length === 0
                  ? "No hay tareas para este día."
                  : dayFilter === "pending"
                    ? "No quedan tareas pendientes. ¡Bien ahí!"
                    : "Todavía no completaste ninguna tarea este día."}
              </Text>
            }
            renderItem={({ item }) => {
              const done = isTaskCompletedOnDate(item, selectedDate);
              // La tarjeta entera se pinta con el color de la prioridad
              const accent = colorDeTarea(prioridades, item);
              const menuOpen = openMenu === item._id;
              const fg = done ? colors.muted : "#16241d";
              return (
                <View style={styles.agendaRow}>
                  {/* Riel de horario a la izquierda (compacto, como en la web) */}
                  <View style={styles.agendaTime}>
                    <View style={styles.agendaLine} />
                    <Text style={styles.agendaTimeLabel} numberOfLines={1}>
                      {agendaLabel(item.horario)}
                    </Text>
                    <View style={styles.agendaDot} />
                  </View>
                  <View style={[styles.card, styles.cardFlex, { backgroundColor: done ? colors.cardSoft : accent }]}>
                  <View style={styles.cardTop}>
                    {/* Izquierda: opciones (tres puntitos) */}
                    <TouchableOpacity
                      style={[styles.optionsBtn, { backgroundColor: done ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.12)" }]}
                      onPress={() => setOpenMenu(menuOpen ? null : item._id)}
                      hitSlop={6}
                    >
                      <Ionicons name="ellipsis-vertical" size={18} color={fg} />
                    </TouchableOpacity>

                    <View style={{ flex: 1 }}>
                      <Text style={[styles.cardTitle, done && styles.cardTitleDone]}>{item.meta}</Text>
                      <View style={styles.metaRow}>
                        {item.urgencia ? (
                          <Text style={styles.metaChip}>{item.urgencia}</Text>
                        ) : null}
                        {item.compartida ? (
                          <View style={styles.compartidaChip}>
                            <Ionicons name="people" size={11} color="#16241d" />
                            <Text style={styles.compartidaChipTxt}>
                              {item.soyOwner === false ? "Compartida conmigo" : "Compartida"}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>

                    {/* Derecha: check circular (verde lleno al completar) */}
                    <TouchableOpacity
                      style={[
                        styles.checkCircle,
                        { borderColor: done ? colors.greenBright : "rgba(0,0,0,0.35)" },
                        done && styles.checkCircleDone,
                      ]}
                      onPress={() => toggleComplete(item)}
                      disabled={busyIds.includes(item._id)}
                    />
                  </View>

                  {/* Fila desplegable: editar (ícono) / compartir / eliminar (ícono) */}
                  {menuOpen ? (
                    <View style={styles.cardExpanded}>
                      <TouchableOpacity
                        style={styles.expandedIconBtn}
                        onPress={() => {
                          setOpenMenu(null);
                          setEditTask(item);
                          setShowForm(true);
                        }}
                        accessibilityLabel="Editar tarea"
                      >
                        <Ionicons name="pencil" size={18} color={fg} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.expandedIconBtn, { flexDirection: "row" }]}
                        onPress={() => {
                          setOpenMenu(null);
                          setCompartirTask(item);
                        }}
                        accessibilityLabel="Compartir tarea"
                      >
                        <Ionicons name="people-outline" size={18} color={fg} />
                        <Ionicons name="add" size={14} color={fg} style={{ marginLeft: -1, marginTop: -6 }} />
                      </TouchableOpacity>
                      {item.soyOwner === false ? (
                        <TouchableOpacity
                          style={[styles.expandedIconBtn, styles.expandedDelete]}
                          onPress={() => {
                            setOpenMenu(null);
                            handleSalir(item);
                          }}
                          accessibilityLabel="Salir de la tarea"
                        >
                          <Ionicons name="exit-outline" size={18} color={fg} />
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          style={[styles.expandedIconBtn, styles.expandedDelete]}
                          onPress={() => {
                            setOpenMenu(null);
                            handleDelete(item);
                          }}
                          accessibilityLabel="Eliminar tarea"
                        >
                          <Ionicons name="trash-outline" size={18} color={fg} />
                        </TouchableOpacity>
                      )}
                    </View>
                  ) : null}
                  </View>
                </View>
              );
            }}
          />
        </>
      )}

      {/* FAB nueva tarea */}
      <TouchableOpacity style={styles.fab} onPress={openNewTask}>
        <Ionicons name="add" size={28} color="#fff" />
      </TouchableOpacity>

      <TaskFormModal
        visible={showForm}
        defaultDate={formDate || selectedDate}
        editTask={editTask}
        onClose={() => {
          setShowForm(false);
          setEditTask(null);
        }}
        onSaved={fetchTasks}
        onPrioridadesChange={(lista, cambio) => {
          setPrioridades(lista);
          // Al editar una prioridad el server cambia sus tareas
          if (cambio) fetchTasks();
        }}
      />

      <AvisosTareasSheet
        visible={avisosAbierto}
        onClose={() => setAvisosAbierto(false)}
        tasks={allTasks}
        onChange={(s) => setAvisosOn(!!s.avisarAntesTarea)}
      />

      {compartirTask ? (
        <CompartirTareaModal
          task={compartirTask}
          onClose={() => setCompartirTask(null)}
          onCambio={fetchTasks}
        />
      ) : null}
    </SafeAreaView>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    margin: 16,
    marginBottom: 4,
  },
  avisosBtn: {
    width: 38,
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 9,
  },
  switchRow: {
    flex: 1,
    flexDirection: "row",
    gap: 6,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 9,
    padding: 3,
  },
  switchBtn: { flex: 1, alignItems: "center", paddingVertical: 6, borderRadius: 7 },
  switchActive: { backgroundColor: "#75f94c" },
  switchText: { color: colors.muted, fontWeight: "700", fontSize: 12.5 },
  switchTextActive: { color: "#06210a", fontWeight: "800" },
  dayNav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 2,
  },
  dateBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  dateText: { color: colors.text, fontWeight: "700", textTransform: "capitalize" },
  dayHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingTop: 14,
  },
  dayHeaderText: {
    color: colors.text,
    fontWeight: "800",
    fontSize: 15,
    textTransform: "capitalize",
  },
  progress: {
    color: colors.muted,
    fontWeight: "700",
    fontSize: 13,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  error: { color: colors.red, padding: 16 },
  empty: { color: colors.muted, padding: 16, textAlign: "center" },
  // Riel de horario a la izquierda de cada tarea (compacto, como en la web).
  agendaRow: { flexDirection: "row", alignItems: "stretch", gap: 10 },
  agendaTime: {
    width: 42,
    paddingRight: 8,
    paddingTop: 12,
    alignItems: "flex-end",
    position: "relative",
  },
  agendaLine: {
    position: "absolute",
    top: 0,
    bottom: -10,
    right: 0,
    width: 2,
    backgroundColor: colors.cardBorder,
  },
  agendaTimeLabel: {
    fontSize: 10,
    fontWeight: "800",
    color: colors.text,
    textAlign: "right",
  },
  agendaDot: {
    position: "absolute",
    top: 15,
    right: -3,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.greenBright,
    borderWidth: 2,
    borderColor: colors.bg,
  },
  cardFlex: { flex: 1 },

  tipCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(93,199,45,0.30)",
    backgroundColor: "rgba(93,199,45,0.08)",
    marginBottom: 12,
  },
  tipTitulo: { color: colors.text, fontSize: 14, fontWeight: "800" },
  tipTexto: { color: colors.muted, fontSize: 12.5, lineHeight: 18, fontWeight: "600", marginTop: 2 },

  // Banner de invitación a tarea compartida.
  invCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(93,199,45,0.35)",
    backgroundColor: "rgba(93,199,45,0.10)",
    marginBottom: 10,
  },
  invTitulo: { color: colors.text, fontSize: 13.5, fontWeight: "700", lineHeight: 19 },
  invAceptar: {
    backgroundColor: colors.greenBright,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 14,
  },
  invAceptarTxt: { color: "#06210a", fontSize: 13, fontWeight: "800" },

  // Panel del día (solo borde, como en la web)
  panel: {
    borderWidth: 1,
    borderColor: colors.cardBorder,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 14,
    marginBottom: 12,
    gap: 10,
  },
  panelDateRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  panelNavBtn: { width: 30, height: 30, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  panelDateText: {
    flex: 1,
    textAlign: "center",
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
    textTransform: "capitalize",
  },
  volverHoy: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 5,
    paddingHorizontal: 11,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: colors.greenBright,
  },
  volverHoyText: { color: colors.greenBright, fontSize: 12, fontWeight: "400" },
  panelToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 4,
  },
  panelToggleText: { color: colors.muted, fontSize: 12, fontWeight: "400" },
  panelRing: { alignItems: "center", marginTop: 6 },
  panelKicker: {
    textAlign: "center",
    color: colors.muted,
    fontSize: 12,
    fontWeight: "400",
  },
  statRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderColor: colors.cardBorder,
  },
  statRowLast: { borderBottomWidth: 1, marginTop: -10 },
  statDot: { width: 6, height: 6, borderRadius: 2 },
  statLabel: { flex: 1, color: colors.text, fontSize: 12.5, fontWeight: "400" },
  statCompletadas: { color: "#75F94C", fontSize: 13, fontWeight: "400" },
  statPendientes: { color: "#e03625", fontSize: 13, fontWeight: "400" },
  // Tarjetas con ícono redondo (comparativa del mes y frase del día)
  panelCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  // Ícono solo, sin círculo de fondo (como en la web)
  panelIcon: { width: 18, height: 18, alignItems: "center", justifyContent: "center" },
  comparativa: { flex: 1, color: colors.text, fontSize: 12, lineHeight: 17, fontWeight: "400" },
  comparativaStrong: { fontWeight: "500" },
  // Frase del día: degradado verde → naranja de Growth, con texto oscuro
  fraseCard: { borderWidth: 0, overflow: "hidden", backgroundColor: "#75f94c" },
  fraseLabel: { color: "#0b1f12", fontSize: 12.5, fontWeight: "500" },
  fraseTexto: { color: "#0b1f12", opacity: 0.85, fontSize: 12, lineHeight: 17, fontWeight: "400" },
  // Filtros de la lista del día
  // Un solo control segmentado, como en la web
  filtersRow: {
    flexDirection: "row",
    alignSelf: "flex-start",
    gap: 3,
    padding: 3,
    marginBottom: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  filterBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 11,
    borderRadius: 8,
  },
  filterBtnActive: { backgroundColor: "#75F94C" },
  filterText: { color: colors.muted, fontSize: 12.5, fontWeight: "400" },
  filterTextActive: { color: "#06210a" },
  filterCount: { minWidth: 18, paddingHorizontal: 5, borderRadius: 5, alignItems: "center" },
  filterCountPending: { backgroundColor: "rgba(127,137,129,0.18)" },
  filterCountDone: { backgroundColor: "rgba(127,137,129,0.18)" },
  filterCountActive: { backgroundColor: "rgba(6,33,10,0.18)" },
  filterCountText: { fontSize: 11, fontWeight: "400", lineHeight: 17 },

  card: {
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 14,
    overflow: "hidden",
  },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  optionsBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  checkCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2.5,
    backgroundColor: "transparent",
  },
  checkCircleDone: { backgroundColor: colors.greenBright },
  cardExpanded: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "rgba(0,0,0,0.18)",
  },
  expandedBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    // Chip claro y opaco: garantiza contraste del texto sobre cualquier
    // color de tarjeta (pastel, gris o la oscura) y en tarjeta completada.
    backgroundColor: "rgba(255,255,255,0.92)",
  },
  expandedIconBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
  },
  expandedDelete: {},
  expandedText: { fontWeight: "800", fontSize: 13 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: "700" },
  cardTitleDone: { textDecorationLine: "line-through", color: colors.muted },
  metaRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 5 },
  metaChip: {
    color: "#16241d",
    fontSize: 12,
    fontWeight: "700",
    backgroundColor: "rgba(0,0,0,0.10)",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
    textTransform: "capitalize",
    overflow: "hidden",
  },
  compartidaChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: "rgba(0,0,0,0.10)",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  compartidaChipTxt: { color: "#16241d", fontSize: 11.5, fontWeight: "800" },
  fab: {
    position: "absolute",
    right: 18,
    bottom: 18,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.greenBright,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
});
