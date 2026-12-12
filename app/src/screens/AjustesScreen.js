import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Modal,
  Switch,
  ActivityIndicator,
  Alert,
  Linking,
  KeyboardAvoidingView,
  Platform,
  Animated,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { authService, googleService, fiscalService } from "../api";
import { APP_VERSION, ARCA_HABILITADO, GOOGLE_CALENDAR_HABILITADO } from "../config";
import { useTheme } from "../theme";
import { useAuth } from "../auth/AuthContext";
import AvisosTareasSheet from "../components/AvisosTareasSheet";
import { DONACIONES } from "../utils/donaciones";
import { guardarAtajo, leerAtajo } from "../utils/lobbyPrefs";
import * as Clipboard from "expo-clipboard";

export default function AjustesScreen({ navigation }) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const insets = useSafeAreaInsets();
  const { logout } = useAuth();
  const [section, setSection] = useState(null);
  // Atajo "Seguí donde lo dejaste" de la pantalla de bienvenida (se guarda en el teléfono)
  const [atajo, setAtajo] = useState(false);
  useEffect(() => {
    leerAtajo().then(setAtajo);
  }, []);
  const cambiarAtajo = (activo) => {
    setAtajo(activo);
    guardarAtajo(activo);
  };

  const confirmLogout = () => {
    Alert.alert("Cerrar sesión", "¿Querés salir de tu cuenta?", [
      { text: "Cancelar", style: "cancel" },
      { text: "Salir", style: "destructive", onPress: () => logout() },
    ]);
  };

  const confirmDeleteAccount = () => {
    Alert.alert(
      "Eliminar cuenta",
      "Se borrarán tu cuenta y todos tus datos (movimientos, tareas, notas y los grupos que creaste) de forma permanente. Esta acción no se puede deshacer.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Eliminar mi cuenta",
          style: "destructive",
          onPress: async () => {
            try {
              await authService.deleteAccount();
              Alert.alert("Cuenta eliminada", "Tu cuenta y tus datos fueron eliminados.");
              logout();
            } catch {
              Alert.alert("Error", "No se pudo eliminar la cuenta. Probá de nuevo.");
            }
          },
        },
      ]
    );
  };

  const recoverPassword = async () => {
    try {
      const res = await authService.getProfile();
      const email = res.data?.email;
      if (!email) throw new Error("no email");
      await authService.forgotPassword({ email });
      Alert.alert("Email enviado", `Te enviamos un enlace a ${email} para restablecer tu contraseña.`);
    } catch {
      Alert.alert("Error", "No se pudo enviar el email de recuperación. Probá de nuevo.");
    }
  };

  // Qué grupo está desplegado (uno a la vez).
  const [abierto, setAbierto] = useState(null);

  // La lista de Ajustes: una fila por sección. Las que tienen `items` se
  // despliegan ahí mismo; las que tienen `action` abren su hoja.
  const SECCIONES = [
    {
      key: "cuenta",
      label: "Cuenta",
      icon: "person-outline",
      items: [
        {
          key: "password",
          label: "Cambiar contraseña",
          desc: "Actualizá tu clave de acceso.",
          icon: "lock-closed-outline",
          action: () => setSection("password"),
        },
        {
          key: "recover",
          label: "Recuperar contraseña",
          desc: "Te enviamos un email para restablecerla.",
          icon: "key-outline",
          action: recoverPassword,
        },
      ],
    },
    {
      key: "notificaciones",
      label: "Notificaciones",
      icon: "notifications-outline",
      action: () => setSection("notificaciones"),
    },
    {
      key: "inicio",
      label: "Pantalla de inicio",
      icon: "phone-portrait-outline",
      items: [
        {
          key: "atajo",
          label: "Atajo a tu última sección",
          desc: "Al abrir la app, una tarjeta para seguir donde lo dejaste.",
          icon: "flash-outline",
          toggle: true,
        },
      ],
    },
    {
      key: "integraciones",
      label: "Integraciones",
      icon: "link-outline",
      action: () => setSection("integraciones"),
    },
    {
      key: "facturacion",
      label: "Facturación (ARCA)",
      icon: "receipt-outline",
      action: () => setSection("facturacion"),
    },
    {
      key: "ayuda",
      label: "Ayuda y legal",
      icon: "help-buoy-outline",
      items: [
        {
          key: "soporte",
          label: "Ayuda y soporte",
          desc: "Escribinos por email y te respondemos.",
          icon: "mail-outline",
          action: () => Linking.openURL("mailto:soporte@growthmanager.app?subject=Soporte%20Growth%20Manager"),
        },
        {
          key: "privacy",
          label: "Política de privacidad",
          desc: "Qué datos guardamos y para qué.",
          icon: "shield-checkmark-outline",
          action: () => Linking.openURL("https://www.growthmanager.app/privacidad.html"),
        },
        {
          key: "terms",
          label: "Términos y condiciones",
          desc: "Las reglas de uso de Growth.",
          icon: "document-text-outline",
          action: () => Linking.openURL("https://www.growthmanager.app/terminos.html"),
        },
        {
          key: "review",
          label: "Calificar la app",
          desc: "Dejanos tu reseña en App Store.",
          icon: "star-outline",
          action: () => Linking.openURL("https://apps.apple.com/app/id6781464707?action=write-review"),
        },
      ],
    },
    {
      key: "donaciones",
      label: "Apoyar Growth",
      icon: "heart-outline",
      action: () => setSection("donaciones"),
    },
  ];

  return (
    <View style={[styles.safe, { paddingBottom: insets.bottom }]}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          hitSlop={10}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Volver"
        >
          <Ionicons name="chevron-back" size={18} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Ajustes</Text>
        <View style={{ width: 34 }} />
      </View>

      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: 30 }}>
        {SECCIONES.map((sec) => {
          const desplegable = !!sec.items;
          const estaAbierto = abierto === sec.key;
          return (
            <View key={sec.key}>
              <TouchableOpacity
                style={styles.row}
                activeOpacity={0.7}
                onPress={() => (desplegable ? setAbierto(estaAbierto ? null : sec.key) : sec.action())}
                accessibilityRole="button"
                accessibilityLabel={sec.label}
                accessibilityState={desplegable ? { expanded: estaAbierto } : undefined}
              >
                <Ionicons name={sec.icon} size={19} color={colors.text} />
                <Text style={styles.rowLabel}>{sec.label}</Text>
                <Ionicons
                  name={estaAbierto ? "chevron-down" : "chevron-forward"}
                  size={15}
                  color={colors.text}
                />
              </TouchableOpacity>

              {desplegable && estaAbierto ? (
                <View style={styles.subBlock}>
                  {sec.items.map((it, i) => {
                    const cuerpo = (
                      <>
                        <Ionicons name={it.icon} size={18} color={colors.text} style={styles.subIcon} />
                        <View style={[styles.subBody, i < sec.items.length - 1 && styles.subBorder]}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.subLabel}>{it.label}</Text>
                            <Text style={styles.subDesc}>{it.desc}</Text>
                          </View>
                          {it.toggle ? (
                            <Switch
                              value={atajo}
                              onValueChange={cambiarAtajo}
                              trackColor={{ true: "#75f94c" }}
                              accessibilityLabel={it.label}
                            />
                          ) : (
                            <Ionicons name="chevron-forward" size={14} color={colors.muted} />
                          )}
                        </View>
                      </>
                    );
                    return it.toggle ? (
                      <View key={it.key} style={styles.subRow}>
                        {cuerpo}
                      </View>
                    ) : (
                      <TouchableOpacity
                        key={it.key}
                        style={styles.subRow}
                        activeOpacity={0.7}
                        onPress={it.action}
                        accessibilityRole="button"
                        accessibilityLabel={it.label}
                      >
                        {cuerpo}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ) : null}
            </View>
          );
        })}

        <View style={styles.divider} />

        <TouchableOpacity
          style={styles.row}
          activeOpacity={0.7}
          onPress={confirmLogout}
          accessibilityRole="button"
          accessibilityLabel="Cerrar sesión"
        >
          <Ionicons name="log-out-outline" size={19} color="#E03625" />
          <Text style={[styles.rowLabel, { color: "#E03625" }]}>Cerrar sesión</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.deleteBtn}
          onPress={confirmDeleteAccount}
          accessibilityRole="button"
          accessibilityLabel="Eliminar cuenta"
        >
          <Ionicons name="trash-outline" size={14} color={colors.muted} />
          <Text style={styles.deleteText}>Eliminar cuenta</Text>
        </TouchableOpacity>

        <Text style={styles.version}>Growth Manager · versión {APP_VERSION}</Text>
      </ScrollView>

      <PasswordModal visible={section === "password"} onClose={() => setSection(null)} colors={colors} styles={styles} />
      <AvisosTareasSheet visible={section === "notificaciones"} onClose={() => setSection(null)} />
      <DonacionesModal visible={section === "donaciones"} onClose={() => setSection(null)} colors={colors} styles={styles} />
      <IntegracionesModal visible={section === "integraciones"} onClose={() => setSection(null)} colors={colors} styles={styles} />
      <FiscalModal visible={section === "facturacion"} onClose={() => setSection(null)} colors={colors} styles={styles} />
    </View>
  );
}

