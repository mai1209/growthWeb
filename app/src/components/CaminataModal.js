import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  StyleSheet,
  ActivityIndicator,
  AppState,
  Platform,
  Alert,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import * as Location from "expo-location";
import MapView, { Polyline, Marker } from "react-native-maps";
import { iniciarCaminataLA, actualizarCaminataLA, terminarCaminataLA } from "../services/liveActivity";
import * as TaskManager from "expo-task-manager";
import { useTheme } from "../theme";
import { communityService } from "../api";
import { COMPARTIR_IMAGEN_HABILITADO } from "../config";
import CompartirActividadModal from "./CompartirActividadModal";

const VERDE = "#75f94c"; // botón principal (el mismo de toda la app)
const VERDE_TXT = "#06210a";
const ROJO = "#E03625";
const AMBAR = "#b68b35";

const R_TIERRA = 6371000; // metros
const toRad = (x) => (x * Math.PI) / 180;
const TASK = "growth-caminata-track";
// Región inicial del mapa (se recentra en tu ubicación al fijar el GPS).
const REGION_DEFAULT = {
  latitude: -31.6333,
  longitude: -60.7,
  latitudeDelta: 0.01,
  longitudeDelta: 0.01,
};

// Tipos de actividad (como en Strava): cambia la métrica principal (ritmo vs
// velocidad) y el gasto calórico (MET). No cambia el GPS ni el trazado.
const ACTIVIDADES = [
  { key: "caminata", label: "Caminata", icon: "walk", met: 3.5, metrica: "ritmo" },
  { key: "carrera", label: "Carrera", icon: "run", met: 9.0, metrica: "ritmo" },
  { key: "bici", label: "Bici", icon: "bike", met: 6.0, metrica: "velocidad" },
];

function haversine(a, b) {
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R_TIERRA * Math.asin(Math.sqrt(h));
}

// Acumulador de la caminata en curso. Vive a nivel de módulo para que el task
// de segundo plano pueda seguir sumando aunque la UI no esté visible.
const track = { last: null, metros: 0, activo: false, puntos: [] };

const sumarPunto = (coords) => {
  if (!track.activo) return;
  const punto = { latitude: coords.latitude, longitude: coords.longitude };
  if (track.last) {
    const d = haversine(track.last, coords);
    // Filtramos micro-ruido (<1m) y saltos irreales (>100m entre lecturas).
    if (d > 1 && d < 100) {
      track.metros += d;
      track.puntos.push(punto); // el trazado del recorrido (para el mapa)
    }
  } else {
    track.puntos.push(punto); // primer punto
  }
  track.last = coords;
};

// Task de ubicación en segundo plano: recibe puntos aunque la app esté
// bloqueada o minimizada y los suma al acumulador.
TaskManager.defineTask(TASK, ({ data, error }) => {
  if (error) return;
  (data?.locations || []).forEach((loc) => sumarPunto(loc.coords));
});

const detenerFuentes = async (subRef) => {
  if (subRef.current) {
    subRef.current.remove();
    subRef.current = null;
  }
  try {
    if (await Location.hasStartedLocationUpdatesAsync(TASK)) {
      await Location.stopLocationUpdatesAsync(TASK);
    }
  } catch {}
};

const fmtTiempo = (secs) => {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
};

