// GroupTabBar — barra inferior plana del rediseño: muestra TODAS las secciones
// del grupo activo (las que antes vivían en el dial radial). El grupo llega por
// prop desde MainTabs según la card elegida en el Lobby.
// Solo la sección seleccionada lleva nombre (en una pastilla verde); las demás
// van con el ícono solo, así entran las 7 de Desarrollo personal.
// Sigue el tema claro/oscuro de la app.
import React, { useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { NAV_GROUPS } from "./RadialTabBar";
import { useTheme } from "../theme";

const VERDE = "#75f94c";

export default function GroupTabBar({ state, navigation, groupId }) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  // Colores según tema: oscuro mantiene el look del rediseño; claro va en blanco
  const barBg = isDark ? "#071821" : colors.card;
  const barBorder = isDark ? "rgba(255,255,255,0.16)" : colors.cardBorder;
  const tintOn = isDark ? VERDE : colors.greenDark;
  const tintOff = isDark ? "rgba(255,255,255,0.55)" : colors.muted;
  const pillBg = isDark ? "rgba(117,249,76,0.14)" : colors.greenSoft;
  const group = NAV_GROUPS.find((g) => g.id === groupId) || NAV_GROUPS[0];

  // Ítem resaltado: el último tocado. La ruta sola no alcanza porque un grupo
  // puede repetirla con distintos params (Notas / Journaling / Afirmaciones).
  const currentRoute = state.routes[state.index]?.name;
  const [pressed, setPressed] = useState(null);
  const activeIdx = (() => {
    if (pressed != null && group.items[pressed]?.route === currentRoute) return pressed;
    const i = group.items.findIndex((it) => it.route === currentRoute);
    return i >= 0 ? i : 0;
  })();

  // Mismo recorte de safe-area que usaba el dial: holgura mínima sobre el home-indicator.
  const barPad = Math.max(insets.bottom - 12, 6);

  return (
    // key: al cambiar de sección la barra se arma de cero. Reutilizando los
    // botones, el que dejaba de ser pastilla a veces conservaba su ancho, el
    // nuevo seleccionado quedaba aplastado y la barra se veía descuadrada.
    <View
      key={`sel-${activeIdx}`}
      style={[styles.bar, { paddingBottom: barPad, backgroundColor: barBg, borderTopColor: barBorder }]}
    >
      {group.items.map((it, i) => {
        const active = i === activeIdx;
        const nombre = it.nombre || it.label;
        return (
          <Pressable
            key={it.label}
            style={active ? [styles.pill, { backgroundColor: pillBg }] : styles.tab}
            hitSlop={{ top: 8, bottom: 8 }}
            accessibilityRole="button"
            accessibilityLabel={nombre}
            accessibilityState={{ selected: active }}
            onPress={() => {
              setPressed(i);
              // _from: desde qué pantalla se abrió; si el ítem abre un panel sobre otra
              // pantalla (Compras vive en Notas), al cerrarlo se vuelve a esta.
              navigation.navigate(it.route, {
                ...(it.params || {}),
                _navTs: Date.now(),
                _from: currentRoute,
              });
            }}
          >
            <Ionicons name={it.icon} size={active ? 20 : 22} color={active ? tintOn : tintOff} />
            {/* Solo el seleccionado muestra su nombre; el resto va con el ícono solo.
                En teléfonos angostos el nombre se achica un poco en vez de cortarse. */}
            {active ? (
              <Text
                style={[styles.label, { color: tintOn }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {nombre}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 7,
    // Aire a los costados: la pastilla del seleccionado no tiene que tocar el borde del teléfono
    paddingHorizontal: 16,
  },
  // Sección sin seleccionar: ícono solo, repartido en el lugar que queda
  tab: {
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: 30,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  // Sección seleccionada: pastilla con ícono + nombre, del ancho de su texto.
  // Si no entra se achica el nombre, pero nunca menos que el ícono con su aire.
  pill: {
    flexGrow: 0,
    flexShrink: 1,
    minWidth: 46,
    height: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 11,
    borderRadius: 8,
  },
  label: { flexShrink: 1, fontSize: 12.5, fontWeight: "400" },
});
