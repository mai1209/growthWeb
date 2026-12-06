// Lobby — pantalla de entrada. Las secciones y GROWTH PRO van en columna, cada
// una en una franja con el degradado de la marca. Tocás → entrás.
// Quien lo prende en Ajustes ve además, arriba, una tarjeta para seguir en la
// última sección que usó (con su dato del día). "¿Qué incluye cada sección?"
// abre la descripción de todas.
import React, { useCallback, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Image,
  Linking,
  Modal,
  StyleSheet,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { useFonts } from "expo-font";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Defs, LinearGradient, Stop, Rect } from "react-native-svg";
import * as SecureStore from "expo-secure-store";
import {
  authService,
  metaService,
  movimientoService,
  saludService,
  timeEntryService,
} from "../api";
import { ULTIMO_KEY, leerAtajo } from "../utils/lobbyPrefs";
import {
  filterMovimientosByCurrency,
  formatMoney,
  isSameMonth,
  summarizeByType,
} from "../utils/finance";

const BG = "#071821"; // teal oscuro del tema, como el resto de la app
const VERDE = "#75f94c";
const OSCURO = "#0b1f12"; // texto sobre el verde
const LINEA = "#1d3540";
const MUTED = "#8fa1a6";

// `grupo` es el id en NAV_GROUPS: define qué secciones muestra la barra inferior.
// Los colores son los de la marca (verde, rojo, mostaza, oliva).
const SECCIONES = [
  {
    grupo: "finanzas",
    titulo: "Finanzas",
    corto: "Finanzas",
    glyph: "$",
    color: VERDE,
    resumen: "Saldo, gastos y deudas",
    desc: "Poné orden en tus finanzas. Administrá caja en pesos y en dólares, deudas y ahorros. Dividí gastos con un grupo, filtrá, mirá tus métricas y armá tu lista de compras.",
  },
  {
    grupo: "desarrollo",
    titulo: "Desarrollo personal",
    corto: "Desarrollo",
    icon: "trending-up-outline",
    color: "#e03625",
    resumen: "Metas, tareas y hábitos",
    desc: "Ordená tu vida: metas, tareas diarias y programadas, notas, journaling, afirmaciones y pomodoro para aprovechar tu tiempo.",
  },
  {
    grupo: "salud",
    titulo: "Salud",
    corto: "Salud",
    icon: "heart-outline",
    color: "#b68b35",
    resumen: "Pasos, gym y comidas",
    desc: "Seguí tus pasos diarios, iniciá recorridos y compartilos, contá calorías, ordená tu rutina de gimnasio y mirá tu progreso.",
  },
  {
    grupo: "coworking",
    titulo: "Co-working",
    corto: "Co-working",
    icon: "people-outline",
    color: "#a3ab3c",
    resumen: "Horas y proyectos",
    desc: "Registrá tus horas y organizá el trabajo en un tablero: por hacer, en progreso, en revisión y hecho.",
  },
];

const PRO = {
  grupo: "pro",
  titulo: "GROWTH PRO",
  resumen: "Todas las secciones juntas",
  desc: "La app en su forma tradicional, con todas las herramientas en un solo lugar.",
};

const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Dato del día de cada sección para la tarjeta grande. Si algo falla o no hay
// nada para mostrar devuelve null y la tarjeta muestra el resumen de la sección.
const cargarDato = async (grupo) => {
  if (grupo === "finanzas") {
    const { data } = await movimientoService.getAll();
    const pesos = filterMovimientosByCurrency(Array.isArray(data) ? data : [], "ARS");
    const delMes = pesos.filter((m) => isSameMonth(m.fecha)).length;
    return {
      numero: formatMoney(summarizeByType(pesos).total, "ARS"),
      detalle: `saldo total · ${delMes} ${delMes === 1 ? "movimiento" : "movimientos"} este mes`,
    };
  }
  if (grupo === "desarrollo") {
    const { data } = await metaService.getAll();
    const activas = (Array.isArray(data) ? data : []).filter((m) => m.estado === "activa").length;
    if (!activas) return null;
    return { numero: String(activas), detalle: activas === 1 ? "meta en curso" : "metas en curso" };
  }
  if (grupo === "salud") {
    const { data } = await saludService.get();
    const hoy = dayKey(new Date());
    const pasos = (Number(data?.pasos?.[hoy]) || 0) + (Number(data?.pasosManual?.[hoy]) || 0);
    if (!pasos) return null;
    return { numero: pasos.toLocaleString("es-AR"), detalle: "pasos hoy" };
  }
  if (grupo === "coworking") {
    const { data } = await timeEntryService.getAll();
    const hoy = dayKey(new Date());
    const segundos = (Array.isArray(data) ? data : [])
      .filter((e) => e.inicio && dayKey(new Date(e.inicio)) === hoy)
      .reduce((acc, e) => acc + (Number(e.duracion) || 0), 0);
    if (!segundos) return null;
    const h = Math.floor(segundos / 3600);
    const m = Math.floor((segundos % 3600) / 60);
    return { numero: h ? `${h} h ${pad(m)}` : `${m} min`, detalle: "registradas hoy" };
  }
  return null;
};

