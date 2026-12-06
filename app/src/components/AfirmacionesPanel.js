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
  Switch,
  Alert,
  Keyboard,
  Animated,
  Easing,
  AccessibilityInfo,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import * as Speech from "expo-speech";
import * as SecureStore from "expo-secure-store";
import { afirmacionService } from "../api";
import { useTheme } from "../theme";
import { syncAfirmacionesReminder } from "../utils/afirmacionesReminder";

const RENGLONES_INICIALES = 5;
const MAX_RENGLONES = 30;

// Tintes de las cards (misma paleta y rotación que la web)
const CARD_TINTS = ["#9cfb43", "#58eba4", "#ffd55c", "#69a7ff", "#f070b8"];
// Color de los destellos sobre cada tarjeta: oscuros sobre los tintes claros
// (en blanco casi no se verían) y blancos sobre azul y rosa. Igual que la web.
const CARD_DESTELLOS = ["#2f7d12", "#0d7a4c", "#a86a00", "#ffffff", "#ffffff"];
const TEXTO_TARJETA = "#0b1f12";

// Lugar y tamaño de los destellos de cada tarjeta (los pares van en blanco)
const DESTELLOS = [
  { top: "12%", left: "8%", size: 13, desfase: 0 },
  { top: "30%", right: "7%", size: 11, desfase: 1100 },
  { bottom: "24%", left: "42%", size: 11, desfase: 2300 },
  { top: "7%", left: "32%", size: 9, desfase: 600 },
  { top: "9%", right: "22%", size: 12, desfase: 1700 },
  { top: "48%", left: "4%", size: 10, desfase: 2900 },
  { bottom: "8%", left: "56%", size: 10, desfase: 300 },
  { top: "56%", right: "4%", size: 11, desfase: 2000 },
];

const capitalizar = (t) => {
  const txt = String(t || "");
  return txt.charAt(0).toUpperCase() + txt.slice(1);
};

// Sube y baja apenas, sin parar (las tarjetas escritas "flotan").
function Flotar({ activo, desfase = 0, style, children }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!activo) {
      v.setValue(0);
      return undefined;
    }
    const mitad = (toValue) =>
      Animated.timing(v, {
        toValue,
        duration: 3000,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      });
    const loop = Animated.loop(Animated.sequence([mitad(1), mitad(0)]));
    const t = setTimeout(() => loop.start(), desfase);
    return () => {
      clearTimeout(t);
      loop.stop();
    };
  }, [activo, desfase, v]);
  return (
    <Animated.View
      style={[
        style,
        { transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) }] },
      ]}
    >
      {children}
    </Animated.View>
  );
}

// Estrellita que titila
function Destello({ activo, color, desfase, size, lugar }) {
  const v = useRef(new Animated.Value(activo ? 0 : 1)).current;
  useEffect(() => {
    if (!activo) {
      v.setValue(1);
      return undefined;
    }
    const mitad = (toValue) =>
      Animated.timing(v, {
        toValue,
        duration: 1700,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      });
    const loop = Animated.loop(Animated.sequence([mitad(1), mitad(0)]));
    const t = setTimeout(() => loop.start(), desfase);
    return () => {
      clearTimeout(t);
      loop.stop();
    };
  }, [activo, desfase, v]);
  return (
    <Animated.Text
      pointerEvents="none"
      style={[
        { position: "absolute", color, fontSize: size, lineHeight: size + 2, fontFamily: "System" },
        lugar,
        {
          opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.15, 1] }),
          transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }],
        },
      ]}
    >
      ✦
    </Animated.Text>
  );
}