/* ---------- Facturación (ARCA) ---------- */
function FiscalModal({ visible, onClose, colors, styles }) {
  const [cfg, setCfg] = useState({
    activo: false,
    cuit: "",
    razonSocial: "",
    condicionIVA: "monotributo",
    puntoVenta: 1,
    modo: "manual",
    arcaAutorizado: false,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setMsg("");
    try {
      const res = await fiscalService.get();
      if (res.data) setCfg(res.data);
    } catch {
      setMsg("No se pudo cargar la configuración.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible && ARCA_HABILITADO) load();
  }, [visible, load]);

  const set = (k, v) => setCfg((p) => ({ ...p, [k]: v }));

  const save = async () => {
    setSaving(true);
    setMsg("");
    try {
      const res = await fiscalService.update(cfg);
      if (res.data) setCfg(res.data);
      setMsg("Configuración guardada.");
    } catch (err) {
      setMsg(err.response?.data?.error || "No se pudo guardar.");
    } finally {
      setSaving(false);
    }
  };

  const CONDS = [
    ["monotributo", "Monotributo"],
    ["responsable_inscripto", "Resp. Inscripto"],
    ["exento", "Exento"],
  ];
  const MODOS = [
    ["manual", "Manual"],
    ["automatico", "Automático"],
  ];

  // Mientras ARCA no esté habilitado (falta el plan pago de AfipSDK), mostramos
  // "Próximamente". Todo el circuito de abajo queda armado para activarlo luego.
  if (!ARCA_HABILITADO) {
    return (
      <SheetModal visible={visible} onClose={onClose} title="Facturación (ARCA)" colors={colors} styles={styles}>
        <View style={styles.comingSoon}>
          <Text style={styles.comingSoonBadge}>Próximamente</Text>
          <Text style={styles.comingSoonText}>
            La facturación electrónica con ARCA está en camino. Muy pronto vas a poder emitir
            tickets y facturas de tus ingresos desde acá.
          </Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={onClose}>
            <Text style={styles.primaryText}>Entendido</Text>
          </TouchableOpacity>
        </View>
      </SheetModal>
    );
  }

  return (
    <SheetModal visible={visible} onClose={onClose} title="Facturación (ARCA)" colors={colors} styles={styles}>
      {loading ? (
        <ActivityIndicator color={colors.green} style={{ marginTop: 20 }} />
      ) : (
        <>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Activar facturación en este perfil</Text>
            <Switch
              value={cfg.activo}
              onValueChange={(v) => set("activo", v)}
              trackColor={{ true: colors.greenBright }}
            />
          </View>

          {cfg.activo ? (
            <>
              <Text style={styles.label}>CUIT</Text>
              <TextInput
                style={styles.input}
                value={cfg.cuit}
                onChangeText={(t) => set("cuit", t.replace(/\D/g, ""))}
                keyboardType="number-pad"
                placeholder="11 dígitos"
                placeholderTextColor={colors.muted}
                maxLength={11}
              />

              <Text style={styles.label}>Razón social</Text>
              <TextInput
                style={styles.input}
                value={cfg.razonSocial}
                onChangeText={(t) => set("razonSocial", t)}
                placeholder="Nombre o razón social"
                placeholderTextColor={colors.muted}
              />

              <Text style={styles.label}>Condición frente al IVA</Text>
              <View style={styles.chipRow}>
                {CONDS.map(([v, l]) => (
                  <TouchableOpacity
                    key={v}
                    style={[styles.chip, cfg.condicionIVA === v && styles.chipActive]}
                    onPress={() => set("condicionIVA", v)}
                  >
                    <Text style={[styles.chipText, cfg.condicionIVA === v && styles.chipTextActive]}>
                      {l}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.label}>Punto de venta</Text>
              <TextInput
                style={styles.input}
                value={String(cfg.puntoVenta)}
                onChangeText={(t) => set("puntoVenta", Number(t.replace(/\D/g, "")) || 1)}
                keyboardType="number-pad"
                placeholder="1"
                placeholderTextColor={colors.muted}
              />

              <Text style={styles.label}>Modo de emisión</Text>
              <View style={styles.chipRow}>
                {MODOS.map(([v, l]) => (
                  <TouchableOpacity
                    key={v}
                    style={[styles.chip, cfg.modo === v && styles.chipActive]}
                    onPress={() => set("modo", v)}
                  >
                    <Text style={[styles.chipText, cfg.modo === v && styles.chipTextActive]}>{l}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={styles.arcaBox}>
                {cfg.arcaAutorizado ? (
                  <Text style={styles.arcaOk}>✓ Autorizado en ARCA</Text>
                ) : (
                  <>
                    <Text style={styles.arcaHint}>
                      Falta autorizar a Growth en ARCA: un paso único con tu Clave Fiscal
                      (Administrador de Relaciones → Facturación Electrónica). El asistente guiado
                      llega en la próxima etapa.
                    </Text>
                    <View style={styles.arcaActions}>
                      <TouchableOpacity
                        style={styles.ghostBtn}
                        onPress={() =>
                          Linking.openURL("https://auth.afip.gob.ar/contribuyente_/login.xhtml")
                        }
                      >
                        <Text style={styles.ghostText}>Abrir ARCA</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.ghostBtn} onPress={() => set("arcaAutorizado", true)}>
                        <Text style={styles.ghostText}>Ya lo autoricé</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                )}
              </View>
            </>
          ) : null}

          {msg ? <Text style={styles.msg}>{msg}</Text> : null}
          <TouchableOpacity style={[styles.primaryBtn, saving && { opacity: 0.6 }]} onPress={save} disabled={saving}>
            {saving ? <ActivityIndicator color="#06210a" /> : <Text style={styles.primaryText}>Guardar facturación</Text>}
          </TouchableOpacity>
        </>
      )}
    </SheetModal>
  );
}

/* ---------- Cambiar contraseña ---------- */
function PasswordModal({ visible, onClose, colors, styles }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (visible) {
      setCurrent("");
      setNext("");
      setConfirm("");
      setMsg("");
      setSaving(false);
    }
  }, [visible]);

  const save = async () => {
    setMsg("");
    if (!current || !next) return setMsg("Completá la contraseña actual y la nueva.");
    if (next.length < 6) return setMsg("La nueva contraseña debe tener al menos 6 caracteres.");
    if (next !== confirm) return setMsg("Las contraseñas nuevas no coinciden.");
    setSaving(true);
    try {
      await authService.changePassword({ currentPassword: current, newPassword: next });
      setMsg("Contraseña cambiada correctamente.");
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch (err) {
      setMsg(err.response?.data?.error || "No se pudo cambiar la contraseña.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SheetModal visible={visible} onClose={onClose} title="Cambiar contraseña" colors={colors} styles={styles}>
      <Text style={styles.label}>Contraseña actual</Text>
      <TextInput style={styles.input} value={current} onChangeText={setCurrent} secureTextEntry placeholder="••••••" placeholderTextColor={colors.muted} />
      <Text style={styles.label}>Nueva contraseña</Text>
      <TextInput style={styles.input} value={next} onChangeText={setNext} secureTextEntry placeholder="Mínimo 6 caracteres" placeholderTextColor={colors.muted} />
      <Text style={styles.label}>Repetir nueva</Text>
      <TextInput style={styles.input} value={confirm} onChangeText={setConfirm} secureTextEntry placeholder="Repetir" placeholderTextColor={colors.muted} />
      {msg ? <Text style={styles.msg}>{msg}</Text> : null}
      <TouchableOpacity style={[styles.primaryBtn, saving && { opacity: 0.6 }]} onPress={save} disabled={saving}>
        {saving ? <ActivityIndicator color="#06210a" /> : <Text style={styles.primaryText}>Cambiar contraseña</Text>}
      </TouchableOpacity>
    </SheetModal>
  );
}

/* ---------- Integraciones (Google) ---------- */
function IntegracionesModal({ visible, onClose, colors, styles }) {
  // Mientras Google no apruebe la app, el mismo "Próximamente" que Facturación (ARCA).
  if (!GOOGLE_CALENDAR_HABILITADO) {
    return (
      <SheetModal visible={visible} onClose={onClose} title="Integraciones" colors={colors} styles={styles}>
        <View style={styles.comingSoon}>
          <Text style={styles.comingSoonBadge}>Próximamente</Text>
          <Text style={styles.comingSoonText}>
            La conexión con Google Calendar está en camino. Muy pronto vas a poder sincronizar
            tus tareas y eventos entre Growth y tu calendario.
          </Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={onClose}>
            <Text style={styles.primaryText}>Entendido</Text>
          </TouchableOpacity>
        </View>
      </SheetModal>
    );
  }
  return <IntegracionesModalReal visible={visible} onClose={onClose} colors={colors} styles={styles} />;
}

function IntegracionesModalReal({ visible, onClose, colors, styles }) {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setMsg("");
    try {
      const res = await googleService.getStatus();
      setStatus(res.data);
    } catch {
      setMsg("No se pudo obtener el estado.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (visible) load();
  }, [visible, load]);

  const connect = async () => {
    setBusy(true);
    setMsg("");
    try {
      const res = await googleService.getAuthUrl();
      if (res.data?.url) await Linking.openURL(res.data.url);
      setMsg("Autorizá en el navegador y volvé. Tocá «Actualizar estado».");
    } catch {
      setMsg("No se pudo iniciar la conexión.");
    } finally {
      setBusy(false);
    }
  };

  const sync = async () => {
    setBusy(true);
    setMsg("");
    try {
      await googleService.sync();
      setMsg("Sincronizado con Google Calendar.");
    } catch {
      setMsg("No se pudo sincronizar.");
    } finally {
      setBusy(false);
    }
  };

  const disconnect = async () => {
    setBusy(true);
    setMsg("");
    try {
      await googleService.disconnect();
      await load();
      setMsg("Desconectado.");
    } catch {
      setMsg("No se pudo desconectar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SheetModal visible={visible} onClose={onClose} title="Integraciones" colors={colors} styles={styles}>
      <View style={styles.integHeader}>
        <Ionicons name="calendar-outline" size={22} color={colors.greenDark} />
        <Text style={styles.integTitle}>Google Calendar</Text>
      </View>

      {loading ? (
        <ActivityIndicator color={colors.green} style={{ marginTop: 20 }} />
      ) : (
        <>
          {status?.connected ? (
            <>
              <Text style={styles.integDesc}>Conectado como {status.email || "tu cuenta"}.</Text>
              <TouchableOpacity style={[styles.primaryBtn, busy && { opacity: 0.6 }]} onPress={sync} disabled={busy}>
                {busy ? <ActivityIndicator color="#06210a" /> : <Text style={styles.primaryText}>Sincronizar ahora</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondaryBtn} onPress={disconnect} disabled={busy}>
                <Text style={styles.secondaryText}>Desconectar</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={styles.integDesc}>
                Conectá tu Google Calendar para sincronizar tus tareas con el calendario.
              </Text>
              <TouchableOpacity style={[styles.primaryBtn, busy && { opacity: 0.6 }]} onPress={connect} disabled={busy}>
                {busy ? <ActivityIndicator color="#06210a" /> : <Text style={styles.primaryText}>Conectar Google Calendar</Text>}
              </TouchableOpacity>
            </>
          )}
          <TouchableOpacity style={styles.refreshBtn} onPress={load} disabled={busy}>
            <Ionicons name="refresh" size={16} color={colors.greenDark} />
            <Text style={styles.refreshText}>Actualizar estado</Text>
          </TouchableOpacity>
          {msg ? <Text style={styles.msg}>{msg}</Text> : null}
        </>
      )}
    </SheetModal>
  );
}

/* ---------- Apoyar Growth (donaciones) ---------- */
// Íconos de gestión decorativos del fondo (verdes, delineados, con glow), como
// en la web. Cada uno late (crece/achica) con su propio ritmo y arranque para
// dar un efecto aleatorio de "se prenden y apagan".
// Pocos, chicos y pegados a los bordes (fuera del texto), para que se intuyan
// de fondo sin tapar nada. Muy tenues.
const FONDO_DONAR = [
  { name: "trending-up-outline", pos: { top: "1%", left: "2%" }, size: 22, dur: 3200, delay: 0 },
  { name: "pie-chart-outline", pos: { top: "8%", right: "2%" }, size: 20, dur: 2800, delay: 400 },
  { name: "locate-outline", pos: { top: "38%", left: "1%" }, size: 24, dur: 3900, delay: 900 },
  { name: "bar-chart-outline", pos: { top: "52%", right: "1%" }, size: 22, dur: 3400, delay: 1300 },
  { name: "flag-outline", pos: { bottom: "5%", left: "2%" }, size: 20, dur: 3600, delay: 1100 },
  { name: "calendar-outline", pos: { bottom: "9%", right: "2%" }, size: 20, dur: 4300, delay: 200 },
];

function DonacionesModal({ visible, onClose, colors, styles }) {
  const [copiadoId, setCopiadoId] = useState(null);

  // Un valor animado por ícono. Se disparan con un pequeño desfasaje para que
  // no laten todos al mismo tiempo (efecto aleatorio como en la web).
  const pulsos = React.useRef(FONDO_DONAR.map(() => new Animated.Value(0))).current;
  useEffect(() => {
    const timers = [];
    const loops = FONDO_DONAR.map((f, i) => {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulsos[i], { toValue: 1, duration: f.dur, useNativeDriver: true }),
          Animated.timing(pulsos[i], { toValue: 0, duration: f.dur, useNativeDriver: true }),
        ])
      );
      timers.push(setTimeout(() => loop.start(), f.delay));
      return loop;
    });
    return () => {
      timers.forEach(clearTimeout);
      loops.forEach((l) => l.stop());
    };
  }, [pulsos]);

  const copiar = async (item) => {
    try {
      await Clipboard.setStringAsync(item.valor);
      setCopiadoId(item.id);
      setTimeout(
        () => setCopiadoId((prev) => (prev === item.id ? null : prev)),
        1600
      );
    } catch {
      // si falla el portapapeles, no rompemos nada
    }
  };

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Apoyar Growth 💚"
      colors={colors}
      styles={styles}
    >
      <View style={styles.donarBg} pointerEvents="none">
        {FONDO_DONAR.map((f, i) => (
          <Animated.View
            key={i}
            style={[
              styles.donarBgIcon,
              f.pos,
              {
                opacity: pulsos[i].interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.07, 0.22],
                }),
                transform: [
                  {
                    scale: pulsos[i].interpolate({
                      inputRange: [0, 1],
                      outputRange: [1, 1.18],
                    }),
                  },
                ],
              },
            ]}
          >
            <Ionicons name={f.name} size={f.size} color="#7bff4d" style={styles.donarBgGlow} />
          </Animated.View>
        ))}
      </View>

      <Text style={styles.donarIntro}>
        Growth es y va a seguir siendo gratis. Si te suma, un aporte ayuda a
        mantenerla y mejorarla. Copiá el dato y transferí por donde te quede
        cómodo. ¡Gracias! 🙌
      </Text>

      {DONACIONES.map((item) => (
        <View key={item.id} style={styles.donarMetodo}>
          <View style={styles.donarMetodoHead}>
            <Ionicons name={item.icono} size={18} color={colors.greenDark} />
            <Text style={styles.donarMetodoTit}>{item.titulo}</Text>
          </View>
          <Text style={styles.donarMetodoDesc}>{item.desc}</Text>
          <View style={styles.donarValorRow}>
            <Text style={styles.donarValor} numberOfLines={1}>
              {item.valor}
            </Text>
            <TouchableOpacity
              style={[styles.donarCopiar, copiadoId === item.id && styles.donarCopiarOk]}
              onPress={() => copiar(item)}
            >
              <Ionicons
                name={copiadoId === item.id ? "checkmark" : "copy-outline"}
                size={14}
                color="#06210a"
              />
              <Text style={styles.donarCopiarText}>
                {copiadoId === item.id ? "Copiado" : "Copiar"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
    </SheetModal>
  );
}

/* ---------- Hoja base reutilizable ---------- */
function SheetModal({ visible, onClose, title, colors, styles, children }) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      {/* La hoja sube con el teclado para que el input no quede tapado. */}
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{title}</Text>
            <TouchableOpacity
              style={styles.sheetClose}
              onPress={onClose}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Cerrar"
            >
              <Ionicons name="close" size={17} color={colors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.sheetBody} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingBottom: 8,
      backgroundColor: colors.bg,
    },
    backBtn: {
      width: 34,
      height: 34,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      alignItems: "center",
      justifyContent: "center",
    },
    headerTitle: { color: colors.text, fontSize: 16, fontWeight: "500" },

    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      minHeight: 54,
      paddingHorizontal: 20,
    },
    rowLabel: { flex: 1, color: colors.text, fontSize: 15, fontWeight: "400" },
    // Lo que se despliega dentro de una sección: bloque apenas más oscuro,
    // filas con título + explicación y una línea entre medio
    subBlock: { backgroundColor: colors.cardSoft, marginHorizontal: 12, borderRadius: 4 },
    subRow: { flexDirection: "row", alignItems: "center", paddingLeft: 16 },
    subIcon: { width: 30 },
    subBody: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 62,
      paddingVertical: 11,
      paddingRight: 14,
      marginLeft: 6,
    },
    subBorder: { borderBottomWidth: 1, borderBottomColor: colors.cardBorder },
    subLabel: { color: colors.text, fontSize: 14, fontWeight: "500" },
    subDesc: { color: colors.muted, fontSize: 11.5, fontWeight: "400", lineHeight: 16, marginTop: 2 },
    divider: { height: 1, backgroundColor: colors.cardBorder, marginHorizontal: 20, marginVertical: 8 },
    version: { color: colors.muted, fontSize: 11.5, fontWeight: "400", textAlign: "center", marginTop: 18 },

    deleteBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 7,
      alignSelf: "flex-start",
      marginLeft: 20,
      paddingVertical: 10,
    },
    deleteText: { color: colors.muted, fontWeight: "400", fontSize: 12.5 },

    overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
    sheet: {
      backgroundColor: colors.bg,
      borderTopLeftRadius: 14,
      borderTopRightRadius: 14,
      borderWidth: 1,
      borderBottomWidth: 0,
      borderColor: colors.cardBorder,
      maxHeight: "92%",
      paddingTop: 6,
    },
    sheetHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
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
    sheetBody: { paddingHorizontal: 16, paddingBottom: 36 },

    label: { color: colors.muted, fontSize: 12, fontWeight: "400", marginTop: 14, marginBottom: 6 },
    input: {
      borderColor: colors.cardBorder,
      borderWidth: 1,
      borderRadius: 8,
      paddingHorizontal: 12,
      paddingVertical: 11,
      color: colors.text,
      fontSize: 14.5,
      fontWeight: "400",
    },
    inputDisabled: { opacity: 0.7 },
    msg: { color: colors.green, marginTop: 12, fontSize: 12.5, fontWeight: "400" },

    // Facturación (ARCA)
    switchRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      marginTop: 6,
    },
    switchLabel: { flex: 1, color: colors.text, fontSize: 14, fontWeight: "400" },
    chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    chip: {
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    chipActive: { backgroundColor: "#75f94c", borderColor: "#75f94c" },
    chipText: { color: colors.text, fontWeight: "400", fontSize: 12.5 },
    chipTextActive: { color: "#06210a" },
    arcaBox: {
      marginTop: 16,
      gap: 10,
      padding: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    arcaOk: { color: colors.green, fontWeight: "500", fontSize: 14 },
    arcaHint: { color: colors.muted, fontSize: 12.5, fontWeight: "400", lineHeight: 18 },
    arcaActions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
    ghostBtn: {
      paddingVertical: 9,
      paddingHorizontal: 14,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    ghostText: { color: colors.text, fontWeight: "400", fontSize: 12.5 },
    primaryBtn: {
      marginTop: 20,
      backgroundColor: "#75f94c",
      borderRadius: 10,
      height: 46,
      alignItems: "center",
      justifyContent: "center",
    },
    primaryText: { color: "#06210a", fontSize: 14, fontWeight: "500" },
    comingSoon: { alignItems: "center", paddingVertical: 24, gap: 14 },
    comingSoonBadge: {
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      color: colors.text,
      fontWeight: "400",
      fontSize: 12,
      overflow: "hidden",
    },
    comingSoonText: {
      color: colors.muted,
      fontSize: 13,
      fontWeight: "400",
      lineHeight: 19,
      textAlign: "center",
      paddingHorizontal: 8,
    },
    secondaryBtn: {
      marginTop: 10,
      borderRadius: 10,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    secondaryText: { color: "#E03625", fontSize: 13.5, fontWeight: "400" },

    integHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 },
    integTitle: { color: colors.text, fontSize: 14.5, fontWeight: "500" },
    integDesc: { color: colors.muted, fontSize: 13, fontWeight: "400", marginTop: 10, lineHeight: 19 },
    refreshBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 16 },
    refreshText: { color: colors.green, fontWeight: "400", fontSize: 12.5 },

    // Apoyar Growth (donaciones)
    // Capa decorativa detrás de las tarjetas de donación (íconos con glow).
    donarBg: { ...StyleSheet.absoluteFillObject },
    donarBgIcon: { position: "absolute" },
    donarBgGlow: {
      textShadowColor: "rgba(123,255,77,0.6)",
      textShadowOffset: { width: 0, height: 0 },
      textShadowRadius: 5,
    },
    donarIntro: { color: colors.muted, fontSize: 13, fontWeight: "400", lineHeight: 19, marginBottom: 14 },
    donarMetodo: {
      padding: 14,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: "rgba(93,199,45,0.28)",
      backgroundColor: "rgba(93,199,45,0.08)",
      marginBottom: 12,
      gap: 6,
    },
    donarMetodoHead: { flexDirection: "row", alignItems: "center", gap: 8 },
    donarMetodoTit: { color: colors.text, fontSize: 14, fontWeight: "500", flex: 1 },
    donarMetodoDesc: { color: colors.muted, fontSize: 12, lineHeight: 17 },
    donarValorRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
    donarValor: {
      flex: 1,
      color: colors.text,
      fontSize: 13,
      fontWeight: "400",
      fontFamily: Platform.OS === "ios" ? "Menlo" : "monospace",
      backgroundColor: "rgba(93,199,45,0.12)",
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 6,
    },
    donarCopiar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 8,
      backgroundColor: colors.greenBright,
    },
    donarCopiarOk: { backgroundColor: colors.greenSoft },
    donarCopiarText: { color: "#06210a", fontSize: 12.5, fontWeight: "500" },
  });