export default function CaminataModal({ visible, onClose, onGuardar, pesoKg = 70, tipoInicial }) {
  const { colors, isDark } = useTheme();
  const styles = makeStyles(colors);
  const insets = useSafeAreaInsets();

  const [fase, setFase] = useState("permiso"); // permiso | activo | pausado | resumen | denegado
  const [metros, setMetros] = useState(0);
  const [secs, setSecs] = useState(0);
  const [ruta, setRuta] = useState([]); // trazado del recorrido para el mapa
  const [enFondo, setEnFondo] = useState(false); // true si el tracking sigue en segundo plano
  const [tipo, setTipo] = useState(
    ["caminata", "carrera", "bici"].includes(tipoInicial) ? tipoInicial : "caminata"
  ); // tipo de actividad (si viene de un reto, arranca con el deporte del reto)
  const [compartir, setCompartir] = useState(false); // compartir en comunidad al guardar
  const [compartirImgOpen, setCompartirImgOpen] = useState(false); // compositor de imagen

  const subRef = useRef(null); // watchPosition (modo foreground / Expo Go)
  const mapRef = useRef(null);
  const timerRef = useRef(null);
  const elapsedBaseRef = useRef(0); // ms acumulados de tramos anteriores (pausas)
  const segStartRef = useRef(null); // inicio del tramo actual

  const sincronizar = () => {
    setMetros(track.metros);
    setRuta(track.puntos.slice()); // refresca la línea del mapa
    const segs =
      segStartRef.current != null
        ? Math.floor((elapsedBaseRef.current + (Date.now() - segStartRef.current)) / 1000)
        : Math.floor(elapsedBaseRef.current / 1000);
    setSecs(segs);
    // Refresca la tarjeta (Live Activity) con los km y el tiempo actuales.
    if (track.activo) actualizarCaminataLA(track.metros, segs);
  };

  const arrancarTracking = async () => {
    track.last = null; // tras una pausa no contamos el hueco como distancia
    track.activo = true;
    segStartRef.current = Date.now();

    // Intento seguir en segundo plano (requiere build nativo + permiso "Siempre").
    let backgroundOk = false;
    try {
      // Aviso destacado (requisito de Google Play): explicamos para qué se usa la
      // ubicación en segundo plano ANTES de pedir el permiso del sistema. Solo si
      // la persona toca "Continuar" se dispara el pedido de permiso.
      const actual = await Location.getBackgroundPermissionsAsync();
      let seguir = actual.status === "granted";
      if (!seguir && actual.canAskAgain) {
        seguir = await new Promise((resolve) => {
          Alert.alert(
            "Ubicación en segundo plano",
            "Growth usa tu ubicación para medir la distancia y el recorrido de tus caminatas, carreras y salidas en bici, incluso cuando la pantalla está apagada o la app queda en segundo plano. El seguimiento se detiene cuando finalizás la actividad.",
            [
              { text: "Ahora no", style: "cancel", onPress: () => resolve(false) },
              { text: "Continuar", onPress: () => resolve(true) },
            ],
            { cancelable: false }
          );
        });
      }
      if (seguir) {
        const bg = await Location.requestBackgroundPermissionsAsync();
        if (bg.status === "granted") {
          await Location.startLocationUpdatesAsync(TASK, {
            accuracy: Location.Accuracy.High,
            distanceInterval: 5,
            timeInterval: 3000,
            pausesUpdatesAutomatically: false,
            showsBackgroundLocationIndicator: true,
            foregroundService: {
              notificationTitle: "Caminata en curso 🚶",
              notificationBody: "Growth sigue midiendo tu caminata. Abrí la app para pausar o finalizar.",
              notificationColor: "#5dc72d",
            },
          });
          backgroundOk = true;
        }
      }
    } catch {}

    if (!backgroundOk) {
      // Expo Go o sin permiso "Siempre": medimos con la app abierta, como antes.
      subRef.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, distanceInterval: 5, timeInterval: 2000 },
        (loc) => sumarPunto(loc.coords)
      );
    }
    setEnFondo(backgroundOk);

    // Enciende la Live Activity (si el equipo la soporta; si no, no hace nada).
    iniciarCaminataLA(track.metros, Math.floor(elapsedBaseRef.current / 1000));

    timerRef.current = setInterval(sincronizar, 1000);
    setFase("activo");
  };

  const cortarTramo = async () => {
    track.activo = false;
    if (segStartRef.current != null) {
      elapsedBaseRef.current += Date.now() - segStartRef.current;
      segStartRef.current = null;
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    await detenerFuentes(subRef);
    sincronizar();
  };

  // Al abrir: reset + permisos + arrancar.
  useEffect(() => {
    let vivo = true;
    if (visible) {
      setFase("permiso");
      setMetros(0);
      setSecs(0);
      setRuta([]);
      setCompartir(false);
      track.metros = 0;
      track.last = null;
      track.puntos = [];
      elapsedBaseRef.current = 0;
      segStartRef.current = null;
      (async () => {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (!vivo) return;
        if (status !== "granted") {
          setFase("denegado");
          return;
        }
        // No arrancamos solos: quedamos "listos" para que elija el tipo y toque Iniciar.
        setFase("listo");
      })();
    }
    return () => {
      vivo = false;
      track.activo = false;
      if (timerRef.current) clearInterval(timerRef.current);
      detenerFuentes(subRef);
      terminarCaminataLA(); // al cerrar la caminata, cerramos la tarjeta
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Al volver del fondo, sincronizamos al toque (el interval no corre suspendido).
  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") sincronizar();
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pausar = async () => {
    await cortarTramo();
    setFase("pausado");
  };
  const reanudar = () => {
    arrancarTracking();
  };
  const finalizar = async () => {
    await cortarTramo();
    terminarCaminataLA(); // termina la Live Activity
    // Guardado AUTOMÁTICO apenas finalizás: queda en el historial aunque cierres la app.
    onGuardar?.({ metros: Math.round(track.metros), secs, ruta: track.puntos.slice(), tipo, kcal });
    setFase("resumen");
  };
  const act = ACTIVIDADES.find((a) => a.key === tipo) || ACTIVIDADES[0];
  const km = metros / 1000;
  const ritmo = km > 0.02 && secs > 0 ? secs / 60 / km : 0; // min/km
  const vel = secs > 0 ? km / (secs / 3600) : 0; // km/h
  const kcal = Math.round(act.met * (pesoKg || 70) * (secs / 3600)); // MET × peso × horas
  const ultimoPunto = ruta.length ? ruta[ruta.length - 1] : null;

  const infoActividad = () => {
    Alert.alert(
      "¿Qué actividad elegir?",
      "Elegí según lo que hacés:\n\nCaminata — paso tranquilo.\nCarrera — si corrés (con o sin pausas de caminata, va como Carrera).\nBici.\n\nLa distancia y el tiempo se miden igual en las 3 (por GPS). Lo que cambia son las CALORÍAS: correr quema más del doble que caminar. Si corrés y elegís Caminata, te cuenta de menos.\n\nSi hacés mitad y mitad, elegí Carrera.",
      [{ text: "Entendido" }]
    );
  };

  // El mapa sigue tu posición (punto verde) mientras caminás.
  useEffect(() => {
    if (!ultimoPunto || !mapRef.current) return;
    if (fase === "activo" || fase === "pausado") {
      mapRef.current.animateCamera({ center: ultimoPunto }, { duration: 600 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ultimoPunto?.latitude, ultimoPunto?.longitude, fase]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.safe, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={onClose}
            hitSlop={10}
            style={styles.headBtn}
            accessibilityRole="button"
            accessibilityLabel="Cerrar"
          >
            <Ionicons name="close" size={17} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.title} numberOfLines={1}>
            Actividad
          </Text>
          {fase === "permiso" || fase === "denegado" ? null : fase === "listo" ? (
            <View style={styles.estado}>
              <Ionicons name="location-outline" size={13} color={colors.green} />
              <Text style={styles.estadoTxt}>GPS listo</Text>
            </View>
          ) : fase !== "resumen" ? (
            <View style={styles.estado}>
              <View style={[styles.estadoDot, fase === "pausado" && styles.estadoDotPausa]} />
              <Text style={[styles.estadoTxt, fase === "pausado" && styles.estadoTxtPausa]}>
                {fase === "activo" ? "En curso" : "En pausa"}
              </Text>
            </View>
          ) : (
            <View style={styles.estado}>
              <Ionicons name="checkmark" size={14} color={colors.green} />
              <Text style={styles.estadoTxt}>Guardada</Text>
            </View>
          )}
        </View>

        {fase === "permiso" ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.green} />
            <Text style={styles.hint}>Preparando el GPS…</Text>
          </View>
        ) : fase === "denegado" ? (
          <View style={styles.center}>
            <Ionicons name="location-outline" size={30} color={colors.muted} />
            <Text style={styles.hint}>
              Necesitamos permiso de ubicación para medir tu caminata. Podés activarlo en los
              ajustes del teléfono.
            </Text>
          </View>
        ) : (
          <View style={styles.body}>
            <View style={styles.mapWrap}>
              {Platform.OS === "android" ? (
                <View style={styles.mapSoon}>
                  <Ionicons name="map-outline" size={26} color={colors.muted} />
                  <Text style={styles.mapSoonText}>Mapa próximamente en Android</Text>
                  <Text style={styles.mapSoonSub}>Por ahora disponible solo en iOS</Text>
                </View>
              ) : (
                <>
              <MapView
                ref={mapRef}
                style={styles.map}
                initialRegion={REGION_DEFAULT}
                userInterfaceStyle={isDark ? "dark" : "light"}
                showsUserLocation={false}
                showsMyLocationButton={false}
                toolbarEnabled={false}
                pitchEnabled={false}
                rotateEnabled={false}
              >
                {ruta.length > 1 ? (
                  <Polyline
                    coordinates={ruta}
                    strokeColor={colors.greenBright}
                    strokeWidth={4}
                    lineCap="round"
                    lineJoin="round"
                  />
                ) : null}
                {ultimoPunto ? (
                  <Marker coordinate={ultimoPunto} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>
                    <View style={styles.dotOuter}>
                      <View style={styles.dotInner} />
                    </View>
                  </Marker>
                ) : null}
              </MapView>
              {isDark ? <View pointerEvents="none" style={styles.mapDim} /> : null}
                </>
              )}
            </View>

            <View style={[styles.panel, { paddingBottom: Math.max(insets.bottom, 16) }]}>
              <View style={styles.selectorRow}>
                <View style={styles.actSelector}>
                  {ACTIVIDADES.map((a) => {
                    const on = tipo === a.key;
                    return (
                      <TouchableOpacity
                        key={a.key}
                        style={[styles.actChip, on && styles.actChipOn]}
                        onPress={() => setTipo(a.key)}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                      >
                        <MaterialCommunityIcons name={a.icon} size={15} color={on ? VERDE_TXT : colors.muted} />
                        <Text style={[styles.actLabel, on && styles.actLabelOn]} numberOfLines={1}>
                          {a.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <TouchableOpacity
                  style={styles.infoBtn}
                  onPress={infoActividad}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="¿Qué actividad elegir?"
                >
                  <Ionicons name="information-circle-outline" size={18} color={colors.text} />
                </TouchableOpacity>
              </View>

              <View style={styles.kmRow}>
                <Text style={styles.kmBig}>{km.toFixed(2).replace(".", ",")}</Text>
                <Text style={styles.kmUnit}>km</Text>
              </View>

              <View style={styles.tiles}>
                <View style={styles.tile}>
                  <Text style={styles.tileNum}>{fmtTiempo(secs)}</Text>
                  <Text style={styles.tileLbl}>tiempo</Text>
                </View>
                <View style={[styles.tile, styles.tileMedio]}>
                  {act.metrica === "velocidad" ? (
                    <>
                      <Text style={styles.tileNum}>{vel > 0 ? vel.toFixed(1).replace(".", ",") : "—"}</Text>
                      <Text style={styles.tileLbl}>km/h</Text>
                    </>
                  ) : (
                    <>
                      <Text style={styles.tileNum}>{ritmo > 0 ? ritmo.toFixed(1).replace(".", ",") : "—"}</Text>
                      <Text style={styles.tileLbl}>min/km</Text>
                    </>
                  )}
                </View>
                <View style={[styles.tile, styles.tileMedio]}>
                  <Text style={styles.tileNum}>{kcal > 0 ? kcal.toLocaleString("es-AR") : "—"}</Text>
                  <Text style={styles.tileLbl}>kcal</Text>
                </View>
              </View>

            {fase === "listo" ? (
              <View style={styles.acciones}>
                <TouchableOpacity style={[styles.btn, styles.btnPrim]} onPress={arrancarTracking} accessibilityRole="button">
                  <Ionicons name="play-outline" size={17} color={VERDE_TXT} />
                  <Text style={styles.btnPrimText}>Iniciar {act.label.toLowerCase()}</Text>
                </TouchableOpacity>
              </View>
            ) : fase === "activo" ? (
              <View style={styles.acciones}>
                <TouchableOpacity style={[styles.btn, styles.btnSec]} onPress={pausar} accessibilityRole="button">
                  <Ionicons name="pause-outline" size={17} color={colors.text} />
                  <Text style={styles.btnSecText}>Pausar</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.btn, styles.btnStop]} onPress={finalizar} accessibilityRole="button">
                  <Ionicons name="stop-outline" size={17} color="#fff" />
                  <Text style={styles.btnStopText}>Finalizar</Text>
                </TouchableOpacity>
              </View>
            ) : fase === "pausado" ? (
              <View style={styles.acciones}>
                <TouchableOpacity style={[styles.btn, styles.btnPrim]} onPress={reanudar} accessibilityRole="button">
                  <Ionicons name="play-outline" size={17} color={VERDE_TXT} />
                  <Text style={styles.btnPrimText}>Reanudar</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.btn, styles.btnStop]} onPress={finalizar} accessibilityRole="button">
                  <Ionicons name="stop-outline" size={17} color="#fff" />
                  <Text style={styles.btnStopText}>Finalizar</Text>
                </TouchableOpacity>
              </View>
            ) : fase === "resumen" ? (
              <View style={styles.acciones}>
                {COMPARTIR_IMAGEN_HABILITADO ? (
                  <TouchableOpacity
                    style={[styles.btn, styles.btnSec]}
                    onPress={() => setCompartirImgOpen(true)}
                    accessibilityRole="button"
                    accessibilityLabel="Compartir imagen del recorrido"
                  >
                    <Ionicons name="image-outline" size={16} color={colors.text} />
                    <Text style={styles.btnSecText} numberOfLines={1}>
                      Compartir imagen
                    </Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity style={[styles.btn, styles.btnPrim]} onPress={onClose} accessibilityRole="button">
                  <Text style={styles.btnPrimText}>Listo</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            {fase === "listo" ? (
              <Text style={styles.resumenTxt}>
                Elegí la actividad y tocá Iniciar cuando quieras empezar.
              </Text>
            ) : fase === "resumen" ? (
              <Text style={styles.resumenTxt}>
                ¡Buena {act.label.toLowerCase()}! Ya quedó guardada en tu historial.
              </Text>
            ) : enFondo ? (
              <Text style={styles.resumenTxt}>
                Podés bloquear el teléfono o usar otras apps: la actividad sigue midiéndose. Volvé
                acá para pausar o finalizar.
              </Text>
            ) : (
              <Text style={styles.resumenTxt}>
                Para que siga midiéndose con la pantalla bloqueada, permití “Ubicación: Siempre” en
                los ajustes del teléfono. Por ahora, mantené la app abierta.
              </Text>
            )}
            </View>
          </View>
        )}
      </View>

      <CompartirActividadModal
        visible={compartirImgOpen}
        actividad={{ tipo, metros: Math.round(metros), secs, kcal, ruta }}
        onClose={() => setCompartirImgOpen(false)}
      />
    </Modal>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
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
    title: { flex: 1, color: colors.text, fontSize: 16, fontWeight: "500" },
    center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 32 },
    hint: { color: colors.muted, fontSize: 13, fontWeight: "400", lineHeight: 19, textAlign: "center" },

    body: { flex: 1 },
    mapWrap: {
      flex: 1,
      minHeight: 170,
      marginHorizontal: 16,
      marginTop: 2,
      borderRadius: 12,
      overflow: "hidden",
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    map: { flex: 1 },
    mapDim: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.28)" },
    mapSoon: { flex: 1, alignItems: "center", justifyContent: "center", gap: 5, padding: 20 },
    mapSoonText: { color: colors.text, fontSize: 13.5, fontWeight: "500" },
    mapSoonSub: { color: colors.muted, fontSize: 12, fontWeight: "400" },
    dotOuter: {
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: "rgba(93,199,45,0.30)",
      alignItems: "center",
      justifyContent: "center",
    },
    dotInner: {
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: colors.greenBright,
      borderWidth: 2,
      borderColor: "#fff",
    },
    panel: { paddingHorizontal: 16, paddingTop: 12, gap: 10 },

    selectorRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    // Tipo de actividad: un solo bloque de tres partes iguales
    actSelector: {
      flex: 1,
      flexDirection: "row",
      gap: 3,
      padding: 3,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
    },
    actChip: {
      flex: 1,
      minWidth: 0,
      height: 32,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 5,
      paddingHorizontal: 4,
      borderRadius: 7,
    },
    actChipOn: { backgroundColor: VERDE },
    actLabel: { flexShrink: 1, color: colors.muted, fontSize: 12.5, fontWeight: "400" },
    actLabelOn: { color: VERDE_TXT, fontWeight: "500" },
    infoBtn: {
      width: 40,
      height: 40,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      alignItems: "center",
      justifyContent: "center",
    },

    estado: { flexDirection: "row", alignItems: "center", gap: 6 },
    estadoDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.greenBright },
    estadoDotPausa: { backgroundColor: AMBAR },
    estadoTxt: { color: colors.green, fontSize: 12.5, fontWeight: "400" },
    estadoTxtPausa: { color: AMBAR },

    kmRow: { flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 6 },
    kmBig: {
      color: colors.text,
      fontSize: 50,
      fontWeight: "400",
      letterSpacing: 0.5,
      fontVariant: ["tabular-nums"],
    },
    kmUnit: { color: colors.muted, fontSize: 15, fontWeight: "400", marginBottom: 10 },

    // Tiempo / ritmo / calorías: una franja con divisiones, sin tarjetas sueltas
    tiles: {
      flexDirection: "row",
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
    },
    tile: { flex: 1, minWidth: 0, alignItems: "center", gap: 1, paddingVertical: 9, paddingHorizontal: 4 },
    tileMedio: { borderLeftWidth: 1, borderLeftColor: colors.cardBorder },
    tileNum: { color: colors.text, fontSize: 18, fontWeight: "500", fontVariant: ["tabular-nums"] },
    tileLbl: { color: colors.muted, fontSize: 11, fontWeight: "400" },

    acciones: { flexDirection: "row", gap: 8, marginTop: 2 },
    btn: {
      flex: 1,
      minWidth: 0,
      height: 46,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 7,
      paddingHorizontal: 10,
      borderRadius: 10,
    },
    btnSec: { borderWidth: 1, borderColor: colors.cardBorder },
    btnSecText: { flexShrink: 1, color: colors.text, fontSize: 14, fontWeight: "500" },
    btnPrim: { backgroundColor: VERDE },
    btnPrimText: { color: VERDE_TXT, fontSize: 14.5, fontWeight: "500" },
    btnStop: { backgroundColor: ROJO },
    btnStopText: { color: "#fff", fontSize: 14.5, fontWeight: "500" },
    resumenTxt: { color: colors.muted, fontSize: 12, fontWeight: "400", lineHeight: 17, textAlign: "center" },
  });