// Fecha local del teléfono en formato YYYY-MM-DD. No usamos toISOString() a
// secas porque devuelve UTC y a la noche cambia el día antes de tiempo.
const hoyLocal = () => {
  const d = new Date();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

// Construye la Date para el picker por componentes: nada de parsear strings,
// que según el motor/zona horaria corren la hora (el clásico "+1").
const horaADate = (hora) => {
  const [h, m] = String(hora || "08:00").split(":").map(Number);
  const d = new Date();
  d.setHours(Number.isFinite(h) ? h : 8, Number.isFinite(m) ? m : 0, 0, 0);
  return d;
};

const fechaLarga = (fecha) => {
  const [y, m, d] = fecha.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-AR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
};

export default function AfirmacionesPanel({ visible, onClose }) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  // Memoizado: makeStyles crea ~40 estilos; sin esto se reconstruían en CADA
  // tecla y re-render, lo que sumaba jank/freeze al escribir.
  const styles = useMemo(() => makeStyles(colors, isDark), [colors, isDark]);

  const [fecha, setFecha] = useState(hoyLocal);
  const [lineas, setLineas] = useState(() => Array(RENGLONES_INICIALES).fill(""));
  // Id estable por renglón: NUNCA usar el índice como key en una lista de
  // TextInput, porque al borrar/agregar los índices se corren, React remonta
  // los inputs y se pierde el foco (el teclado no vuelve a abrir). Con un id
  // fijo por renglón, cada input conserva su identidad.
  const idCounter = useRef(1);
  const generarIds = (n) => Array.from({ length: n }, () => idCounter.current++);
  const [ids, setIds] = useState(() => generarIds(RENGLONES_INICIALES));
  const [leidoHoy, setLeidoHoy] = useState(false);
  const [racha, setRacha] = useState(0);
  const [hablando, setHablando] = useState(false);
  const [leyendoIdx, setLeyendoIdx] = useState(null);
  const speakingRef = useRef(false);
  const pausaRef = useRef(null);
  const [repetirDiario, setRepetirDiario] = useState(true);
  const [recordatorio, setRecordatorio] = useState({ activo: false, hora: "08:00" });
  const [ajustesOpen, setAjustesOpen] = useState(false); // desplegable de la campanita
  const [showHoraPicker, setShowHoraPicker] = useState(false);
  // Hora provisoria mientras la ruedita está abierta (iOS): se guarda al tocar Listo.
  const [horaTemp, setHoraTemp] = useState("08:00");
  // Renglón con foco (para pintarle el borde verde) y estado del teclado
  // (para achicar el pie cuando está abierto y no dejar un hueco feo).
  const [focoIdx, setFocoIdx] = useState(null);
  const [tecladoAbierto, setTecladoAbierto] = useState(false);
  // Renglones resaltados (fijos): se prenden/apagan al tocar el número, así no
  // hace falta abrir el teclado para marcarlos.
  const [resaltadas, setResaltadas] = useState(() => new Set());
  // Tarjeta que se está editando: las escritas se tocan para destacarlas y se
  // editan con el lápiz (o manteniéndolas apretadas), como en la web.
  const [editando, setEditando] = useState(null);
  const inputs = useRef({});
  const empezarEdicion = (indice) => {
    setEditando(indice);
    setTimeout(() => inputs.current[indice]?.focus(), 60);
  };
  // Sin animaciones si el teléfono tiene "Reducir movimiento"
  const [animar, setAnimar] = useState(true);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reducir) => setAnimar(!reducir))
      .catch(() => {});
  }, []);

  // Las marcas de cada tarjeta y "Leí mis afirmaciones de hoy" dicen siempre lo
  // mismo: marcando todas se marca el día, y marcando el día se marcan todas.
  // Los guardados van en fila para que el server no reciba dos a la vez.
  const colaRef = useRef(Promise.resolve());
  const enCola = (tarea) => {
    colaRef.current = colaRef.current.then(tarea).catch(() => {});
  };

  const escritas = () =>
    lineas.map((l, i) => (l.trim() ? i : -1)).filter((i) => i >= 0);

  const guardarMarcas = (marcas) => {
    setResaltadas(marcas);
    // Se guarda en el server para sincronizar entre web y app.
    enCola(() => afirmacionService.save({ resaltadas: [...marcas], fecha }));
  };

  const cambiarLeidoDelDia = (leido) => {
    setLeidoHoy(leido); // optimista: el tilde responde al toque al instante
    enCola(async () => {
      try {
        const { data } = leido
          ? await afirmacionService.marcarLeido(fecha)
          : await afirmacionService.desmarcarLeido(fecha);
        setLeidoHoy(Boolean(data?.leidoHoy));
        setRacha(Number(data?.racha) || 0);
      } catch {
        setLeidoHoy(!leido); // si falló, volvemos al estado real
      }
    });
  };

  const toggleResaltada = (indice) => {
    const next = new Set(resaltadas);
    if (next.has(indice)) next.delete(indice);
    else next.add(indice);
    guardarMarcas(next);
    const indices = escritas();
    const todas = indices.length > 0 && indices.every((i) => next.has(i));
    if (todas !== leidoHoy) cambiarLeidoDelDia(todas);
  };

  // El botón del día marca (o desmarca) todas las tarjetas
  const alternarLeido = () => {
    const leido = !leidoHoy;
    guardarMarcas(new Set(leido ? escritas() : []));
    cambiarLeidoDelDia(leido);
  };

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
  const [cargando, setCargando] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const guardadoRef = useRef(null);

  const aplicarRespuesta = useCallback((data) => {
    const recibidas = Array.isArray(data?.lineas) ? data.lineas : [];
    const completas =
      recibidas.length >= RENGLONES_INICIALES
        ? recibidas
        : [...recibidas, ...Array(RENGLONES_INICIALES - recibidas.length).fill("")];
    setLineas(completas);
    setIds(generarIds(completas.length));
    // Si el día ya figura leído pero sin marcas (se marcó con una versión
    // anterior), se muestran todas marcadas.
    const marcas = Array.isArray(data?.resaltadas) ? data.resaltadas : [];
    setResaltadas(
      new Set(
        data?.leidoHoy && marcas.length === 0
          ? completas.map((l, i) => (l.trim() ? i : -1)).filter((i) => i >= 0)
          : marcas
      )
    );
    setLeidoHoy(Boolean(data?.leidoHoy));
    setRacha(Number(data?.racha) || 0);
    setRepetirDiario(data?.repetirDiario !== false);

    const rec = {
      activo: Boolean(data?.recordatorio?.activo),
      hora: data?.recordatorio?.hora || "08:00",
    };
    setRecordatorio(rec);
    // Re-programa la notificación al abrir: así el texto (leé/escribí)
    // refleja el estado actual de los renglones.
    syncAfirmacionesReminder({
      ...rec,
      lineas: completas,
      repetirDiario: data?.repetirDiario !== false,
    });
  }, []);

  const cargar = useCallback(
    async (fechaObjetivo) => {
      try {
        const { data } = await afirmacionService.get(fechaObjetivo);
        aplicarRespuesta(data);
      } catch {
        /* si falla dejamos lo que haya en pantalla */
      } finally {
        setCargando(false);
      }
    },
    [aplicarRespuesta]
  );

  // Al abrir el panel refrescamos el día: si pasó la medianoche, cambia la fecha
  // de arriba y el botón vuelve a estar disponible.
  useEffect(() => {
    if (!visible) return;
    const actual = hoyLocal();
    setFecha(actual);
    setCargando(true);
    cargar(actual);
  }, [visible, cargar]);

  // Autoguardado: no hay botón de guardar, se persiste al dejar de tipear.
  const guardarDiferido = useCallback(
    (proximas) => {
      if (guardadoRef.current) clearTimeout(guardadoRef.current);
      guardadoRef.current = setTimeout(async () => {
        setGuardando(true);
        try {
          await afirmacionService.save({ lineas: proximas, fecha });
        } catch {
          /* reintenta en la próxima edición */
        } finally {
          setGuardando(false);
        }
      }, 800);
    },
    [fecha]
  );

  useEffect(() => () => guardadoRef.current && clearTimeout(guardadoRef.current), []);

  const editarLinea = (indice, valor) => {
    setLineas((prev) => {
      const proximas = prev.map((linea, i) => (i === indice ? valor : linea));
      guardarDiferido(proximas);
      return proximas;
    });
  };

  const agregarLinea = () => {
    if (lineas.length >= MAX_RENGLONES) return;
    const proximas = [...lineas, ""];
    setLineas(proximas);
    setIds((prev) => [...prev, idCounter.current++]);
    guardarDiferido(proximas);
  };

  // Borra TODAS las afirmaciones y arranca de cero (con confirmación).
  const resetearAfirmaciones = () => {
    Alert.alert(
      "Borrar todas",
      "Se van a borrar todas las afirmaciones para empezar de nuevo.",
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Aceptar",
          style: "destructive",
          onPress: () => {
            const vacias = Array(RENGLONES_INICIALES).fill("");
            setLineas(vacias);
            setIds(generarIds(RENGLONES_INICIALES));
            setResaltadas(new Set());
            if (guardadoRef.current) clearTimeout(guardadoRef.current);
            afirmacionService.save({ lineas: vacias, resaltadas: [], fecha }).catch(() => {});
          },
        },
      ]
    );
  };

  const borrarLinea = (indice) => {
    if (lineas.length <= 1) return;
    if (resaltadas.size) {
      guardarMarcas(
        new Set(
          [...resaltadas].filter((i) => i !== indice).map((i) => (i > indice ? i - 1 : i))
        )
      );
    }
    const proximas = lineas.filter((_, i) => i !== indice);
    setLineas(proximas);
    setIds((prev) => prev.filter((_, i) => i !== indice));
    guardarDiferido(proximas);
  };

  const hayEscritas = useMemo(() => lineas.some((l) => l.trim()), [lineas]);

  // La primera línea vacía hace de card "Escribí tu afirmación…". Si no queda
  // ninguna vacía, agregamos un renglón para que siempre haya dónde escribir.
  const primeraVacia = useMemo(() => lineas.findIndex((l) => !l.trim()), [lineas]);
  useEffect(() => {
    if (!cargando && primeraVacia === -1 && lineas.length < MAX_RENGLONES) {
      agregarLinea();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargando, primeraVacia, lineas.length]);

  const guardarRecordatorio = async (rec) => {
    setRecordatorio(rec);
    afirmacionService.save({ recordatorio: rec, fecha }).catch(() => {});
    const ok = await syncAfirmacionesReminder({ ...rec, lineas, repetirDiario });
    if (rec.activo && !ok) {
      // Sin permiso de notificaciones: volvemos atrás y avisamos.
      const apagado = { ...rec, activo: false };
      setRecordatorio(apagado);
      afirmacionService.save({ recordatorio: apagado, fecha }).catch(() => {});
      Alert.alert(
        "Notificaciones desactivadas",
        "Para recibir el recordatorio, permití las notificaciones de Growth en los ajustes del teléfono."
      );
    }
  };

  const alternarRepetir = () => {
    const proximo = !repetirDiario;
    setRepetirDiario(proximo); // optimista
    afirmacionService.save({ repetirDiario: proximo, fecha }).catch(() => {
      setRepetirDiario(!proximo); // si falló, volvemos al estado real
    });
    // El verbo de la notificación (leé/escribí) depende de este switch.
    syncAfirmacionesReminder({ ...recordatorio, lineas, repetirDiario: proximo });
  };

  // ---- Voz: leer las afirmaciones en voz alta con la voz del dispositivo ----
  const detenerVoz = useCallback(() => {
    speakingRef.current = false;
    if (pausaRef.current) clearTimeout(pausaRef.current);
    Speech.stop();
    setHablando(false);
    setLeyendoIdx(null);
  }, []);

  const reproducir = useCallback(() => {
    const items = lineas
      .map((linea, i) => ({ texto: (linea || "").trim(), i }))
      .filter((x) => x.texto);
    if (!items.length) return;
    speakingRef.current = true;
    setHablando(true);
    let k = 0;
    const siguiente = () => {
      if (!speakingRef.current) return;
      if (k >= items.length) {
        speakingRef.current = false;
        setHablando(false);
        setLeyendoIdx(null);
        return;
      }
      const { texto, i } = items[k];
      setLeyendoIdx(i);
      Speech.speak(texto, {
        language: "es-AR",
        rate: 0.82,
        onDone: () => {
          k += 1;
          // Pausa mínima entre afirmaciones para que respire.
          pausaRef.current = setTimeout(siguiente, 550);
        },
        onError: () => {
          speakingRef.current = false;
          setHablando(false);
          setLeyendoIdx(null);
        },
      });
    };
    siguiente();
  }, [lineas]);

  const escucharAfirmaciones = useCallback(async () => {
    if (hablando) {
      detenerVoz();
      return;
    }
    // La primera vez avisamos que el teléfono no puede estar en silencio.
    try {
      const visto = await SecureStore.getItemAsync("afirmaciones_voz_aviso");
      if (!visto) {
        SecureStore.setItemAsync("afirmaciones_voz_aviso", "1").catch(() => {});
        Alert.alert(
          "Para escuchar 🔊",
          "Asegurate de que el teléfono no esté en silencio (el interruptor lateral) y subí el volumen.",
          [{ text: "Entendido", onPress: reproducir }]
        );
        return;
      }
    } catch {}
    reproducir();
  }, [hablando, detenerVoz, reproducir]);

  // Corta la voz al cerrar el panel o desmontar.
  useEffect(() => {
    if (!visible) detenerVoz();
  }, [visible, detenerVoz]);
  useEffect(() => () => Speech.stop(), []);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.safe, { paddingTop: insets.top }]}>
        {/* Encabezado */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.backBtn} accessibilityLabel="Volver">
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.title} numberOfLines={1}>
              Afirmaciones
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.playBtn, hablando && styles.playBtnOn, !hayEscritas && { opacity: 0.4 }]}
            onPress={escucharAfirmaciones}
            disabled={!hayEscritas}
            accessibilityLabel={hablando ? "Detener la lectura" : "Escuchar tus afirmaciones"}
          >
            <Ionicons
              name={hablando ? "stop" : "play"}
              size={13}
              color={hablando ? "#0e1a0e" : colors.text}
            />
            <Text style={[styles.playBtnText, hablando && styles.playBtnTextOn]}>
              {hablando ? "Detener" : "Escuchar"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.resetBtn} onPress={resetearAfirmaciones}>
            <Text style={styles.resetBtnText}>Borrar todas</Text>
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
            <ScrollView
              contentContainerStyle={styles.scroll}
              keyboardShouldPersistTaps="handled"
            >
              {/* El día de hoy */}
              <View style={styles.fechaCard}>
                <View style={styles.fechaLeft}>
                  <Ionicons name="sunny-outline" size={15} color={colors.greenBright} />
                  <View style={{ flexShrink: 1 }}>
                    <Text style={styles.fecha}>{capitalizar(fechaLarga(fecha))}</Text>
                    <Text style={styles.rachaText}>
                      {racha > 0
                        ? `🔥 Racha de ${racha} ${racha === 1 ? "día" : "días"}`
                        : "Leelas hoy y arrancá tu racha"}
                    </Text>
                  </View>
                </View>
                <View style={styles.fechaRight}>
                  <TouchableOpacity
                    style={[styles.bellBtn, ajustesOpen && styles.bellBtnOn]}
                    onPress={() => setAjustesOpen((o) => !o)}
                    hitSlop={8}
                  >
                    <Ionicons
                      name={ajustesOpen ? "notifications" : "notifications-outline"}
                      size={19}
                      color={ajustesOpen ? colors.greenBright : colors.muted}
                    />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Ajustes (se despliegan desde la campanita) */}
              {ajustesOpen ? (
                <View style={styles.ajustesCard}>
                  {/* Guardarlas al día siguiente */}
                  <View style={styles.switchRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.switchTitulo}>Guardarlas al día siguiente</Text>
                      <Text style={styles.switchDetalle}>
                        {repetirDiario
                          ? "Mañana vas a encontrar estas mismas afirmaciones."
                          : "Mañana vas a empezar con los renglones vacíos."}
                      </Text>
                    </View>
                    <Switch
                      value={repetirDiario}
                      onValueChange={alternarRepetir}
                      trackColor={{ false: colors.cardBorder, true: colors.greenSoft }}
                      thumbColor={repetirDiario ? colors.greenBright : colors.muted}
                    />
                  </View>

                  {/* Recordatorio diario con la afirmación del día */}
                  <View style={styles.switchRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.switchTitulo}>Recordatorio diario</Text>
                      <Text style={styles.switchDetalle}>
                        {recordatorio.activo
                          ? "Te llega una notificación con tu afirmación del día."
                          : "Activalo para que te llegue una afirmación por día."}
                      </Text>
                      {recordatorio.activo ? (
                        <TouchableOpacity
                          style={styles.horaBtn}
                          onPress={() => {
                            setHoraTemp(recordatorio.hora);
                            setShowHoraPicker(true);
                          }}
                        >
                          <Ionicons name="time-outline" size={14} color={colors.green} />
                          <Text style={styles.horaBtnText}>{recordatorio.hora} hs · cambiar</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                    <Switch
                      value={recordatorio.activo}
                      onValueChange={(valor) =>
                        guardarRecordatorio({ ...recordatorio, activo: valor })
                      }
                      trackColor={{ false: colors.cardBorder, true: colors.greenSoft }}
                      thumbColor={recordatorio.activo ? colors.greenBright : colors.muted}
                    />
                  </View>
                </View>
              ) : null}

              {showHoraPicker ? (
                Platform.OS === "ios" ? (
                  // iOS: la ruedita queda abierta; se confirma con el botón Listo.
                  <View style={styles.horaPickerBox}>
                    <DateTimePicker
                      value={horaADate(horaTemp)}
                      mode="time"
                      display="spinner"
                      onChange={(event, selected) => {
                        if (selected) {
                          setHoraTemp(
                            `${String(selected.getHours()).padStart(2, "0")}:${String(
                              selected.getMinutes()
                            ).padStart(2, "0")}`
                          );
                        }
                      }}
                    />
                    <TouchableOpacity
                      style={styles.horaListoBtn}
                      onPress={() => {
                        setShowHoraPicker(false);
                        guardarRecordatorio({ ...recordatorio, hora: horaTemp });
                      }}
                    >
                      <Ionicons name="checkmark" size={16} color="#fff" />
                      <Text style={styles.horaListoText}>Listo</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  // Android: el diálogo se cierra solo al aceptar/cancelar.
                  <DateTimePicker
                    value={horaADate(recordatorio.hora)}
                    mode="time"
                    display="default"
                    onChange={(event, selected) => {
                      setShowHoraPicker(false);
                      if (selected) {
                        const hora = `${String(selected.getHours()).padStart(2, "0")}:${String(
                          selected.getMinutes()
                        ).padStart(2, "0")}`;
                        guardarRecordatorio({ ...recordatorio, hora });
                      }
                    }}
                  />
                )
              ) : null}

              {/* Cards: cada afirmación es una card tintada y se escribe directo
                  encima; la punteada del final es "Escribí tu afirmación…" */}
              {lineas.map((linea, indice) => {
                const escrita = Boolean(linea.trim());
                if (!escrita && indice !== primeraVacia) return null;
                const tint = CARD_TINTS[indice % CARD_TINTS.length];
                const destello = CARD_DESTELLOS[indice % CARD_DESTELLOS.length];
                const enEdicion = editando === indice || focoIdx === indice;
                const destacada = escrita && resaltadas.has(indice);
                const leyendo = leyendoIdx === indice;
                const enMovimiento = escrita && animar && !enEdicion;
                return (
                  <Flotar
                    key={ids[indice] ?? `l${indice}`}
                    activo={enMovimiento}
                    desfase={(indice % 7) * 650}
                    // Aro separado de la tarjeta: destacada (su color) o leyéndose (blanco)
                    style={[
                      styles.aro,
                      destacada && { borderColor: tint },
                      escrita && leyendo && { borderColor: colors.text },
                    ]}
                  >
                    <TouchableOpacity
                      activeOpacity={0.9}
                      disabled={!escrita || enEdicion}
                      onPress={() => toggleResaltada(indice)}
                      onLongPress={() => empezarEdicion(indice)}
                      accessibilityLabel={escrita ? linea : undefined}
                      accessibilityHint={
                        escrita ? "Tocá para marcarla como leída. Mantené apretado para editar." : undefined
                      }
                      accessibilityState={escrita ? { selected: destacada } : undefined}
                      style={[
                        styles.carta,
                        escrita ? { backgroundColor: tint, borderColor: tint } : styles.cartaVacia,
                      ]}
                    >
                      {escrita
                        ? DESTELLOS.map((d, i) => {
                            const { size, desfase, ...lugar } = d;
                            return (
                              <Destello
                                key={i}
                                activo={enMovimiento}
                                color={i % 2 ? "#ffffff" : destello}
                                size={size}
                                desfase={desfase + (indice % 7) * 400}
                                lugar={lugar}
                              />
                            );
                          })
                        : null}
                      {/* Las escritas son de lectura hasta que se las edita: así el
                          toque llega a la tarjeta y la destaca */}
                      <View
                        style={{ alignSelf: "stretch" }}
                        pointerEvents={escrita && !enEdicion ? "none" : "auto"}
                      >
                        <TextInput
                          ref={(el) => {
                            inputs.current[indice] = el;
                          }}
                          style={[styles.cartaInput, escrita && styles.cartaInputEscrita]}
                          value={linea}
                          onChangeText={(valor) => editarLinea(indice, valor)}
                          onFocus={() => setFocoIdx(indice)}
                          onBlur={() => {
                            setFocoIdx((prev) => (prev === indice ? null : prev));
                            setEditando((prev) => (prev === indice ? null : prev));
                          }}
                          editable={!escrita || enEdicion}
                          placeholder="Escribí tu afirmación…"
                          placeholderTextColor={colors.muted}
                          multiline
                        />
                      </View>
                      {escrita ? (
                        <>
                          <TouchableOpacity
                            style={styles.cartaEditar}
                            onPress={() => empezarEdicion(indice)}
                            // Menos margen hacia el cesto para no tocarlo sin querer
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 2 }}
                            accessibilityLabel="Editar afirmación"
                          >
                            <Ionicons name="pencil-outline" size={15} color={TEXTO_TARJETA} />
                          </TouchableOpacity>
                          {/* "Marcar leída": muestra el estado; el toque es de toda la tarjeta */}
                          <View
                            style={[styles.cartaLeida, destacada && styles.cartaLeidaOn]}
                            pointerEvents="none"
                          >
                            <Ionicons
                              name={destacada ? "checkmark-circle" : "ellipse-outline"}
                              size={13}
                              color={destacada ? tint : TEXTO_TARJETA}
                            />
                            <Text style={[styles.cartaLeidaText, destacada && { color: tint }]}>
                              {destacada ? "Leída" : "Marcar leída"}
                            </Text>
                          </View>
                          {lineas.length > 1 ? (
                            <TouchableOpacity
                              style={styles.cartaTrash}
                              onPress={() => borrarLinea(indice)}
                              accessibilityLabel="Borrar afirmación"
                              hitSlop={{ top: 8, bottom: 8, left: 2, right: 8 }}
                            >
                              <Ionicons name="trash-outline" size={15} color="#8f1d12" />
                            </TouchableOpacity>
                          ) : null}
                        </>
                      ) : null}
                    </TouchableOpacity>
                  </Flotar>
                );
              })}

              {guardando ? <Text style={styles.guardando}>Guardando…</Text> : null}
              {hayEscritas ? (
                <Text style={styles.progreso}>
                  {lineas.filter((l, i) => l.trim() && resaltadas.has(i)).length} de{" "}
                  {lineas.filter((l) => l.trim()).length} marcadas como leídas
                </Text>
              ) : null}
            </ScrollView>

            {/* Botón del día, fijo abajo */}
            {/* Con el teclado abierto no hace falta la zona segura de abajo */}
            <View style={[styles.footer, { paddingBottom: tecladoAbierto ? 10 : insets.bottom + 12 }]}>
              <TouchableOpacity
                style={[
                  styles.leer,
                  leidoHoy && styles.leerHecho,
                  !hayEscritas && styles.leerDisabled,
                ]}
                onPress={alternarLeido}
                disabled={!hayEscritas}
              >
                <View style={[styles.leerCirculo, leidoHoy && styles.leerCirculoHecho]}>
                  {leidoHoy ? <Ionicons name="checkmark" size={12} color="#06210a" /> : null}
                </View>
                <Text style={[styles.leerText, leidoHoy && styles.leerTextHecho]}>
                  {leidoHoy ? "Leídas hoy" : "Leí mis afirmaciones de hoy"}
                </Text>
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        )}
      </View>
    </Modal>
  );
}

