import React, { useEffect, useRef, useState } from "react";
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Platform,
  KeyboardAvoidingView,
} from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { taskService } from "../api";
import { useTheme } from "../theme";
import ColorPickerModal from "./ColorPickerModal";
import {
  DEFAULT_PRIORIDADES,
  PRIORIDAD_COLORES,
  colorDeTarea,
} from "../utils/prioridades";
import { MINUTOS_RAPIDOS, avisoPropio, limpiarMinutos, textoAviso } from "../utils/avisos";
import { loadNotifSettings } from "../utils/notifSettings";

const MOMENTOS = [
  { value: "Mañana", label: "Mañana", icon: "sunny-outline" },
  { value: "Tarde", label: "Tarde", icon: "partly-sunny-outline" },
  { value: "Noche", label: "Noche", icon: "moon-outline" },
  { value: "", label: "Indiferente", icon: "remove-outline" },
];

const DAYS = ["D", "L", "M", "MI", "J", "V", "S"];

const pad = (n) => String(n).padStart(2, "0");
const toYMD = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export default function TaskFormModal({
  visible,
  defaultDate,
  editTask = null,
  prefillMeta = "",
  link = null,
  onClose,
  onSaved,
  // Avisa a la pantalla cuando cambia la lista de prioridades (para pintar los chips)
  onPrioridadesChange,
}) {
  const { colors, isDark } = useTheme();
  const styles = makeStyles(colors);
  const [meta, setMeta] = useState("");
  const [fecha, setFecha] = useState(defaultDate || new Date());
  const [showDate, setShowDate] = useState(false);
  const [momento, setMomento] = useState("");
  const [useExact, setUseExact] = useState(false);
  const [exactTime, setExactTime] = useState(new Date());
  const [showTime, setShowTime] = useState(false);
  // Aviso propio de la tarea: null = por defecto, -1 = sin aviso, 0+ = minutos antes
  const [aviso, setAviso] = useState(null);
  const [avisoOtro, setAvisoOtro] = useState(false);
  const [avisoTexto, setAvisoTexto] = useState("");
  const [avisoGeneral, setAvisoGeneral] = useState(null); // config del teléfono
  const [urgencia, setUrgencia] = useState("importante");
  const [esRecurrente, setEsRecurrente] = useState(false);
  const [dias, setDias] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // Prioridades del usuario (nombre + color) y mini-editor para crear/editar una
  const [prioridades, setPrioridades] = useState(DEFAULT_PRIORIDADES);
  // null = cerrado; { original: nombre|null, nombre, color }
  const [prioridadEditor, setPrioridadEditor] = useState(null);
  const [prioridadError, setPrioridadError] = useState("");
  const [prioridadSaving, setPrioridadSaving] = useState(false);
  // Selector libre de color para la prioridad + scroll para que el editor no quede bajo el teclado
  const [prioridadPickerOpen, setPrioridadPickerOpen] = useState(false);
  const scrollRef = useRef(null);
  const editorY = useRef(0);
  const PRIORIDAD_BASE = PRIORIDAD_COLORES.slice(0, 5);

  // Tilde oscura sobre colores claros, blanca sobre oscuros
  const checkColorFor = (hex) => {
    const m = /^#([0-9a-f]{6})$/i.exec(hex || "");
    if (!m) return "#16241d";
    const n = parseInt(m[1], 16);
    const lum = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
    return lum > 150 ? "#16241d" : "#ffffff";
  };

  useEffect(() => {
    if (!visible) return;
    let activo = true;
    taskService
      .getPrioridades()
      .then(({ data }) => {
        if (activo && Array.isArray(data?.prioridades) && data.prioridades.length) {
          setPrioridades(data.prioridades);
        }
      })
      .catch(() => {});
    return () => {
      activo = false;
    };
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    setPrioridadEditor(null);
    setPrioridadError("");
    if (editTask) {
      // Precargar para edición
      setMeta(editTask.meta || "");
      setFecha(new Date(`${String(editTask.fecha).slice(0, 10)}T12:00:00`));
      const horario = editTask.horario || "";
      if (/^\d{1,2}:\d{2}$/.test(horario)) {
        const [h, m] = horario.split(":").map(Number);
        const t = new Date();
        t.setHours(h, m, 0, 0);
        setExactTime(t);
        setUseExact(true);
        setMomento("");
      } else {
        setMomento(horario);
        setUseExact(false);
        setExactTime(new Date());
      }
      const propio = avisoPropio(editTask);
      setAviso(propio);
      setAvisoOtro(propio !== null && propio >= 0 && !MINUTOS_RAPIDOS.includes(propio));
      setAvisoTexto(propio !== null && propio >= 0 ? String(propio) : "");
      setUrgencia(editTask.urgencia || "importante");
      setEsRecurrente(Boolean(editTask.esRecurrente));
      setDias(Array.isArray(editTask.diasRepeticion) ? editTask.diasRepeticion : []);
    } else {
      setMeta(prefillMeta || "");
      setFecha(defaultDate || new Date());
      setMomento("");
      setUseExact(false);
      setExactTime(new Date());
      setAviso(null);
      setAvisoOtro(false);
      setAvisoTexto("");
      setUrgencia("importante");
      setEsRecurrente(false);
      setDias([]);
    }
    loadNotifSettings().then(setAvisoGeneral).catch(() => {});
    setError("");
    setSaving(false);
  }, [visible, defaultDate, editTask, prefillMeta]);

  // Tarea nueva: que la prioridad elegida exista en la lista del usuario
  useEffect(() => {
    if (!visible || editTask) return;
    const existe = prioridades.some(
      (p) => p.nombre.toLowerCase() === String(urgencia).toLowerCase()
    );
    if (!existe && prioridades.length) setUrgencia(prioridades[0].nombre);
  }, [visible, editTask, prioridades, urgencia]);

  const toggleDay = (d) =>
    setDias((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));

  useEffect(() => {
    if (!prioridadEditor) return;
    // Espera a que aparezca el teclado y deja el editor a la vista
    const t = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: Math.max(editorY.current - 24, 0), animated: true });
    }, 350);
    return () => clearTimeout(t);
  }, [prioridadEditor?.original, prioridadEditor !== null]);

  const guardarPrioridades = async (lista, nombreElegido, cambio) => {
    setPrioridadSaving(true);
    try {
      const { data } = await taskService.savePrioridades(lista, cambio);
      const nuevas =
        Array.isArray(data?.prioridades) && data.prioridades.length ? data.prioridades : lista;
      setPrioridades(nuevas);
      onPrioridadesChange?.(nuevas, cambio);
      if (nombreElegido !== undefined) setUrgencia(nombreElegido);
      setPrioridadEditor(null);
    } catch (err) {
      setPrioridadError(err?.response?.data?.message || "No se pudo guardar la prioridad.");
    } finally {
      setPrioridadSaving(false);
    }
  };

  const confirmarPrioridad = () => {
    if (!prioridadEditor) return;
    const nombre = prioridadEditor.nombre.trim();
    if (!nombre) {
      setPrioridadError("Escribí un nombre.");
      return;
    }
    const repetida = prioridades.some(
      (p) =>
        p.nombre.toLowerCase() === nombre.toLowerCase() && p.nombre !== prioridadEditor.original
    );
    if (repetida) {
      setPrioridadError("Ya existe una prioridad con ese nombre.");
      return;
    }
    const lista = prioridadEditor.original
      ? prioridades.map((p) =>
          p.nombre === prioridadEditor.original ? { nombre, color: prioridadEditor.color } : p
        )
      : [...prioridades, { nombre, color: prioridadEditor.color }];
    const original = prioridadEditor.original;
    guardarPrioridades(
      lista,
      nombre,
      original ? { de: original, nombre, color: prioridadEditor.color } : undefined
    );
  };

  const eliminarPrioridad = () => {
    if (!prioridadEditor?.original) return;
    if (prioridades.length <= 1) {
      setPrioridadError("Tiene que quedar al menos una prioridad.");
      return;
    }
    const lista = prioridades.filter((p) => p.nombre !== prioridadEditor.original);
    guardarPrioridades(lista, urgencia === prioridadEditor.original ? lista[0].nombre : undefined);
  };

  const handleSave = async () => {
    setError("");
    if (!meta.trim()) {
      setError("Escribí la tarea.");
      return;
    }
    setSaving(true);
    try {
      const horario = useExact
        ? `${pad(exactTime.getHours())}:${pad(exactTime.getMinutes())}`
        : momento;
      const payload = {
        meta: meta.trim(),
        tipo: "task",
        fecha: toYMD(fecha),
        horario,
        // El aviso propio solo tiene sentido con hora exacta
        avisoMinutos: useExact ? (avisoOtro ? limpiarMinutos(avisoTexto) : aviso) : null,
        urgencia,
        // Se guarda el color de la prioridad (también lo usan los widgets)
        color: colorDeTarea(prioridades, { urgencia, color: editTask?.color }),
        esRecurrente,
        diasRepeticion: esRecurrente ? dias : [],
      };
      if (editTask) {
        await taskService.update(editTask._id, payload);
      } else {
        const linkFields =
          link && link.metaId ? { metaId: link.metaId, hitoIndex: link.hitoIndex } : {};
        await taskService.create({ ...payload, contenido: "", ...linkFields });
      }
      onSaved?.();
      onClose?.();
    } catch (err) {
      setError(err.response?.data?.message || "No se pudo guardar la tarea.");
    } finally {
      setSaving(false);
    }
  };

  // Mientras se edita la prioridad elegida, muestra el color que se está probando
  const colorPrevia =
    prioridadEditor &&
    (prioridadEditor.original || "").toLowerCase() === urgencia.toLowerCase()
      ? prioridadEditor.color
      : colorDeTarea(prioridades, { urgencia, color: editTask?.color });

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>{editTask ? "Editar tarea" : "Nueva tarea"}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={10}>
              <Ionicons name="close" size={24} color={colors.muted} />
            </TouchableOpacity>
          </View>

          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.label}>Tarea</Text>
            <TextInput
              style={styles.input}
              value={meta}
              onChangeText={setMeta}
              placeholder="Ej: Revisar pedidos"
              placeholderTextColor={colors.muted}
            />

            <Text style={styles.label}>Fecha</Text>
            <TouchableOpacity style={styles.input} onPress={() => setShowDate(true)}>
              <Text style={{ color: colors.text, fontSize: 16 }}>{toYMD(fecha)}</Text>
            </TouchableOpacity>
            {showDate && (
              <>
                <DateTimePicker
                  value={fecha}
                  mode="date"
                  display={Platform.OS === "ios" ? "inline" : "default"}
                  themeVariant={isDark ? "dark" : "light"}
                  onChange={(e, sel) => {
                    if (Platform.OS !== "ios") setShowDate(false);
                    if (sel) setFecha(sel);
                  }}
                />
                {Platform.OS === "ios" && (
                  <TouchableOpacity
                    style={styles.pickerDone}
                    onPress={() => setShowDate(false)}
                  >
                    <Text style={styles.pickerDoneText}>Listo</Text>
                  </TouchableOpacity>
                )}
              </>
            )}

            <Text style={styles.label}>Momento</Text>
            <View style={styles.wrap}>
              <TouchableOpacity
                style={[styles.chip, useExact && styles.chipActive]}
                onPress={() => {
                  setUseExact(true);
                  setShowTime(true);
                }}
              >
                <Ionicons name="time-outline" size={15} color={useExact ? colors.greenDark : colors.muted} />
                <Text style={[styles.chipText, useExact && styles.chipTextActive]}>
                  {useExact ? `${pad(exactTime.getHours())}:${pad(exactTime.getMinutes())}` : "Hora exacta"}
                </Text>
              </TouchableOpacity>

              {MOMENTOS.map((m) => {
                const active = !useExact && momento === m.value;
                return (
                  <TouchableOpacity
                    key={m.label}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => {
                      setUseExact(false);
                      setMomento(m.value);
                    }}
                  >
                    <Ionicons name={m.icon} size={15} color={active ? colors.greenDark : colors.muted} />
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{m.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {showTime && (
              <>
                <DateTimePicker
                  value={exactTime}
                  mode="time"
                  is24Hour
                  display={Platform.OS === "ios" ? "spinner" : "default"}
                  themeVariant={isDark ? "dark" : "light"}
                  onChange={(e, sel) => {
                    if (Platform.OS !== "ios") setShowTime(false);
                    if (sel) {
                      setExactTime(sel);
                      setUseExact(true);
                    }
                  }}
                />
                {Platform.OS === "ios" && (
                  <TouchableOpacity
                    style={styles.pickerDone}
                    onPress={() => setShowTime(false)}
                  >
                    <Text style={styles.pickerDoneText}>Listo</Text>
                  </TouchableOpacity>
                )}
              </>
            )}

            {useExact ? (
              <>
                <Text style={styles.label}>Avisarme</Text>
                <View style={styles.wrap}>
                  {[
                    { value: null, label: "Por defecto" },
                    { value: -1, label: "Sin aviso" },
                    ...MINUTOS_RAPIDOS.map((m) => ({ value: m, label: textoAviso(m) })),
                  ].map((op) => {
                    const active = !avisoOtro && aviso === op.value;
                    return (
                      <TouchableOpacity
                        key={String(op.value)}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => {
                          setAvisoOtro(false);
                          setAviso(op.value);
                        }}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>{op.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                  <TouchableOpacity
                    style={[styles.chip, avisoOtro && styles.chipActive]}
                    onPress={() => {
                      setAvisoOtro(true);
                      if (!avisoTexto) setAvisoTexto(aviso !== null && aviso >= 0 ? String(aviso) : "15");
                    }}
                  >
                    <Text style={[styles.chipText, avisoOtro && styles.chipTextActive]}>Otro</Text>
                  </TouchableOpacity>
                </View>
                {avisoOtro ? (
                  <View style={styles.avisoOtroRow}>
                    <TextInput
                      style={[styles.input, styles.avisoInput]}
                      value={avisoTexto}
                      onChangeText={(v) => setAvisoTexto(v.replace(/[^0-9]/g, ""))}
                      keyboardType="number-pad"
                      maxLength={5}
                      placeholder="15"
                      placeholderTextColor={colors.muted}
                      accessibilityLabel="Minutos antes"
                    />
                    <Text style={[styles.ayuda, { marginBottom: 0 }]}>minutos antes</Text>
                  </View>
                ) : null}
                <Text style={[styles.ayuda, { marginTop: 8 }]}>
                  {avisoOtro || (aviso !== null && aviso >= 0)
                    ? "Te llega una notificación con sonido."
                    : aviso === -1
                      ? "Esta tarea no te avisa."
                      : avisoGeneral?.avisarAntesTarea
                        ? `Tu aviso por defecto: ${textoAviso(avisoGeneral.minutosAntes).toLowerCase()}. Se cambia con la campana de Tareas.`
                        : "Tu aviso por defecto está apagado. Se prende con la campana de Tareas."}
                </Text>
              </>
            ) : null}

            <Text style={styles.label}>Prioridad</Text>
            <Text style={styles.ayuda}>Define el color de la tarea. Se cambia con el lápiz.</Text>
            <View style={styles.wrap}>
              {prioridades.map((p) => {
                const active = (urgencia || "").toLowerCase() === p.nombre.toLowerCase();
                return (
                  <TouchableOpacity
                    key={p.nombre}
                    style={[styles.chip, active && { borderColor: p.color, backgroundColor: colors.card }]}
                    onPress={() => setUrgencia(p.nombre)}
                    onLongPress={() => {
                      setPrioridadError("");
                      setPrioridadEditor({ original: p.nombre, nombre: p.nombre, color: p.color });
                    }}
                  >
                    <View style={[styles.prioridadDot, { backgroundColor: p.color }]} />
                    <Text
                      style={[
                        styles.chipText,
                        active && { color: p.color },
                        { textTransform: "capitalize" },
                      ]}
                    >
                      {p.nombre}
                    </Text>
                    <TouchableOpacity
                      hitSlop={6}
                      onPress={() => {
                        setPrioridadError("");
                        setPrioridadEditor({ original: p.nombre, nombre: p.nombre, color: p.color });
                      }}
                      accessibilityLabel={`Editar prioridad ${p.nombre}`}
                    >
                      <Ionicons name="pencil" size={11} color={colors.muted} />
                    </TouchableOpacity>
                  </TouchableOpacity>
                );
              })}
              <TouchableOpacity
                style={[styles.chip, styles.prioridadNueva]}
                onPress={() => {
                  setPrioridadError("");
                  setPrioridadEditor({ original: null, nombre: "", color: PRIORIDAD_COLORES[0] });
                }}
              >
                <Ionicons name="add" size={14} color={colors.muted} />
                <Text style={styles.chipText}>Nueva prioridad</Text>
              </TouchableOpacity>
            </View>

            {prioridadEditor ? (
              <View
                style={styles.prioridadEditor}
                onLayout={(e) => {
                  editorY.current = e.nativeEvent.layout.y;
                }}
              >
                <TextInput
                  style={styles.input}
                  value={prioridadEditor.nombre}
                  onChangeText={(t) => setPrioridadEditor((prev) => ({ ...prev, nombre: t }))}
                  placeholder="Nombre de la prioridad"
                  placeholderTextColor={colors.muted}
                  maxLength={30}
                  autoFocus
                  returnKeyType="done"
                  onSubmitEditing={confirmarPrioridad}
                />
                <Text style={[styles.ayuda, { marginTop: 10, marginBottom: 0 }]}>
                  Color de todas las tareas con esta prioridad
                </Text>
                {/* 5 principales + el elegido a mano + "+" */}
                <View style={[styles.colorRow, { flexWrap: "wrap", marginTop: 10 }]}>
                  {(PRIORIDAD_BASE.includes(prioridadEditor.color)
                    ? PRIORIDAD_BASE
                    : [...PRIORIDAD_BASE, prioridadEditor.color]
                  ).map((c) => {
                    const active = prioridadEditor.color === c;
                    return (
                      <TouchableOpacity
                        key={c}
                        style={[styles.prioridadColor, { backgroundColor: c }, active && styles.colorDotActive]}
                        onPress={() => setPrioridadEditor((prev) => ({ ...prev, color: c }))}
                      >
                        {active ? <Ionicons name="checkmark" size={14} color={checkColorFor(c)} /> : null}
                      </TouchableOpacity>
                    );
                  })}
                  <TouchableOpacity
                    style={[styles.colorMore, { width: 30, height: 30, borderRadius: 10 }]}
                    onPress={() => setPrioridadPickerOpen(true)}
                    accessibilityLabel="Elegir otro color"
                  >
                    <Ionicons name="add" size={16} color={colors.muted} />
                  </TouchableOpacity>
                </View>
                {prioridadError ? <Text style={styles.error}>{prioridadError}</Text> : null}
                <View style={styles.prioridadAcciones}>
                  {prioridadEditor.original ? (
                    <TouchableOpacity
                      style={[styles.prioridadBtn, styles.prioridadBtnEliminar]}
                      onPress={eliminarPrioridad}
                      disabled={prioridadSaving}
                    >
                      <Ionicons name="trash-outline" size={13} color="#e5484d" />
                      <Text style={[styles.prioridadBtnText, { color: "#e5484d" }]}>Eliminar</Text>
                    </TouchableOpacity>
                  ) : null}
                  <View style={{ flex: 1 }} />
                  <TouchableOpacity
                    style={[styles.prioridadBtn, styles.prioridadBtnCancelar]}
                    onPress={() => setPrioridadEditor(null)}
                    disabled={prioridadSaving}
                  >
                    <Text style={[styles.prioridadBtnText, { color: colors.muted }]}>Cancelar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.prioridadBtn}
                    onPress={confirmarPrioridad}
                    disabled={prioridadSaving}
                  >
                    {prioridadSaving ? (
                      <ActivityIndicator size="small" color={colors.greenDark} />
                    ) : (
                      <Text style={[styles.prioridadBtnText, { color: colors.greenDark }]}>
                        {prioridadEditor.original ? "Guardar cambios" : "Crear prioridad"}
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            <Text style={styles.label}>Así se va a ver</Text>
            <View style={[styles.vistaPrevia, { backgroundColor: colorPrevia }]}>
              <Text style={styles.vistaPreviaTitulo} numberOfLines={1}>
                {meta.trim() || "Tu tarea"}
              </Text>
              <View style={styles.vistaPreviaChip}>
                <Text style={styles.vistaPreviaChipText}>
                  {urgencia.charAt(0).toUpperCase() + urgencia.slice(1)}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.repeatRow}
              onPress={() => setEsRecurrente((v) => !v)}
            >
              <View style={[styles.repeatCircle, esRecurrente && styles.repeatCircleOn]}>
                {esRecurrente ? (
                  <Ionicons name="checkmark" size={14} color="#fff" />
                ) : null}
              </View>
              <Text style={styles.repeatText}>Repetir tarea</Text>
            </TouchableOpacity>

            {esRecurrente && (
              <View style={[styles.wrap, { marginTop: 12 }]}>
                {DAYS.map((d) => (
                  <TouchableOpacity
                    key={d}
                    style={[styles.dayChip, dias.includes(d) && styles.chipActive]}
                    onPress={() => toggleDay(d)}
                  >
                    <Text style={[styles.chipText, dias.includes(d) && styles.chipTextActive]}>{d}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <TouchableOpacity
              style={[styles.saveBtn, saving && { opacity: 0.6 }]}
              onPress={handleSave}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.saveText}>{editTask ? "Guardar cambios" : "Crear tarea"}</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>

      <ColorPickerModal
        visible={prioridadPickerOpen}
        initialColor={prioridadEditor?.color || PRIORIDAD_BASE[0]}
        onClose={() => setPrioridadPickerOpen(false)}
        onSelect={(hex) => setPrioridadEditor((prev) => (prev ? { ...prev, color: hex } : prev))}
      />
    </Modal>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(11,20,15,0.4)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: "92%",
    paddingTop: 8,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  title: { color: colors.text, fontSize: 20, fontWeight: "800" },
  body: { paddingHorizontal: 20, paddingBottom: 40 },
  label: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 16,
    marginBottom: 8,
  },
  input: {
    backgroundColor: colors.card,
    borderColor: colors.cardBorder,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    color: colors.text,
    fontSize: 16,
  },
  // Botón "Listo" para cerrar el date/time picker en iOS (si no, queda abierto).
  pickerDone: {
    alignSelf: "flex-end",
    marginTop: 6,
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 999,
    backgroundColor: colors.greenBright,
  },
  pickerDoneText: { color: "#06210a", fontSize: 14, fontWeight: "800" },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  avisoOtroRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 },
  avisoInput: { minWidth: 80, textAlign: "center", paddingVertical: 9 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.card,
  },
  dayChip: {
    width: 42,
    alignItems: "center",
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.card,
  },
  chipActive: { backgroundColor: colors.greenSoft, borderColor: colors.greenBorder },
  chipText: { color: colors.muted, fontWeight: "700", fontSize: 13 },
  chipTextActive: { color: colors.greenDark },
  colorRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  colorDotActive: { borderWidth: 2.5, borderColor: colors.greenBright, transform: [{ scale: 1.06 }] },
  // Prioridades personalizadas
  prioridadDot: { width: 9, height: 9, borderRadius: 999 },
  prioridadNueva: { borderStyle: "dashed" },
  prioridadEditor: {
    marginTop: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.greenBorder,
    backgroundColor: colors.card,
  },
  prioridadColor: { width: 30, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  prioridadAcciones: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  prioridadBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.greenBorder,
  },
  prioridadBtnCancelar: { borderColor: colors.cardBorder },
  prioridadBtnEliminar: { borderColor: "#e5484d" },
  prioridadBtnText: { fontSize: 12, fontWeight: "800" },
  colorMore: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: colors.cardBorder,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  ayuda: { color: colors.muted, fontSize: 12, marginBottom: 8 },
  vistaPrevia: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  vistaPreviaTitulo: { flex: 1, color: "#16241d", fontSize: 15, fontWeight: "700" },
  vistaPreviaChip: {
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
    backgroundColor: "rgba(0,0,0,0.12)",
  },
  vistaPreviaChipText: { color: "#16241d", fontSize: 11, fontWeight: "700" },
  repeatRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 18 },
  repeatText: { color: colors.text, fontSize: 15, fontWeight: "700" },
  // Check redondo (círculo verde vacío que se llena al marcar), como en la web.
  repeatCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.greenBright,
    alignItems: "center",
    justifyContent: "center",
  },
  repeatCircleOn: {
    backgroundColor: colors.greenBright,
    borderColor: colors.greenBright,
  },
  error: { color: colors.red, marginTop: 12 },
  saveBtn: {
    marginTop: 22,
    backgroundColor: colors.greenBright,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: "center",
  },
  saveText: { color: "#fff", fontSize: 16, fontWeight: "800" },
});
