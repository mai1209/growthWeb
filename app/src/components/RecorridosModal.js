import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, TouchableOpacity, Modal, ScrollView, StyleSheet, Platform, ActivityIndicator } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import MapView, { Polyline, Marker } from "react-native-maps";
import CalendarioFechas from "./CalendarioFechas";
import { useTheme } from "../theme";
import { COMPARTIR_IMAGEN_HABILITADO } from "../config";
import CompartirActividadModal from "./CompartirActividadModal";
import { firmaDe, rutaDe, tieneRuta } from "../utils/recorridos";

const REGION_DEFAULT = { latitude: -31.6333, longitude: -60.7, latitudeDelta: 0.02, longitudeDelta: 0.02 };
const fmtFecha = (k) =>
  new Date(`${k}T00:00:00`).toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "short" });
const TIPO_NOMBRE = { caminata: "Caminata", carrera: "Carrera", bici: "Bici" };
const tipoNombre = (c) => TIPO_NOMBRE[c?.tipo] || "Caminata";
const coma = (n, dec) => Number(n).toFixed(dec).replace(".", ",");
const mesNombre = (ym) => {
  const t = new Date(`${ym}-01T00:00:00`).toLocaleDateString("es-AR", { month: "long", year: "numeric" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

// Visor de recorridos guardados (mapa con el trazado + calendario para buscar).
// `caminatas` trae todo el historial; el trazado de cada una puede venir ya
// cargado o pedirse al servidor por mes con `cargarMes("YYYY-MM")`.
export default function RecorridosModal({ visible, onClose, caminatas, cargarMes }) {
  const { colors, isDark } = useTheme();
  const styles = makeStyles(colors);
  const insets = useSafeAreaInsets();
  const mapRef = useRef(null);

  const conRuta = useMemo(() => (caminatas || []).filter(tieneRuta), [caminatas]);
  // El elegido se recuerda por su firma: la lista puede crecer mientras se mira.
  const [selFirma, setSelFirma] = useState(null);
  const [listaAbierta, setListaAbierta] = useState(false); // "Todos los recorridos": calendario
  const [mesVisto, setMesVisto] = useState(""); // "YYYY-MM" que muestra el calendario
  const [diaVisto, setDiaVisto] = useState(""); // día elegido en el calendario
  const [compartirOpen, setCompartirOpen] = useState(false);
  const [meses, setMeses] = useState({}); // mes pedido -> "cargando" | "ok" | "error"
  const mesesRef = useRef({});
  const idx = Math.max(0, conRuta.findIndex((c) => firmaDe(c) === selFirma));

  const pedirMes = (mes, forzar = false) => {
    if (!cargarMes) return;
    const estado = mesesRef.current[mes];
    if (estado === "cargando" || (!forzar && (estado === "ok" || estado === "error"))) return;
    const marcar = (v) => {
      mesesRef.current = { ...mesesRef.current, [mes]: v };
      setMeses(mesesRef.current);
    };
    marcar("cargando");
    Promise.resolve()
      .then(() => cargarMes(mes))
      .then(
        () => marcar("ok"),
        () => marcar("error")
      );
  };

  useEffect(() => {
    if (!visible) return;
    setSelFirma(conRuta[0] ? firmaDe(conRuta[0]) : null);
    setListaAbierta(false);
    // Lo que falló la vez anterior se vuelve a intentar al abrir.
    mesesRef.current = Object.fromEntries(Object.entries(mesesRef.current).filter(([, v]) => v !== "error"));
    setMeses(mesesRef.current);
    // Un servidor viejo no avisa qué recorridos tienen trazado: se los pedimos
    // todos juntos una vez, como se hacía antes.
    if (!(caminatas || []).some((c) => c && "conRuta" in c)) pedirMes("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Recorridos del mes que muestra el calendario y del día elegido.
  const delMes = useMemo(
    () => conRuta.filter((c) => String(c.fecha || "").slice(0, 7) === mesVisto),
    [conRuta, mesVisto]
  );
  const kmDelMes = delMes.reduce((a, c) => a + (Number(c.metros) || 0), 0) / 1000;
  const delDia = useMemo(
    () => conRuta.map((c, i) => ({ c, i })).filter(({ c }) => c.fecha === diaVisto),
    [conRuta, diaVisto]
  );

  const abrirLista = () => {
    const f = conRuta[idx]?.fecha || "";
    setDiaVisto(f);
    setMesVisto(f.slice(0, 7));
    setListaAbierta(true);
  };
  // Al pasar de mes queda elegido el último día con recorrido de ese mes.
  const cambiarMes = (ym) => {
    setMesVisto(ym);
    const ultimo = conRuta.find((c) => String(c.fecha || "").slice(0, 7) === ym);
    setDiaVisto(ultimo ? ultimo.fecha : "");
  };

  const elegir = (i) => {
    if (conRuta[i]) setSelFirma(firmaDe(conRuta[i]));
    setListaAbierta(false);
  };
  const sel = conRuta[idx];
  const rutaSel = rutaDe(sel);
  const mesSel = String(sel?.fecha || "").slice(0, 7);
  const estadoMesSel = meses[mesSel];

  // Si el elegido todavía no tiene el trazado en el teléfono, se pide su mes.
  useEffect(() => {
    if (visible && sel && !rutaSel && mesSel) pedirMes(mesSel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, selFirma, !!rutaSel, mesSel]);
  const kmSel = sel ? sel.metros / 1000 : 0;
  const minSel = sel ? Math.floor((sel.secs || 0) / 60) : 0;
  const ritmoSel = sel && kmSel > 0.02 && sel.secs > 0 ? sel.secs / 60 / kmSel : 0;
  const kcalSel = sel ? Math.round(Number(sel.kcal) || 0) : 0;
  const tiles = sel
    ? [
        { num: coma(kmSel, 2), lbl: "km" },
        { num: String(minSel), lbl: "min" },
        { num: ritmoSel > 0 ? coma(ritmoSel, 1) : "—", lbl: "min/km" },
        ...(kcalSel > 0 ? [{ num: kcalSel.toLocaleString("es-AR"), lbl: "kcal" }] : []),
      ]
    : [];

  const ajustar = () => {
    if (!mapRef.current || !rutaSel) return;
    const lats = rutaSel.map((p) => p.latitude);
    const lngs = rutaSel.map((p) => p.longitude);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    // Zoom mínimo (~800 m) para que se vean las calles aunque el recorrido sea
    // muy corto; para recorridos largos encuadra con un margen (1.6x).
    const MIN_DELTA = 0.008;
    const latDelta = Math.max((maxLat - minLat) * 1.6, MIN_DELTA);
    const lngDelta = Math.max((maxLng - minLng) * 1.6, MIN_DELTA);
    mapRef.current.animateToRegion(
      {
        latitude: (minLat + maxLat) / 2,
        longitude: (minLng + maxLng) / 2,
        latitudeDelta: latDelta,
        longitudeDelta: lngDelta,
      },
      350
    );
  };

  // Al cambiar de recorrido reencuadra el mapa. Va en un efecto para que use el
  // recorrido nuevo (llamarlo en el mismo toque encuadraba el anterior).
  useEffect(() => {
    if (!visible || listaAbierta) return undefined;
    const t = setTimeout(ajustar, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selFirma, listaAbierta, visible, !!rutaSel]);

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.safe, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={onClose}
            hitSlop={10}
            style={styles.headBtn}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <Ionicons name="chevron-back" size={18} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.title} numberOfLines={1}>
            {listaAbierta ? "Todos los recorridos" : "Recorridos"}
          </Text>
          {conRuta.length > 1 ? (
            <TouchableOpacity
              onPress={() => (listaAbierta ? setListaAbierta(false) : abrirLista())}
              hitSlop={10}
              style={[styles.headBtn, listaAbierta && styles.headBtnOn]}
              accessibilityRole="button"
              accessibilityLabel={listaAbierta ? "Volver al mapa" : "Ver todos los recorridos"}
              accessibilityState={{ expanded: listaAbierta }}
            >
              <Ionicons
                name={listaAbierta ? "map-outline" : "calendar-outline"}
                size={17}
                color={listaAbierta ? colors.green : colors.text}
              />
            </TouchableOpacity>
          ) : null}
        </View>

        {!conRuta.length ? (
          <View style={styles.center}>
            <Ionicons name="map-outline" size={30} color={colors.muted} />
            <Text style={styles.hintTitulo}>Todavía no hay recorridos</Text>
            <Text style={styles.hint}>
              Iniciá una actividad con GPS desde Movilidad y el trazado va a aparecer acá.
            </Text>
          </View>
        ) : listaAbierta ? (
          <ScrollView contentContainerStyle={[styles.listaScroll, { paddingBottom: insets.bottom + 24 }]}>
            <CalendarioFechas
              fechaSel={diaVisto}
              tieneDatos={(k) => conRuta.some((c) => c.fecha === k)}
              onSelect={setDiaVisto}
              onCambiarMes={cambiarMes}
            />
            <Text style={styles.mesResumen}>
              {delMes.length
                ? `${mesNombre(mesVisto)}: ${delMes.length === 1 ? "1 recorrido" : `${delMes.length} recorridos`} · ${coma(kmDelMes, 1)} km`
                : `${mesNombre(mesVisto)}: sin recorridos guardados.`}
            </Text>

            {diaVisto ? (
              <View style={styles.dia}>
                <Text style={styles.diaTitulo}>{fmtFecha(diaVisto)}</Text>
                {delDia.length ? (
                  <View style={styles.diaCaja}>
                    {delDia.map(({ c, i }, n) => (
                      <TouchableOpacity
                        key={i}
                        style={[styles.item, n > 0 && styles.itemSep, i === idx && styles.itemOn]}
                        onPress={() => elegir(i)}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        accessibilityState={{ selected: i === idx }}
                        accessibilityLabel={`${tipoNombre(c)} del ${fmtFecha(c.fecha)}, ${coma(c.metros / 1000, 1)} km. Ver en el mapa`}
                      >
                        <View style={styles.itemInfo}>
                          <Text style={[styles.itemTipo, i === idx && styles.itemTxtOn]} numberOfLines={1}>
                            {tipoNombre(c)}
                          </Text>
                          <Text style={styles.itemFecha} numberOfLines={1}>
                            {Math.floor((c.secs || 0) / 60)} min
                            {Number(c.kcal) > 0 ? ` · ${Math.round(Number(c.kcal)).toLocaleString("es-AR")} kcal` : ""}
                          </Text>
                        </View>
                        <Text style={[styles.itemKm, i === idx && styles.itemTxtOn]}>{coma(c.metros / 1000, 2)} km</Text>
                        <Ionicons name="chevron-forward" size={14} color={i === idx ? colors.green : colors.muted} />
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : (
                  <Text style={styles.diaVacio}>Ese día no guardaste recorridos. Los días con punto sí tienen.</Text>
                )}
              </View>
            ) : delMes.length ? (
              <Text style={styles.diaVacio}>Tocá un día con punto para ver lo que hiciste.</Text>
            ) : null}
          </ScrollView>
        ) : (
          <>
            <View style={styles.mapWrap}>
              {!rutaSel ? (
                // El trazado de este recorrido todavía no está en el teléfono.
                <View style={styles.mapSoon}>
                  {estadoMesSel === "error" || estadoMesSel === "ok" ? (
                    <>
                      <Ionicons name="cloud-offline-outline" size={26} color={colors.muted} />
                      <Text style={styles.mapSoonText}>No se pudo cargar el recorrido</Text>
                      <Text style={styles.mapSoonSub}>Revisá la conexión y probá de nuevo.</Text>
                      <TouchableOpacity
                        style={styles.reintentarBtn}
                        onPress={() => pedirMes(mesSel, true)}
                        accessibilityRole="button"
                      >
                        <Ionicons name="refresh" size={14} color={colors.text} />
                        <Text style={styles.compartirText}>Reintentar</Text>
                      </TouchableOpacity>
                    </>
                  ) : (
                    <>
                      <ActivityIndicator color={colors.greenBright} />
                      <Text style={styles.mapSoonSub}>Cargando recorrido…</Text>
                    </>
                  )}
                </View>
              ) : Platform.OS === "android" ? (
                <View style={styles.mapSoon}>
                  <Ionicons name="map-outline" size={28} color={colors.muted} />
                  <Text style={styles.mapSoonText}>Mapa próximamente en Android</Text>
                  <Text style={styles.mapSoonSub}>Por ahora disponible solo en iOS</Text>
                </View>
              ) : (
                <>
                  <MapView
                    ref={mapRef}
                    style={styles.map}
                    initialRegion={
                      rutaSel[0] ? { ...rutaSel[0], latitudeDelta: 0.01, longitudeDelta: 0.01 } : REGION_DEFAULT
                    }
                    onMapReady={() => {
                      ajustar();
                      // Nudge: con Nueva Arquitectura, Apple Maps a veces no pinta los
                      // tiles hasta un segundo cambio de región. Reajustamos al toque.
                      setTimeout(ajustar, 600);
                    }}
                    userInterfaceStyle={isDark ? "dark" : "light"}
                    pitchEnabled={false}
                    rotateEnabled={false}
                    toolbarEnabled={false}
                  >
                    <Polyline
                      coordinates={rutaSel}
                      strokeColor={colors.greenBright}
                      strokeWidth={4}
                      lineCap="round"
                      lineJoin="round"
                    />
                    <Marker coordinate={rutaSel[0]} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>
                      <View style={styles.dotStart} />
                    </Marker>
                    <Marker
                      coordinate={rutaSel[rutaSel.length - 1]}
                      anchor={{ x: 0.5, y: 0.5 }}
                      tracksViewChanges={false}
                    >
                      <View style={styles.dotEnd}>
                        <View style={styles.dotEndInner} />
                      </View>
                    </Marker>
                  </MapView>
                  {isDark ? <View pointerEvents="none" style={styles.mapDim} /> : null}
                </>
              )}
            </View>

            <View style={styles.selHead}>
              <View style={styles.selInfo}>
                <Text style={styles.selTipo} numberOfLines={1}>
                  {tipoNombre(sel)}
                </Text>
                <Text style={styles.selFecha} numberOfLines={1}>
                  {fmtFecha(sel.fecha)}
                </Text>
              </View>
              {COMPARTIR_IMAGEN_HABILITADO ? (
                <TouchableOpacity
                  style={[styles.compartirBtn, !rutaSel && { opacity: 0.4 }]}
                  onPress={() => setCompartirOpen(true)}
                  disabled={!rutaSel}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Compartir imagen del recorrido"
                  accessibilityState={{ disabled: !rutaSel }}
                >
                  <Ionicons name="image-outline" size={15} color={colors.text} />
                  <Text style={styles.compartirText}>Compartir imagen</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <View style={styles.tiles}>
              {tiles.map((t, i) => (
                <View key={t.lbl} style={[styles.tile, i > 0 && styles.tileMedio]}>
                  <Text style={styles.tileNum} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                    {t.num}
                  </Text>
                  <Text style={styles.tileLbl}>{t.lbl}</Text>
                </View>
              ))}
            </View>

            {conRuta.length < 2 ? <View style={{ height: insets.bottom + 16 }} /> : null}
            <View style={[styles.navRow, { paddingBottom: insets.bottom + 14 }, conRuta.length < 2 && { display: "none" }]}>
              <TouchableOpacity
                style={[styles.navBtn, idx >= conRuta.length - 1 && styles.navBtnOff]}
                disabled={idx >= conRuta.length - 1}
                onPress={() => elegir(idx + 1)}
                accessibilityRole="button"
                accessibilityLabel="Recorrido anterior"
              >
                <Ionicons name="chevron-back" size={15} color={colors.text} />
                <Text style={styles.navText}>Anterior</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.navBtn, styles.navBtnTodos]}
                onPress={abrirLista}
                accessibilityRole="button"
                accessibilityLabel="Ver todos los recorridos"
              >
                <Ionicons name="calendar-outline" size={15} color={colors.text} />
                <Text style={styles.navText} numberOfLines={1}>
                  Ver todos · {conRuta.length}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.navBtn, idx <= 0 && styles.navBtnOff]}
                disabled={idx <= 0}
                onPress={() => elegir(idx - 1)}
                accessibilityRole="button"
                accessibilityLabel="Recorrido siguiente"
              >
                <Text style={styles.navText}>Siguiente</Text>
                <Ionicons name="chevron-forward" size={15} color={colors.text} />
              </TouchableOpacity>
            </View>
          </>
        )}
      </View>

      <CompartirActividadModal
        visible={compartirOpen}
        actividad={
          sel
            ? { tipo: sel.tipo, metros: sel.metros, secs: sel.secs, kcal: sel.kcal, ruta: rutaSel || [] }
            : {}
        }
        onClose={() => setCompartirOpen(false)}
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
    headBtnOn: { borderColor: colors.greenBorder, backgroundColor: colors.greenSoft },
    title: { flex: 1, color: colors.text, fontSize: 16, fontWeight: "500" },
    center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 32 },
    hintTitulo: { color: colors.text, fontSize: 14, fontWeight: "500", marginTop: 4 },
    hint: { color: colors.muted, fontSize: 12.5, fontWeight: "400", lineHeight: 18, textAlign: "center" },

    // Todos los recorridos: calendario del mes + lo que hiciste el día elegido
    listaScroll: { paddingHorizontal: 16, paddingTop: 2, gap: 10 },
    mesResumen: { color: colors.muted, fontSize: 12, fontWeight: "400" },
    dia: { gap: 7, marginTop: 6 },
    diaTitulo: { color: colors.text, fontSize: 14, fontWeight: "500", textTransform: "capitalize" },
    diaCaja: { borderWidth: 1, borderColor: colors.cardBorder, borderRadius: 10, overflow: "hidden" },
    diaVacio: { color: colors.muted, fontSize: 12.5, fontWeight: "400", lineHeight: 18 },
    item: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 12 },
    itemSep: { borderTopWidth: 1, borderTopColor: colors.cardBorder },
    itemOn: { backgroundColor: colors.greenSoft },
    itemInfo: { flex: 1, minWidth: 0, gap: 1 },
    itemTipo: { color: colors.text, fontSize: 13.5, fontWeight: "500" },
    itemFecha: { color: colors.muted, fontSize: 11.5, fontWeight: "400" },
    itemKm: { color: colors.text, fontSize: 13.5, fontWeight: "500" },
    itemTxtOn: { color: colors.green },

    // El mapa se queda con el alto que sobra: en pantallas chicas se achica él
    // y los datos de abajo nunca quedan cortados.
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
    mapDim: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.12)" },
    mapSoon: { flex: 1, alignItems: "center", justifyContent: "center", gap: 5, padding: 20 },
    mapSoonText: { color: colors.text, fontSize: 14, fontWeight: "500", textAlign: "center" },
    mapSoonSub: { color: colors.muted, fontSize: 12, fontWeight: "400", textAlign: "center" },

    selHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 10,
    },
    selInfo: { flex: 1, minWidth: 0, gap: 1 },
    selTipo: { color: colors.text, fontSize: 15, fontWeight: "500" },
    selFecha: { color: colors.muted, fontSize: 12, fontWeight: "400", textTransform: "capitalize" },
    compartirBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 10,
      height: 34,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
    },
    compartirText: { color: colors.text, fontSize: 12, fontWeight: "400" },
    reintentarBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 12,
      height: 34,
      marginTop: 6,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
    },

    tiles: {
      flexDirection: "row",
      marginHorizontal: 16,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
    },
    tile: { flex: 1, minWidth: 0, alignItems: "center", gap: 1, paddingVertical: 10, paddingHorizontal: 4 },
    tileMedio: { borderLeftWidth: 1, borderLeftColor: colors.cardBorder },
    tileNum: { color: colors.text, fontSize: 18, fontWeight: "500" },
    tileLbl: { color: colors.muted, fontSize: 11, fontWeight: "400" },

    navRow: { flexDirection: "row", gap: 7, paddingHorizontal: 16, paddingTop: 12 },
    navBtn: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      height: 38,
      paddingHorizontal: 6,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      backgroundColor: colors.card,
    },
    navBtnTodos: { flex: 1.25 },
    navBtnOff: { opacity: 0.35 },
    navText: { flexShrink: 1, color: colors.text, fontSize: 12, fontWeight: "400" },

    dotStart: {
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: "#fff",
      borderWidth: 2.5,
      borderColor: colors.greenBright,
    },
    dotEnd: {
      width: 20,
      height: 20,
      borderRadius: 10,
      backgroundColor: "rgba(93,199,45,0.30)",
      alignItems: "center",
      justifyContent: "center",
    },
    dotEndInner: {
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: colors.greenBright,
      borderWidth: 2,
      borderColor: "#fff",
    },
  });
