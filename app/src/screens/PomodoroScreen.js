import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Vibration,
  Modal,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRoute } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Circle } from "react-native-svg";
import * as SecureStore from "expo-secure-store";
import { useTheme } from "../theme";
import TimeTrackerPanel from "../components/TimeTrackerPanel";

// DIAGNÓSTICO: sonido desactivado temporalmente para aislar el crash de Android

const MODES = [
  { key: "focus", label: "Enfoque", def: 25 },
  { key: "short", label: "Descanso", def: 5 },
  { key: "long", label: "Descanso largo", def: 15 },
];

const VERDE = "#75f94c"; // botón principal (el mismo de toda la app)
const VERDE_TXT = "#06210a";

const SETTINGS_KEY = "gm_pomodoro_settings";
const NOTES_KEY = "gm_pomodoro_notes";
const COUNT_KEY = "gm_pomodoro_count";

const todayKey = () => new Date().toISOString().slice(0, 10);
const fmt = (secs) => {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};

export default function PomodoroScreen() {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const route = useRoute();

  // Permite abrir directamente un panel desde el menú (Co-working → Registro de horas).
  useEffect(() => {
    const p = route.params?.panel;
    if (p === "tracker" || p === "pomodoro") setPanel(p);
  }, [route.params?.panel, route.params?._navTs]);

  const [durations, setDurations] = useState({ focus: 25, short: 5, long: 15 });
  const [longBreakInterval, setLongBreakInterval] = useState(4);
  const [autoStartBreaks, setAutoStartBreaks] = useState(true);
  const [autoStartPomodoros, setAutoStartPomodoros] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [vibrateOn, setVibrateOn] = useState(true);
  const [panel, setPanel] = useState("pomodoro"); // pomodoro | tracker
  const [mode, setMode] = useState("focus");
  const [running, setRunning] = useState(false);
  const [remaining, setRemaining] = useState(25 * 60);
  const [notes, setNotes] = useState([]);
  const [noteText, setNoteText] = useState("");
  const [completed, setCompleted] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const targetRef = useRef(null);
  const totalSecs = durations[mode] * 60;

  // DIAGNÓSTICO: alarma stub (sin expo-audio) mientras aislamos el crash
  const alarm = { seekTo() {}, play() {} };

  // Cargar guardado
  useEffect(() => {
    (async () => {
      try {
        const [s, n, c] = await Promise.all([
          SecureStore.getItemAsync(SETTINGS_KEY),
          SecureStore.getItemAsync(NOTES_KEY),
          SecureStore.getItemAsync(COUNT_KEY),
        ]);
        if (s) {
          const d = JSON.parse(s);
          setDurations({ focus: d.focus || 25, short: d.short || 5, long: d.long || 15 });
          setRemaining((d.focus || 25) * 60);
          setLongBreakInterval(d.longBreakInterval || 4);
          setAutoStartBreaks(d.autoStartBreaks !== undefined ? d.autoStartBreaks : true);
          setAutoStartPomodoros(d.autoStartPomodoros !== undefined ? d.autoStartPomodoros : true);
          setSoundOn(d.soundOn !== undefined ? d.soundOn : true);
          setVibrateOn(d.vibrateOn !== undefined ? d.vibrateOn : true);
        }
        if (n) setNotes(JSON.parse(n));
        if (c) {
          const parsed = JSON.parse(c);
          if (parsed.date === todayKey()) setCompleted(parsed.count || 0);
        }
      } catch {
        // valores por defecto
      } finally {
        setHydrated(true);
      }
    })();
  }, []);

  // Persistir (duraciones + configuración)
  useEffect(() => {
    if (!hydrated) return;
    const payload = {
      ...durations,
      longBreakInterval,
      autoStartBreaks,
      autoStartPomodoros,
      soundOn,
      vibrateOn,
    };
    SecureStore.setItemAsync(SETTINGS_KEY, JSON.stringify(payload)).catch(() => {});
  }, [durations, longBreakInterval, autoStartBreaks, autoStartPomodoros, soundOn, vibrateOn, hydrated]);
  useEffect(() => {
    if (hydrated) SecureStore.setItemAsync(NOTES_KEY, JSON.stringify(notes)).catch(() => {});
  }, [notes, hydrated]);
  useEffect(() => {
    if (hydrated)
      SecureStore.setItemAsync(COUNT_KEY, JSON.stringify({ date: todayKey(), count: completed })).catch(
        () => {}
      );
  }, [completed, hydrated]);

  const handleComplete = useCallback(() => {
    if (soundOn) {
      try {
        alarm.seekTo(0);
        alarm.play();
      } catch {
        // audio no disponible
      }
    }
    if (vibrateOn) Vibration.vibrate([0, 400, 150, 400]);
    targetRef.current = null;
    let next;
    let autostart;
    if (mode === "focus") {
      const newCount = completed + 1;
      setCompleted(newCount);
      const interval = Math.max(1, longBreakInterval);
      next = newCount % interval === 0 ? "long" : "short";
      autostart = autoStartBreaks;
    } else {
      next = "focus";
      autostart = autoStartPomodoros;
    }
    setMode(next);
    setRemaining(durations[next] * 60);
    setRunning(autostart);
  }, [mode, completed, durations, longBreakInterval, autoStartBreaks, autoStartPomodoros, soundOn, vibrateOn, alarm]);

  // Tick por timestamp
  useEffect(() => {
    if (!running) return undefined;
    if (targetRef.current == null) targetRef.current = Date.now() + remaining * 1000;
    const id = setInterval(() => {
      const left = Math.round((targetRef.current - Date.now()) / 1000);
      if (left <= 0) {
        setRemaining(0);
        handleComplete();
      } else {
        setRemaining(left);
      }
    }, 250);
    return () => clearInterval(id);
  }, [running, handleComplete]); // eslint-disable-line react-hooks/exhaustive-deps

  const switchMode = (key) => {
    setRunning(false);
    targetRef.current = null;
    setMode(key);
    setRemaining(durations[key] * 60);
  };

  const toggleRun = () => {
    if (running) {
      targetRef.current = null;
      setRunning(false);
    } else {
      targetRef.current = Date.now() + remaining * 1000;
      setRunning(true);
    }
  };

  const reset = () => {
    setRunning(false);
    targetRef.current = null;
    setRemaining(durations[mode] * 60);
  };

  const changeDuration = (key, delta) => {
    setDurations((d) => {
      const val = Math.min(90, Math.max(1, d[key] + delta));
      const next = { ...d, [key]: val };
      if (key === mode && !running) setRemaining(val * 60);
      return next;
    });
  };

  const addNote = () => {
    const text = noteText.trim();
    if (!text) return;
    setNotes((n) => [{ id: `${Date.now()}`, text, done: false }, ...n]);
    setNoteText("");
  };
  const toggleNote = (id) =>
    setNotes((n) => n.map((it) => (it.id === id ? { ...it, done: !it.done } : it)));
  const deleteNote = (id) => setNotes((n) => n.filter((it) => it.id !== id));

  // Anillo
  const RING = 230;
  const RING_W = 3; // trazo fino
  const R = 104;
  const RC = RING / 2;
  const CIRC = 2 * Math.PI * R;
  const progress = totalSecs > 0 ? remaining / totalSecs : 0;
  const dashOffset = CIRC * (1 - progress);
  const modeLabel = MODES.find((m) => m.key === mode)?.label || "";

  return (
    <SafeAreaView style={styles.safe} edges={[]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.headerTitle}>
            {panel === "tracker" ? "Registro de horas" : "Pomodoro"}
          </Text>
          {panel === "pomodoro" ? (
            <TouchableOpacity
              style={styles.gearBtn}
              onPress={() => setSettingsOpen(true)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Ajustes del Pomodoro"
            >
              <Ionicons name="settings-outline" size={17} color={colors.text} />
            </TouchableOpacity>
          ) : null}
        </View>

        {panel === "tracker" ? <TimeTrackerPanel colors={colors} /> : null}

        <View style={panel === "tracker" ? styles.hidden : undefined}>
        {/* Modos */}
        <View style={styles.modeRow}>
          {MODES.map((m) => {
            const active = mode === m.key;
            return (
              <TouchableOpacity
                key={m.key}
                style={[styles.modeBtn, active && styles.modeBtnActive]}
                onPress={() => switchMode(m.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[styles.modeText, active && styles.modeTextActive]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {m.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Anillo + tiempo */}
        <View style={styles.ringWrap}>
          <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
            <Circle
              cx={RC}
              cy={RC}
              r={R}
              stroke={colors.cardBorder}
              strokeWidth={RING_W}
              fill="none"
            />
            <Circle
              cx={RC}
              cy={RC}
              r={R}
              stroke={colors.greenBright}
              strokeWidth={RING_W}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={CIRC}
              strokeDashoffset={dashOffset}
              transform={`rotate(-90 ${RC} ${RC})`}
            />
          </Svg>
          <Text style={styles.time}>{fmt(remaining)}</Text>
          <Text style={styles.timeLabel}>{modeLabel}</Text>
        </View>

        {/* Controles */}
        <View style={styles.controls}>
          <TouchableOpacity style={styles.primaryBtn} onPress={toggleRun} accessibilityRole="button">
            <Ionicons name={running ? "pause-outline" : "play-outline"} size={17} color={VERDE_TXT} />
            <Text style={styles.primaryText}>{running ? "Pausar" : "Iniciar"}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={reset}
            accessibilityRole="button"
            accessibilityLabel="Reiniciar el tiempo"
          >
            <Ionicons name="refresh-outline" size={18} color={colors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.iconBtn}
            onPress={handleComplete}
            accessibilityRole="button"
            accessibilityLabel="Pasar al siguiente"
          >
            <Ionicons name="play-skip-forward-outline" size={18} color={colors.text} />
          </TouchableOpacity>
        </View>

        <Text style={styles.counter}>
          Pomodoros completados hoy: <Text style={styles.counterNum}>{completed}</Text>
        </Text>

        {/* Duraciones */}
        <Text style={styles.settingsTitle}>Duración en minutos</Text>
        <View style={styles.settings}>
          {MODES.map((m) => (
            <View key={m.key} style={styles.settingField}>
              <Text style={styles.settingLabel} numberOfLines={1}>
                {m.label}
              </Text>
              <View style={styles.stepper}>
                <TouchableOpacity
                  style={styles.stepBtn}
                  onPress={() => changeDuration(m.key, -1)}
                  accessibilityRole="button"
                  accessibilityLabel={`${m.label}: un minuto menos`}
                >
                  <Ionicons name="remove" size={16} color={colors.green} />
                </TouchableOpacity>
                <Text style={styles.stepVal}>{durations[m.key]}</Text>
                <TouchableOpacity
                  style={styles.stepBtn}
                  onPress={() => changeDuration(m.key, 1)}
                  accessibilityRole="button"
                  accessibilityLabel={`${m.label}: un minuto más`}
                >
                  <Ionicons name="add" size={16} color={colors.green} />
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>

        {/* Notas */}
        <View style={styles.notesCard}>
          <Text style={styles.notesTitle}>Notas de la sesión</Text>
          <View style={styles.noteForm}>
            <TextInput
              style={styles.noteInput}
              value={noteText}
              onChangeText={setNoteText}
              placeholder="¿En qué estás trabajando?"
              placeholderTextColor={colors.muted}
              maxLength={140}
              onSubmitEditing={addNote}
              returnKeyType="done"
            />
            <TouchableOpacity
              style={[styles.addBtn, !noteText.trim() && styles.addBtnOff]}
              onPress={addNote}
              disabled={!noteText.trim()}
              accessibilityRole="button"
              accessibilityLabel="Agregar nota"
              accessibilityState={{ disabled: !noteText.trim() }}
            >
              <Ionicons name="add" size={20} color={VERDE_TXT} />
            </TouchableOpacity>
          </View>

          {notes.length === 0 ? (
            <Text style={styles.emptyNotes}>Sin notas todavía. Anotá tu objetivo del bloque.</Text>
          ) : (
            notes.map((it) => (
              <View key={it.id} style={styles.noteItem}>
                <TouchableOpacity
                  onPress={() => toggleNote(it.id)}
                  hitSlop={8}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: it.done }}
                  accessibilityLabel={it.text}
                >
                  <Ionicons
                    name={it.done ? "checkbox-outline" : "square-outline"}
                    size={19}
                    color={it.done ? colors.green : colors.muted}
                  />
                </TouchableOpacity>
                <Text style={[styles.noteTextItem, it.done && styles.noteDone]}>{it.text}</Text>
                <TouchableOpacity
                  onPress={() => deleteNote(it.id)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Quitar la nota ${it.text}`}
                >
                  <Ionicons name="close" size={16} color={colors.muted} />
                </TouchableOpacity>
              </View>
            ))
          )}
        </View>
        </View>
      </ScrollView>

      {/* Modal de ajustes */}
      <Modal visible={settingsOpen} animationType="slide" transparent onRequestClose={() => setSettingsOpen(false)}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>Ajustes</Text>
              <TouchableOpacity
                onPress={() => setSettingsOpen(false)}
                hitSlop={10}
                style={styles.sheetClose}
                accessibilityRole="button"
                accessibilityLabel="Cerrar ajustes"
              >
                <Ionicons name="close" size={17} color={colors.text} />
              </TouchableOpacity>
            </View>

            <View style={styles.settingRow}>
              <Text style={styles.settingRowLabel}>Descanso largo cada (pomodoros)</Text>
              <View style={styles.stepperInline}>
                <TouchableOpacity
                  style={styles.stepBtn}
                  onPress={() => setLongBreakInterval((v) => Math.max(1, v - 1))}
                  accessibilityRole="button"
                  accessibilityLabel="Descanso largo cada un pomodoro menos"
                >
                  <Ionicons name="remove" size={16} color={colors.green} />
                </TouchableOpacity>
                <Text style={styles.stepVal}>{longBreakInterval}</Text>
                <TouchableOpacity
                  style={styles.stepBtn}
                  onPress={() => setLongBreakInterval((v) => Math.min(12, v + 1))}
                  accessibilityRole="button"
                  accessibilityLabel="Descanso largo cada un pomodoro más"
                >
                  <Ionicons name="add" size={16} color={colors.green} />
                </TouchableOpacity>
              </View>
            </View>

            <View style={styles.settingRow}>
              <Text style={styles.settingRowLabel}>Auto-iniciar descansos</Text>
              <Switch value={autoStartBreaks} onToggle={() => setAutoStartBreaks((v) => !v)} colors={colors} />
            </View>

            <View style={styles.settingRow}>
              <Text style={styles.settingRowLabel}>Auto-iniciar pomodoros</Text>
              <Switch value={autoStartPomodoros} onToggle={() => setAutoStartPomodoros((v) => !v)} colors={colors} />
            </View>

            <View style={styles.settingRow}>
              <Text style={styles.settingRowLabel}>Sonido al terminar</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                {soundOn ? (
                  <TouchableOpacity
                    onPress={() => {
                      try {
                        alarm.seekTo(0);
                        alarm.play();
                      } catch {}
                    }}
                    hitSlop={8}
                  >
                    <Ionicons name="volume-high-outline" size={18} color={colors.green} />
                  </TouchableOpacity>
                ) : null}
                <Switch value={soundOn} onToggle={() => setSoundOn((v) => !v)} colors={colors} />
              </View>
            </View>

            <View style={styles.settingRow}>
              <Text style={styles.settingRowLabel}>Vibrar al terminar</Text>
              <Switch value={vibrateOn} onToggle={() => setVibrateOn((v) => !v)} colors={colors} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// Interruptor simple (sin dependencias)
function Switch({ value, onToggle, colors }) {
  return (
    <TouchableOpacity
      onPress={onToggle}
      activeOpacity={0.8}
      style={{
        width: 42,
        height: 24,
        borderRadius: 999,
        padding: 2,
        backgroundColor: value ? VERDE : "transparent",
        borderWidth: 1,
        borderColor: value ? VERDE : colors.cardBorder,
        alignItems: value ? "flex-end" : "flex-start",
      }}
      accessibilityRole="switch"
      accessibilityState={{ checked: !!value }}
    >
      <View
        style={{
          width: 18,
          height: 18,
          borderRadius: 999,
          backgroundColor: value ? VERDE_TXT : colors.muted,
        }}
      />
    </TouchableOpacity>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    scroll: { padding: 16, paddingTop: 2, paddingBottom: 100 },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      minHeight: 34,
      marginTop: 10,
      marginBottom: 12,
      position: "relative",
    },
    hidden: { display: "none" },
    headerTitle: { color: colors.text, fontWeight: "500", fontSize: 16 },
    gearBtn: {
      position: "absolute",
      right: 0,
      width: 34,
      height: 34,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      alignItems: "center",
      justifyContent: "center",
    },
    // Modos: un solo bloque de tres partes iguales (entra en cualquier ancho)
    modeRow: {
      flexDirection: "row",
      gap: 3,
      padding: 3,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
      marginTop: 4,
    },
    modeBtn: {
      flex: 1,
      minWidth: 0,
      height: 32,
      paddingHorizontal: 4,
      borderRadius: 7,
      alignItems: "center",
      justifyContent: "center",
    },
    modeBtnActive: { backgroundColor: VERDE },
    modeText: { color: colors.muted, fontWeight: "400", fontSize: 12.5 },
    modeTextActive: { color: VERDE_TXT, fontWeight: "500" },
    ringWrap: {
      width: 230,
      height: 230,
      alignSelf: "center",
      marginTop: 22,
      alignItems: "center",
      justifyContent: "center",
    },
    time: {
      color: colors.text,
      fontSize: 50,
      fontWeight: "400",
      letterSpacing: 1,
      fontVariant: ["tabular-nums"],
    },
    timeLabel: { color: colors.muted, fontSize: 12.5, fontWeight: "400", marginTop: 2 },
    controls: {
      flexDirection: "row",
      gap: 8,
      justifyContent: "center",
      alignItems: "center",
      marginTop: 22,
    },
    primaryBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 7,
      backgroundColor: VERDE,
      height: 44,
      minWidth: 150,
      paddingHorizontal: 22,
      borderRadius: 10,
    },
    primaryText: { color: VERDE_TXT, fontWeight: "500", fontSize: 14.5 },
    iconBtn: {
      width: 44,
      height: 44,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      alignItems: "center",
      justifyContent: "center",
    },
    counter: { textAlign: "center", color: colors.muted, marginTop: 16, fontSize: 12.5, fontWeight: "400" },
    counterNum: { color: colors.text, fontWeight: "500", fontSize: 12.5 },
    settingsTitle: { color: colors.text, fontSize: 13.5, fontWeight: "500", marginTop: 22 },
    settings: { flexDirection: "row", gap: 8, marginTop: 8 },
    settingField: { flex: 1, minWidth: 0, gap: 5 },
    settingLabel: { color: colors.muted, fontSize: 11, fontWeight: "400", textAlign: "center" },
    stepper: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 8,
      width: "100%",
    },
    stepBtn: { width: 34, height: 36, alignItems: "center", justifyContent: "center" },
    stepVal: { color: colors.text, fontWeight: "500", fontSize: 14, fontVariant: ["tabular-nums"] },
    notesCard: {
      marginTop: 22,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 12,
      padding: 12,
    },
    notesTitle: { color: colors.text, fontSize: 14.5, fontWeight: "500", marginBottom: 10 },
    noteForm: { flexDirection: "row", gap: 8, marginBottom: 6 },
    noteInput: {
      flex: 1,
      minWidth: 0,
      height: 40,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 0,
      color: colors.text,
      fontSize: 14,
      fontWeight: "400",
    },
    addBtn: {
      width: 40,
      height: 40,
      borderRadius: 8,
      backgroundColor: VERDE,
      alignItems: "center",
      justifyContent: "center",
    },
    addBtnOff: { opacity: 0.4 },
    emptyNotes: { color: colors.muted, fontSize: 12.5, fontWeight: "400", textAlign: "center", paddingVertical: 12 },
    // Notas: filas separadas por una línea, sin tarjetas sueltas
    noteItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 10,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
    },
    noteTextItem: { flex: 1, color: colors.text, fontSize: 13.5, fontWeight: "400" },
    noteDone: { textDecorationLine: "line-through", color: colors.muted },

    // Ajustes
    overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
    sheet: {
      backgroundColor: colors.bg,
      borderTopLeftRadius: 14,
      borderTopRightRadius: 14,
      borderTopWidth: 1,
      borderColor: colors.cardBorder,
      paddingHorizontal: 16,
      paddingTop: 6,
      paddingBottom: 30,
    },
    sheetHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 10,
    },
    sheetTitle: { color: colors.text, fontSize: 16, fontWeight: "500" },
    sheetClose: {
      width: 34,
      height: 34,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      alignItems: "center",
      justifyContent: "center",
    },
    settingRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      minHeight: 50,
      paddingVertical: 8,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
    },
    settingRowLabel: { color: colors.text, fontSize: 13.5, fontWeight: "400", flex: 1 },
    stepperInline: {
      flexDirection: "row",
      alignItems: "center",
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 8,
    },
  });
