import React, { useEffect, useMemo, useState } from "react";
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Switch,
  Platform,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Notifications from "expo-notifications";
import { taskService } from "../api";
import { useTheme } from "../theme";
import { loadNotifSettings, saveNotifSettings } from "../utils/notifSettings";
import { syncTaskReminders } from "../utils/taskReminders";
import { MINUTOS_RAPIDOS, limpiarMinutos, textoAviso } from "../utils/avisos";

// Config de avisos de tareas de este teléfono (se abre desde la campana de
// Tareas y desde Ajustes). Cada cambio se guarda y reprograma los avisos.
export default function AvisosTareasSheet({ visible, onClose, tasks = null, onChange }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [avisar, setAvisar] = useState(false);
  const [minutos, setMinutos] = useState(10);
  const [otro, setOtro] = useState(false);
  const [otroTexto, setOtroTexto] = useState("");
  const [sinPermiso, setSinPermiso] = useState(false);

  useEffect(() => {
    if (!visible) return undefined;
    let vivo = true;
    loadNotifSettings().then((s) => {
      if (!vivo) return;
      const m = limpiarMinutos(s.minutosAntes ?? 10);
      setAvisar(!!s.avisarAntesTarea);
      setMinutos(m);
      setOtro(!MINUTOS_RAPIDOS.includes(m));
      setOtroTexto(String(m));
    });
    Notifications.getPermissionsAsync()
      .then((p) => {
        if (vivo) setSinPermiso(p.status === "denied");
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [visible]);

  // Guarda la config y reprograma los avisos con las tareas actuales.
  const persistir = async (next) => {
    const settings = { avisarAntesTarea: next.avisar, minutosAntes: next.minutos };
    await saveNotifSettings(settings);
    onChange?.(settings);
    try {
      let lista = tasks;
      if (!Array.isArray(lista)) {
        const res = await taskService.getAll({ tipo: "task" });
        lista = Array.isArray(res.data) ? res.data : [];
      }
      await syncTaskReminders(lista, settings);
      const permiso = await Notifications.getPermissionsAsync();
      setSinPermiso(permiso.status === "denied");
    } catch {
      // si falla el reprogramado, la config igual quedó guardada
    }
  };

  const alPrender = (val) => {
    setAvisar(val);
    persistir({ avisar: val, minutos });
  };

  const elegirMinutos = (m) => {
    Keyboard.dismiss();
    setOtro(false);
    setMinutos(m);
    setOtroTexto(String(m));
    persistir({ avisar, minutos: m });
  };

  const confirmarOtro = () => {
    const m = limpiarMinutos(otroTexto);
    setOtroTexto(String(m));
    if (m !== minutos) {
      setMinutos(m);
      persistir({ avisar, minutos: m });
    }
  };

  const cerrar = () => {
    Keyboard.dismiss();
    if (otro) confirmarOtro();
    onClose?.();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={cerrar}>
      {/* La hoja sube con el teclado para que el campo no quede tapado. */}
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Avisos de tareas</Text>
            <TouchableOpacity onPress={cerrar} hitSlop={10} accessibilityLabel="Cerrar">
              <Ionicons name="close" size={22} color={colors.muted} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <View style={styles.row}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={styles.rowLabel}>Avisarme de las tareas con hora</Text>
                <Text style={styles.desc}>
                  Te llega una notificación con sonido en el horario que elijas.
                </Text>
              </View>
              <Switch
                value={avisar}
                onValueChange={alPrender}
                trackColor={{ false: "#aab2b8", true: "#3bcb23" }}
                thumbColor="#ffffff"
                ios_backgroundColor="#aab2b8"
              />
            </View>

            {avisar ? (
              <>
                <Text style={styles.label}>Cuándo</Text>
                <View style={styles.wrap}>
                  {MINUTOS_RAPIDOS.map((m) => {
                    const activo = !otro && minutos === m;
                    return (
                      <TouchableOpacity
                        key={m}
                        style={[styles.chip, activo && styles.chipActive]}
                        onPress={() => elegirMinutos(m)}
                      >
                        <Text style={[styles.chipText, activo && styles.chipTextActive]}>
                          {textoAviso(m)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                  <TouchableOpacity
                    style={[styles.chip, otro && styles.chipActive]}
                    onPress={() => setOtro(true)}
                  >
                    <Text style={[styles.chipText, otro && styles.chipTextActive]}>Otro</Text>
                  </TouchableOpacity>
                </View>

                {otro ? (
                  <View style={styles.otroRow}>
                    <TextInput
                      style={styles.input}
                      value={otroTexto}
                      onChangeText={(v) => setOtroTexto(v.replace(/[^0-9]/g, ""))}
                      onBlur={confirmarOtro}
                      keyboardType="number-pad"
                      maxLength={5}
                      placeholder="15"
                      placeholderTextColor={colors.muted}
                      returnKeyType="done"
                      accessibilityLabel="Minutos antes"
                    />
                    <Text style={styles.desc}>minutos antes</Text>
                  </View>
                ) : null}

                <Text style={styles.nota}>
                  Es el aviso por defecto. En cada tarea podés elegir otro.
                </Text>
              </>
            ) : (
              <Text style={styles.nota}>
                Con esto apagado solo te avisan las tareas a las que les elegiste un aviso propio.
              </Text>
            )}

            {sinPermiso ? (
              <View style={styles.permiso}>
                <Text style={styles.permisoText}>
                  Growth no tiene permiso para mandarte notificaciones.
                </Text>
                <TouchableOpacity onPress={() => Linking.openSettings().catch(() => {})}>
                  <Text style={styles.permisoLink}>Abrir ajustes del teléfono</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <TouchableOpacity style={styles.listo} onPress={cerrar}>
              <Text style={styles.listoText}>Listo</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    overlay: { flex: 1, backgroundColor: "rgba(11,20,15,0.4)", justifyContent: "flex-end" },
    sheet: {
      backgroundColor: colors.bg,
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
      maxHeight: "92%",
      paddingTop: 6,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 18,
      paddingVertical: 14,
    },
    title: { color: colors.text, fontSize: 17, fontWeight: "400" },
    body: { paddingHorizontal: 18, paddingBottom: 34 },
    row: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.cardBorder,
    },
    rowLabel: { color: colors.text, fontSize: 15, fontWeight: "400" },
    desc: { color: colors.muted, fontSize: 13, fontWeight: "400", marginTop: 3, lineHeight: 18 },
    label: { color: colors.muted, fontSize: 13, fontWeight: "400", marginTop: 16, marginBottom: 8 },
    wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: {
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    chipActive: { backgroundColor: "#75f94c", borderColor: "#75f94c" },
    chipText: { color: colors.muted, fontSize: 13, fontWeight: "400" },
    chipTextActive: { color: "#06210a" },
    otroRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 },
    input: {
      minWidth: 76,
      textAlign: "center",
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
      color: colors.text,
      fontSize: 16,
      fontWeight: "400",
    },
    nota: { color: colors.muted, fontSize: 12.5, fontWeight: "400", marginTop: 12, lineHeight: 18 },
    permiso: {
      marginTop: 16,
      padding: 12,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: "#e03625",
      gap: 6,
    },
    permisoText: { color: colors.text, fontSize: 13, fontWeight: "400", lineHeight: 18 },
    permisoLink: { color: colors.text, fontSize: 13, fontWeight: "500", textDecorationLine: "underline" },
    listo: {
      alignSelf: "flex-end",
      marginTop: 20,
      paddingVertical: 9,
      paddingHorizontal: 20,
      borderRadius: 8,
      backgroundColor: "#75f94c",
    },
    listoText: { color: "#06210a", fontSize: 14, fontWeight: "500" },
  });