export default function LobbyScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const [infoOpen, setInfoOpen] = useState(false);
  const [nombre, setNombre] = useState("");
  // null = todavía no sabemos; "" = nunca entró a ninguna
  const [ultimo, setUltimo] = useState(null);
  const [dato, setDato] = useState(null);
  // Atajo "Seguí donde lo dejaste": cada persona lo prende en Ajustes
  const [atajo, setAtajo] = useState(false);
  const [anchoFila, setAnchoFila] = useState(0);
  const pedido = useRef(0);
  const [fontsLoaded] = useFonts({
    "Menda-Bold": require("../../assets/fonts/Menda-Bold.ttf"),
    "Menda-Medium": require("../../assets/fonts/Menda-Medium.ttf"),
  });

  // Cada vez que se vuelve al lobby: última sección usada y su dato del día.
  useFocusEffect(
    useCallback(() => {
      const turno = ++pedido.current;
      const vigente = () => pedido.current === turno;
      (async () => {
        const [guardadoCrudo, conAtajo] = await Promise.all([
          SecureStore.getItemAsync(ULTIMO_KEY).catch(() => null),
          leerAtajo(),
        ]);
        const guardado = guardadoCrudo || "";
        if (!vigente()) return;
        setUltimo(guardado);
        setAtajo(conAtajo);
        if (!conAtajo) return setDato(null);
        const grupo = guardado && guardado !== "pro" ? guardado : guardado ? null : "finanzas";
        if (!grupo) return setDato(null);
        const nuevo = await cargarDato(grupo).catch(() => null);
        if (vigente()) setDato(nuevo);
      })();
      authService
        .getProfile()
        .then(({ data }) => {
          const n = String(data?.fullName || data?.username || "").trim().split(/\s+/)[0];
          if (vigente() && n) setNombre(n);
        })
        .catch(() => {});
    }, [])
  );

  if (!fontsLoaded || ultimo === null) return <View style={{ flex: 1, backgroundColor: BG }} />;

  // Con grupo: barra plana con las secciones de esa app. "pro": la app
  // tradicional con el menú radial.
  const irA = (grupo) => {
    SecureStore.setItemAsync(ULTIMO_KEY, grupo).catch(() => {});
    navigation.navigate("Main", grupo === "pro" ? undefined : { group: grupo });
  };

  // La tarjeta grande: la última sección usada (o Finanzas la primera vez).
  const destacada =
    ultimo === "pro" ? PRO : SECCIONES.find((s) => s.grupo === ultimo) || SECCIONES[0];

  return (
    <View style={{ flex: 1, backgroundColor: BG }}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 22,
          paddingBottom: 24,
          paddingHorizontal: 16,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* Logo a la izquierda y el saludo, chico, a la derecha */}
        <View style={styles.cabecera}>
          <Image
            source={require("../../assets/lobby-logo-header.png")}
            style={{ width: 132, height: 24 }}
            resizeMode="contain"
          />
          <Text style={styles.saludo} numberOfLines={1}>
            {nombre ? `Hola, ${nombre}` : "Hola"}
          </Text>
        </View>

        {/* Seguir donde lo dejaste (solo si se prendió en Ajustes) */}
        {atajo ? (
        <TouchableOpacity
          activeOpacity={0.9}
          style={styles.hero}
          onPress={() => irA(destacada.grupo)}
          accessibilityRole="button"
          accessibilityLabel={`Abrir ${destacada.titulo}`}
        >
          {/* La mascota saludando, de fondo abajo a la derecha */}
          <Image
            source={require("../../assets/lobby-robot.png")}
            style={styles.heroRobot}
            resizeMode="contain"
          />
          <View style={styles.heroTop}>
            <Text style={styles.heroKicker}>
              {ultimo ? "Seguí donde lo dejaste" : "Empezá por acá"}
            </Text>
            <View style={styles.heroAbrir}>
              <Text style={styles.heroAbrirText}>Abrir</Text>
              <Ionicons name="chevron-forward" size={13} color={VERDE} />
            </View>
          </View>
          {/* El texto deja libre el lado derecho, donde va la mascota */}
          <View style={styles.heroTexto}>
            <Text style={styles.heroTitulo}>{destacada.titulo}</Text>
            {dato ? (
              <>
                <Text style={styles.heroNumero} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
                  {dato.numero}
                </Text>
                <Text style={styles.heroDetalle}>{dato.detalle}</Text>
              </>
            ) : (
              <Text style={[styles.heroDetalle, { marginTop: 6 }]}>{destacada.resumen}</Text>
            )}
          </View>
        </TouchableOpacity>
        ) : null}

        {/* Secciones y GROWTH PRO: una debajo de la otra, cada una con el
            degradado verde → naranja de la marca */}
        <Text style={styles.rotulo}>{atajo ? "Todas las secciones" : "Elegí por dónde arrancar"}</Text>
        <View style={styles.filas} onLayout={(e) => setAnchoFila(e.nativeEvent.layout.width)}>
          {[...SECCIONES, PRO].map((s) => (
            <TouchableOpacity
              key={s.grupo}
              activeOpacity={0.9}
              style={styles.fila}
              onPress={() => irA(s.grupo)}
              accessibilityRole="button"
              accessibilityLabel={`Abrir ${s.titulo}`}
            >
              {anchoFila > 0 ? (
                <Svg width={anchoFila} height={62} style={StyleSheet.absoluteFill}>
                  <Defs>
                    <LinearGradient id={`grad-${s.grupo}`} x1="0" y1="0" x2="1" y2="0">
                      <Stop offset="0" stopColor="#3bcb23" />
                      <Stop offset="0.45" stopColor={VERDE} />
                      <Stop offset="1" stopColor="#cf522a" />
                    </LinearGradient>
                  </Defs>
                  <Rect width={anchoFila} height={62} fill={`url(#grad-${s.grupo})`} />
                </Svg>
              ) : null}
              <View style={styles.filaIcono}>
                {s.glyph ? (
                  // "$" fino, igual que en la barra de navegación
                  <Text style={{ fontSize: 22, lineHeight: 24, fontWeight: "300", color: OSCURO }}>
                    {s.glyph}
                  </Text>
                ) : s.icon ? (
                  <Ionicons name={s.icon} size={21} color={OSCURO} />
                ) : (
                  <Image
                    source={require("../../assets/lobby-logo-pro.png")}
                    style={{ width: 24, height: 18, tintColor: OSCURO }}
                    resizeMode="contain"
                  />
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.filaTitulo}>{s.titulo}</Text>
                <Text style={styles.filaSub}>{s.resumen}</Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={OSCURO} />
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity
          onPress={() => setInfoOpen(true)}
          hitSlop={10}
          style={styles.infoLink}
          accessibilityRole="button"
        >
          <Ionicons name="information-circle-outline" size={15} color={MUTED} />
          <Text style={styles.infoLinkText}>¿Qué incluye cada sección?</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Versión web — fijo abajo, tipo footer */}
      <Text style={[styles.pie, { marginBottom: insets.bottom + 14 }]}>
        Usá también la versión web{"\n"}
        <Text
          style={{ color: VERDE }}
          onPress={() => Linking.openURL("https://www.growthmanager.app").catch(() => {})}
        >
          www.growthmanager.app
        </Text>
      </Text>

      {/* Qué incluye cada sección */}
      <Modal visible={infoOpen} transparent animationType="fade" onRequestClose={() => setInfoOpen(false)}>
        <TouchableOpacity activeOpacity={1} onPress={() => setInfoOpen(false)} style={styles.overlay}>
          <TouchableOpacity activeOpacity={1} style={styles.infoCaja}>
            <Text style={styles.infoTitulo}>Qué incluye cada sección</Text>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 14 }}>
              {[...SECCIONES, PRO].map((s) => (
                <View key={s.grupo} style={{ gap: 3 }}>
                  <Text style={[styles.infoNombre, { color: s.color || VERDE }]}>{s.titulo}</Text>
                  <Text style={styles.infoDesc}>{s.desc}</Text>
                </View>
              ))}
            </ScrollView>
            <TouchableOpacity
              onPress={() => setInfoOpen(false)}
              hitSlop={10}
              style={{ position: "absolute", top: 14, right: 14 }}
              accessibilityLabel="Cerrar"
            >
              <Ionicons name="close" size={22} color={MUTED} />
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

// Tamaños fijos: con el factor de escala del Figma los textos quedaban ilegibles.
const styles = StyleSheet.create({
  cabecera: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  // Menda no tiene un peso más fino que Medium: estos dos textos van con la
  // letra del sistema en peso liviano (como el "$" de Finanzas).
  saludo: { flexShrink: 1, fontFamily: "System", fontWeight: "300", fontSize: 14, color: "#c9d4d6" },

  hero: {
    marginTop: 18,
    padding: 16,
    borderRadius: 16,
    backgroundColor: VERDE,
    minHeight: 160,
    overflow: "hidden",
  },
  // 414 × 357 px, entera en la esquina de abajo a la derecha
  heroRobot: { position: "absolute", right: 8, bottom: 8, width: 118, height: 102 },
  heroTexto: { paddingRight: 118 },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heroKicker: { fontFamily: "Menda-Medium", fontSize: 12, color: OSCURO, opacity: 0.8 },
  heroAbrir: {
    flexDirection: "row",
    alignItems: "center",
    gap: 1,
    paddingVertical: 5,
    paddingLeft: 10,
    paddingRight: 6,
    borderRadius: 8,
    backgroundColor: OSCURO,
  },
  heroAbrirText: { fontFamily: "Menda-Medium", fontSize: 12, color: VERDE },
  heroTitulo: { fontFamily: "Menda-Medium", fontSize: 16, color: OSCURO, marginTop: 10 },
  heroNumero: {
    fontFamily: "Menda-Medium",
    fontSize: 31,
    letterSpacing: -0.8,
    color: OSCURO,
    marginTop: 2,
    fontVariant: ["tabular-nums"],
  },
  heroDetalle: { fontFamily: "Menda-Medium", fontSize: 12, color: OSCURO, opacity: 0.8, marginTop: 2 },

  rotulo: {
    fontFamily: "System",
    fontWeight: "300",
    fontSize: 13.5,
    color: "#c9d4d6",
    marginTop: 22,
    marginBottom: 9,
  },
  filas: { gap: 8 },
  fila: {
    height: 62,
    paddingHorizontal: 14,
    borderRadius: 12,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: VERDE, // respaldo hasta que el degradado mida el ancho
  },
  filaIcono: { width: 26, alignItems: "center" },
  filaTitulo: { fontFamily: "Menda-Medium", fontSize: 15, color: OSCURO },
  filaSub: { fontFamily: "Menda-Medium", fontSize: 11.5, color: OSCURO, opacity: 0.75, marginTop: 2 },

  infoLink: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    gap: 5,
    marginTop: 18,
  },
  infoLinkText: { fontFamily: "Menda-Medium", fontSize: 12, color: MUTED },

  pie: {
    fontFamily: "Menda-Medium",
    fontSize: 12,
    lineHeight: 17,
    color: MUTED,
    textAlign: "center",
  },

  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.65)",
    alignItems: "center",
    justifyContent: "center",
    padding: 22,
  },
  infoCaja: {
    width: "100%",
    maxHeight: "80%",
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: LINEA,
    borderRadius: 14,
    padding: 20,
  },
  infoTitulo: {
    fontFamily: "Menda-Medium",
    fontSize: 16,
    color: "#fff",
    marginBottom: 14,
    paddingRight: 28,
  },
  infoNombre: { fontFamily: "Menda-Medium", fontSize: 13.5 },
  infoDesc: { fontFamily: "Menda-Medium", fontSize: 12.5, lineHeight: 18, color: "rgba(255,255,255,0.86)" },
});
