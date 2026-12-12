import React, { useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Modal,
  Animated,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../theme";

// Grupos del menú, calcados de la navegación de la web (Nav.jsx).
// `route` es el nombre del Tab.Screen; `params` abre un sub-panel dentro de esa pantalla.
export const NAV_GROUPS = [
  {
    id: "finanzas",
    label: "Finanzas",
    short: "Finanzas",
    glyph: "$", // se dibuja como texto fino en vez de ícono (más liviano que logo-usd)
    items: [
      { label: "Home", icon: "home-outline", route: "Home" },
      { label: "Filtros", icon: "funnel-outline", route: "Filtros" },
      { label: "Métricas", icon: "stats-chart-outline", route: "Metricas" },
      { label: "Compartidos", icon: "people-outline", route: "Compartidos" },
      { label: "Compras", icon: "cart-outline", route: "Notas", params: { view: "shopping" } },
    ],
  },
  {
    id: "desarrollo",
    label: "Desar. personal",
    short: "Desarrollo",
    icon: "trending-up-outline",
    items: [
      { label: "Metas", icon: "flag-outline", route: "Metas" },
      { label: "Tareas", icon: "checkbox-outline", route: "Tareas" },
      { label: "Notas", icon: "document-text-outline", route: "Notas" },
      { label: "Journaling", icon: "book-outline", route: "Notas", params: { view: "journal" } },
      // nombre: el nombre entero, para donde hay lugar (la pastilla del seleccionado en la barra)
      { label: "Afirmac.", nombre: "Afirmaciones", icon: "sunny-outline", route: "Notas", params: { view: "afirmaciones" } },
      { label: "Pomodoro", icon: "timer-outline", route: "Pomodoro", params: { panel: "pomodoro" } },
      { label: "Respirar", icon: "leaf-outline", route: "Respiracion" },
    ],
  },
  {
    id: "coworking",
    label: "Co-working",
    short: "Co-working",
    icon: "people-outline",
    items: [
      { label: "Registro", icon: "time-outline", route: "Pomodoro", params: { panel: "tracker" } },
    ],
  },
  {
    id: "salud",
    label: "Salud",
    short: "Salud",
    icon: "heart-outline",
    items: [
      { label: "Movilidad", icon: "pulse-outline", route: "Salud", params: { view: "movilidad" } },
      { label: "Calorías", icon: "flame-outline", route: "Salud", params: { view: "calorias" } },
      { label: "Gym", icon: "barbell-outline", route: "Salud", params: { view: "gym" } },
    ],
  },
];

const BAR_H = 46; // alto de la barra (sin el safe-area de abajo)
const COLS = 3; // casilleros por fila en la hoja
const GAP = 8;
const LADO = 16; // margen de la hoja a los costados
const VERDE = "#75f94c";
const VERDE_TXT = "#06210a";

// ¿Esta sección es la pantalla en la que se está parada? Varias comparten
// pantalla y se distinguen por sus params (Compras, Journaling y Afirmaciones
// viven en Notas; Movilidad/Calorías/Gym en Salud).
function esLaActual(it, ruta) {
  if (!ruta || it.route !== ruta.name) return false;
  const p = ruta.params || {};
  if (it.params) return Object.keys(it.params).every((k) => p[k] === it.params[k]);
  return !p.view && !p.panel;
}

// Barra de Growth Pro (todas las secciones juntas): cuatro grupos abajo. Al
// tocar uno sube una hoja con sus secciones en casilleros; tocar otro grupo
// cambia la hoja, y tocar el mismo o afuera la cierra.
export default function RadialTabBar({ state, navigation }) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [activeGroup, setActiveGroup] = useState(null);
  const open = activeGroup != null;
  const group = open ? NAV_GROUPS[activeGroup] : null;

  // Grupo resaltado en la barra. No se puede deducir solo por la ruta: hay rutas
  // compartidas entre grupos (Pomodoro está en Desarrollo y Co-working; Notas en
  // Finanzas y Desarrollo). Recordamos desde qué grupo se navegó.
  const [selectedGroup, setSelectedGroup] = useState(() => {
    const ruta = state.routes[state.index];
    const exacto = NAV_GROUPS.findIndex((g) => g.items.some((it) => esLaActual(it, ruta)));
    if (exacto >= 0) return exacto;
    const idx = NAV_GROUPS.findIndex((g) => g.items.some((it) => it.route === ruta?.name));
    return idx >= 0 ? idx : 0;
  });

  const prog = useRef(new Animated.Value(0)).current; // 0 cerrada → 1 abierta

  // Padding inferior recortado: deja apenas holgura sobre el home-indicator y pega los íconos abajo.
  const barPad = Math.max(insets.bottom - 12, 6);
  const tileW = Math.floor((width - LADO * 2 - GAP * (COLS - 1)) / COLS);
  const tintOn = isDark ? VERDE : colors.greenDark;

  const openGroup = (i) => {
    setActiveGroup(i);
    prog.setValue(0);
    Animated.timing(prog, { toValue: 1, duration: 180, useNativeDriver: true }).start();
  };

  const close = (after) => {
    Animated.timing(prog, { toValue: 0, duration: 140, useNativeDriver: true }).start(() => {
      setActiveGroup(null);
      if (after) after();
    });
  };

  // La sección en la que se está parada, para marcarla en la hoja.
  const actual = state.routes[state.index];

  const go = (item) => {
    setSelectedGroup(activeGroup); // el grupo desde el que se eligió queda resaltado
    const target = item.route;
    // _from: pantalla de origen, para volver a ella al cerrar un panel que vive
    // en otra pantalla (Compras / Journaling / Afirmaciones viven en Notas).
    const params = {
      ...(item.params || {}),
      _navTs: Date.now(),
      _from: state?.routes?.[state.index]?.name,
    };
    // Cerramos la hoja y navegamos recién cuando su Modal se desmontó: si navegáramos
    // en el acto, iOS descartaría la presentación del panel destino (dos Modales a la vez).
    close(() => setTimeout(() => navigation.navigate(target, params), 60));
  };

  // La barra queda igual (visible debajo de la hoja); solo cambia cuál grupo va en verde.
  const renderBar = (opened) => (
    <View style={[styles.bar, { paddingBottom: barPad, height: BAR_H + barPad }]}>
      {NAV_GROUPS.map((g, i) => {
        const active = opened ? activeGroup === i : selectedGroup === i;
        const tint = active ? tintOn : colors.muted;
        return (
          <Pressable
            key={g.id}
            style={styles.tab}
            accessibilityRole="button"
            accessibilityLabel={g.label}
            accessibilityState={{ selected: active, expanded: opened && activeGroup === i }}
            onPress={() => {
              if (!opened) openGroup(i);
              else if (activeGroup === i) close();
              else setActiveGroup(i);
            }}
          >
            {g.glyph ? (
              <Text style={[styles.tabGlyph, { color: tint }]}>{g.glyph}</Text>
            ) : (
              <Ionicons name={g.icon} size={21} color={tint} />
            )}
            <Text style={[styles.tabLabel, { color: tint }]} numberOfLines={1}>
              {g.short}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <>
      {renderBar(false)}

      <Modal
        visible={open}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={() => close()}
      >
        <View style={{ flex: 1, justifyContent: "flex-end" }}>
          <Animated.View pointerEvents="none" style={[styles.fondo, { opacity: prog }]} />
          <Pressable
            style={styles.afuera}
            onPress={() => close()}
            accessibilityRole="button"
            accessibilityLabel="Cerrar el menú"
          />

          {group && (
            <Animated.View
              style={[
                styles.hoja,
                {
                  opacity: prog,
                  transform: [{ translateY: prog.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }],
                },
              ]}
            >
              <View style={styles.asa} />
              <Text style={styles.hojaTitulo}>{group.label}</Text>
              <View style={styles.grilla}>
                {group.items.map((it) => {
                  const sel = esLaActual(it, actual);
                  const nombre = it.nombre || it.label;
                  return (
                    <Pressable
                      key={it.label}
                      style={[styles.casillero, { width: tileW }, sel && styles.casilleroSel]}
                      onPress={() => go(it)}
                      accessibilityRole="button"
                      accessibilityLabel={nombre}
                      accessibilityState={{ selected: sel }}
                    >
                      <Ionicons name={it.icon} size={20} color={sel ? VERDE_TXT : colors.text} />
                      <Text
                        style={[styles.casilleroTxt, sel && { color: VERDE_TXT }]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.85}
                      >
                        {nombre}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Animated.View>
          )}

          {renderBar(true)}
        </View>
      </Modal>
    </>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    bar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-around",
      backgroundColor: colors.bg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.cardBorder,
    },
    tab: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: 3,
      paddingVertical: 3,
    },
    tabLabel: { fontSize: 11, fontWeight: "400" },
    // "$" fino: texto liviano en vez del ícono logo-usd (que es muy grueso).
    tabGlyph: { fontSize: 22, fontWeight: "300", lineHeight: 23 },

    fondo: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.5)" },
    afuera: { flex: 1 },
    // Hoja pegada arriba de la barra: plana, con borde fino y esquinas apenas redondeadas
    hoja: {
      backgroundColor: colors.bg,
      borderTopLeftRadius: 14,
      borderTopRightRadius: 14,
      borderWidth: 1,
      borderBottomWidth: 0,
      borderColor: colors.cardBorder,
      paddingHorizontal: LADO - 1,
      paddingTop: 8,
      paddingBottom: 14,
    },
    asa: {
      alignSelf: "center",
      width: 32,
      height: 3,
      borderRadius: 2,
      backgroundColor: colors.cardBorder,
      marginBottom: 10,
    },
    hojaTitulo: { color: colors.muted, fontSize: 12.5, fontWeight: "400", marginBottom: 10, marginLeft: 2 },
    grilla: { flexDirection: "row", flexWrap: "wrap", gap: GAP },
    casillero: {
      height: 64,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      alignItems: "center",
      justifyContent: "center",
      gap: 5,
      paddingHorizontal: 4,
    },
    casilleroSel: { backgroundColor: VERDE, borderColor: VERDE },
    casilleroTxt: { color: colors.text, fontSize: 12, fontWeight: "400" },
  });