const makeStyles = (colors, isDark = false) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },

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
    title: { color: colors.text, fontSize: 16, fontWeight: "500" },
    rachaPill: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.greenBorder,
      backgroundColor: colors.greenSoft,
    },
    rachaText: { color: colors.muted, fontSize: 11.5, fontWeight: "400", marginTop: 2 },

    fechaRight: { flexDirection: "row", alignItems: "center", gap: 8 },
    bellBtn: {
      width: 34,
      height: 34,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      alignItems: "center",
      justifyContent: "center",
    },
    bellBtnOn: { borderColor: colors.greenBright, backgroundColor: colors.greenSoft },
    ajustesCard: { gap: 10 },

    playBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 11,
      height: 30,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    playBtnOn: { backgroundColor: "#75f94c", borderColor: "#75f94c" },
    playBtnText: { color: colors.text, fontSize: 12, fontWeight: "400" },
    playBtnTextOn: { color: "#0e1a0e" },

    loading: { flex: 1, alignItems: "center", justifyContent: "center" },
    scroll: { paddingHorizontal: 16, paddingBottom: 20, gap: 10 },

    // La fecha va a la izquierda y la racha (fueguito) a la derecha.
    fechaCard: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 6,
      paddingHorizontal: 2,
    },
    fechaLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
    fecha: { color: colors.text, fontSize: 13, fontWeight: "400" },


    switchRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
    },
    switchTitulo: { color: colors.text, fontSize: 14, fontWeight: "800" },
    switchDetalle: { color: colors.muted, fontSize: 12, marginTop: 2 },
    // Botón chico "Reset" al lado del switch.
    resetBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      height: 30,
      paddingHorizontal: 10,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: "rgba(224, 54, 37, 0.5)",
    },
    resetBtnText: { color: "#e03625", fontSize: 12, fontWeight: "400" },
    horaBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      alignSelf: "flex-start",
      marginTop: 6,
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: colors.greenSoft,
      borderWidth: 1,
      borderColor: colors.greenBorder,
    },
    horaBtnText: { color: colors.green, fontSize: 12, fontWeight: "800" },
    horaPickerBox: {
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
      paddingBottom: 10,
      alignItems: "center",
    },
    horaListoBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 22,
      paddingVertical: 9,
      borderRadius: 999,
      backgroundColor: colors.greenBright,
    },
    horaListoText: { color: "#fff", fontSize: 13, fontWeight: "800" },

    // ---- Cards de afirmaciones (mismo diseño que la web) ----
    // Aro: siempre ocupa su lugar (transparente) para que la tarjeta no se mueva
    // al destacarla
    aro: { padding: 2, borderRadius: 14, borderWidth: 2, borderColor: "transparent" },
    carta: {
      minHeight: 112,
      borderRadius: 10,
      borderWidth: 1.5,
      borderColor: colors.cardBorder,
      alignItems: "center",
      justifyContent: "center",
      paddingTop: 26,
      paddingBottom: 38,
      paddingHorizontal: 30,
      overflow: "hidden",
    },
    cartaVacia: {
      borderStyle: "dashed",
      borderColor: colors.greenBorder,
      backgroundColor: "transparent",
    },
    cartaInput: {
      alignSelf: "stretch",
      textAlign: "center",
      color: colors.text,
      fontSize: 16,
      fontWeight: "500",
      lineHeight: 23,
      padding: 0,
    },
    // Sobre el color pleno el texto va oscuro
    cartaInputEscrita: { color: TEXTO_TARJETA },
    cartaEditar: { position: "absolute", bottom: 6, right: 36, padding: 4, opacity: 0.6 },
    cartaLeida: {
      position: "absolute",
      left: 8,
      bottom: 8,
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingVertical: 3,
      paddingHorizontal: 8,
      borderRadius: 7,
      borderWidth: 1,
      borderColor: "rgba(11, 31, 18, 0.4)",
    },
    cartaLeidaOn: { backgroundColor: TEXTO_TARJETA, borderColor: TEXTO_TARJETA },
    cartaLeidaText: { color: TEXTO_TARJETA, fontSize: 11.5, fontWeight: "400" },
    progreso: { color: colors.muted, fontSize: 12, fontWeight: "400", textAlign: "center" },
    cartaTrash: { position: "absolute", bottom: 6, right: 6, padding: 4 },
    guardando: { color: colors.muted, fontSize: 12, textAlign: "center" },

    footer: {
      paddingHorizontal: 16,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
      backgroundColor: colors.bg,
    },
    leer: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      height: 44,
      borderRadius: 10,
      backgroundColor: "#75f94c",
    },
    // Círculo tipo check (como en Tareas/web): vacío y se llena al marcar leídas.
    leerCirculo: {
      width: 17,
      height: 17,
      borderRadius: 9,
      borderWidth: 1.5,
      borderColor: "#06210a",
      alignItems: "center",
      justifyContent: "center",
    },
    leerCirculoHecho: {
      borderColor: "#75f94c",
      backgroundColor: "#75f94c",
    },
    // Ya marcado: baja el peso visual, es un estado confirmado y no una acción
    leerHecho: {
      backgroundColor: "transparent",
      borderWidth: 1,
      borderColor: "#75f94c",
    },
    leerDisabled: { opacity: 0.45 },
    leerText: { color: "#06210a", fontSize: 14, fontWeight: "500" },
    leerTextHecho: { color: colors.text },
  });
