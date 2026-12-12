import React, { useEffect, useMemo, useState } from "react";
import { View, Text, TouchableOpacity, Modal, ScrollView, StyleSheet, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";
import CalendarioFechas from "./CalendarioFechas";
import { useTheme } from "../theme";

const pad = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (key, delta) => {
  const d = new Date(`${key}T00:00:00`);
  d.setDate(d.getDate() + delta);
  return dayKey(d);
};
const fechaLabel = (key, hoy) => {
  if (key === hoy) return "Hoy";
  if (key === addDays(hoy, -1)) return "Ayer";
  return new Date(`${key}T00:00:00`).toLocaleDateString("es-AR", { weekday: "short", day: "numeric", month: "short" });
};
const ANIMO_EMOJI = { 1: "😔", 2: "😕", 3: "😐", 4: "🙂", 5: "😄" };

// Mini gráfico de barras de los últimos 7 días: la última barra va acentuada.
function MiniBars({ valores, color, track }) {
  const max = Math.max(...valores, 1);
  return (
    <View style={ui.bars}>
      {valores.map((v, i) => (
        <View
          key={i}
          style={{
            width: 5,
            height: Math.max(3, Math.round((v / max) * 30)),
            borderRadius: 2,
            backgroundColor: i === valores.length - 1 && v > 0 ? color : track,
          }}
        />
      ))}
    </View>
  );
}

// Path SVG suavizado (curvas) a partir de puntos [x,y].
function smoothPath(pts) {
  if (pts.length < 2) return pts.length ? `M ${pts[0][0]} ${pts[0][1]}` : "";
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${c1x} ${c1y} ${c2x} ${c2y} ${p2[0]} ${p2[1]}`;
  }
  return d;
}

// Gráfico de línea de toda la serie (como el de la web).
function MiniLine({ valores, color, muted }) {
  const W = 100;
  const H = 48;
  if (!valores || valores.length < 2) {
    return <Text style={{ color: muted, fontSize: 12, fontWeight: "400", paddingVertical: 8 }}>Necesitás al menos 2 registros para ver el gráfico.</Text>;
  }
  const max = Math.max(...valores, 1);
  const min = Math.min(...valores, 0);
  const range = max - min || 1;
  const pts = valores.map((v, i) => [
    (i / (valores.length - 1)) * W,
    H - ((v - min) / range) * (H - 8) - 4,
  ]);
  const linea = smoothPath(pts);
  const area = `${linea} L ${W} ${H} L 0 ${H} Z`;
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      <Path d={area} fill={color} opacity={0.13} />
      <Path d={linea} fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}

// Historial completo de una métrica: gráfico + lista de cada registro.
function HistorialDetalle({ metric, hoy, colors, styles, onClose }) {
  const { height } = useWindowDimensions();
  if (!metric) return null;
  const { titulo, icon, color, unidad, getVal, keys, fmt, emoji } = metric;
  const fechas = [...new Set(keys())].filter(Boolean).filter((k) => getVal(k) > 0).sort();
  const serie = fechas.map((k) => getVal(k)).slice(-30);
  const lista = [...fechas].reverse();
  const fmtValor = (v) => (emoji ? emoji[Math.round(v)] || "—" : fmt(v));
  return (
    <Modal visible animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.detOverlay}>
        <View style={styles.detCard}>
          <View style={styles.detHead}>
            <View style={styles.detHeadLeft}>
              <Ionicons name={icon} size={15} color={color} />
              <Text style={styles.detTitle} numberOfLines={1}>
                {titulo}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={10}
              style={styles.headBtn}
              accessibilityRole="button"
              accessibilityLabel="Cerrar"
            >
              <Ionicons name="close" size={17} color={colors.text} />
            </TouchableOpacity>
          </View>
          {lista.length ? (
            <Text style={styles.detSub}>
              {lista.length === 1 ? "1 registro" : `${lista.length} registros`}
              {serie.length > 1 ? ` · gráfico de los últimos ${serie.length}` : ""}
            </Text>
          ) : null}
          <MiniLine valores={serie} color={color} muted={colors.muted} />
          <ScrollView style={{ maxHeight: Math.min(340, Math.round(height * 0.42)) }} contentContainerStyle={{ paddingBottom: 4 }}>
            {lista.length ? (
              lista.map((k) => (
                <View key={k} style={styles.detFila}>
                  <Text style={styles.detFecha}>{fechaLabel(k, hoy)}</Text>
                  <Text style={styles.detValor}>
                    {fmtValor(getVal(k))} {!emoji ? <Text style={styles.detUnidad}>{unidad}</Text> : null}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={styles.detVacio}>Todavía no hay registros de {titulo.toLowerCase()}.</Text>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export default function TodosDatosModal({
  visible,
  onClose,
  pasosHist,
  aguaDias,
  animoDias,
  pesoDias,
  comidasDias,
  caminatas,
  tendencia,
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  const hoyReal = dayKey(new Date());
  const [fecha, setFecha] = useState(hoyReal);
  const [histSel, setHistSel] = useState(null); // métrica abierta en el historial completo
  const [calAbierto, setCalAbierto] = useState(false); // calendario para saltar de fecha

  // ¿Ese día tiene algún dato cargado? (para el puntito del calendario)
  const tieneDatos = (k) =>
    (Number(pasosHist?.[k]) || 0) > 0 ||
    (Number(aguaDias?.[k]) || 0) > 0 ||
    !!animoDias?.[k] ||
    (Number(pesoDias?.[k]) || 0) > 0 ||
    (Array.isArray(comidasDias?.[k]) && comidasDias[k].length > 0) ||
    (caminatas || []).some((c) => c.fecha === k);
  // Al abrir el modal, arranca en el día de hoy.
  useEffect(() => {
    if (visible) {
      setFecha(dayKey(new Date()));
      setCalAbierto(false);
    }
  }, [visible]);

  // 7 días que terminan en la fecha elegida.
  const dias7 = useMemo(() => {
    const arr = [];
    const base = new Date(`${fecha}T00:00:00`);
    for (let i = 6; i >= 0; i--) {
      const d = new Date(base);
      d.setDate(d.getDate() - i);
      arr.push(dayKey(d));
    }
    return arr;
  }, [fecha]);

  const hoy = fecha;
  const serie = (mapa, fn = (v) => Number(v) || 0) => dias7.map((k) => fn(mapa?.[k]));

  const kcalDia = (arr) => (arr || []).reduce((a, c) => a + (Number(c.kcal) || 0), 0);
  const camDia = (k) => (caminatas || []).filter((c) => c.fecha === k);
  const distDia = (k) => camDia(k).reduce((a, c) => a + (Number(c.metros) || 0), 0);
  const minDia = (k) => camDia(k).reduce((a, c) => a + (Number(c.secs) || 0), 0) / 60;

  const camRef = camDia(fecha)[0];
  const velocidad = camRef && camRef.secs > 0 ? (camRef.metros / 1000) / (camRef.secs / 3600) : null;

  // Peso: última medición registrada hasta la fecha elegida (se arrastra).
  const pesoKeys = Object.keys(pesoDias || {})
    .filter((k) => k <= fecha)
    .sort();
  const pesoUlt = pesoKeys.length ? Number(pesoDias[pesoKeys[pesoKeys.length - 1]]) : null;

  const animoHoy = animoDias?.[hoy];

  const keysCaminatas = () => (caminatas || []).map((c) => c.fecha);
  const velDia = (k) => {
    const c = camDia(k)[0];
    return c && c.secs > 0 ? (c.metros / 1000) / (c.secs / 3600) : 0;
  };

  const METRICAS = [
    {
      titulo: "Pasos",
      icon: "walk-outline",
      color: colors.greenBright,
      valor: (Number(pasosHist?.[hoy]) || 0).toLocaleString("es-AR"),
      unidad: "pasos",
      barras: serie(pasosHist),
      getVal: (k) => Number(pasosHist?.[k]) || 0,
      keys: () => Object.keys(pasosHist || {}),
      fmt: (v) => Math.round(v).toLocaleString("es-AR"),
    },
    {
      titulo: "Distancia (actividad)",
      icon: "navigate-outline",
      color: colors.greenBright,
      valor: (distDia(hoy) / 1000).toFixed(1).replace(".", ","),
      unidad: "km",
      barras: dias7.map(distDia),
      getVal: (k) => distDia(k) / 1000,
      keys: keysCaminatas,
      fmt: (v) => v.toFixed(2).replace(".", ","),
    },
    {
      titulo: "Tiempo (actividad)",
      icon: "time-outline",
      color: colors.greenBright,
      valor: String(Math.round(minDia(hoy))),
      unidad: "min",
      barras: dias7.map(minDia),
      getVal: (k) => minDia(k),
      keys: keysCaminatas,
      fmt: (v) => String(Math.round(v)),
    },
    {
      titulo: "Velocidad promedio",
      icon: "speedometer-outline",
      color: colors.greenBright,
      valor: velocidad != null ? velocidad.toFixed(1).replace(".", ",") : "—",
      unidad: "km/h",
      barras: (caminatas || [])
        .slice(0, 7)
        .reverse()
        .map((c) => (c.secs > 0 ? (c.metros / 1000) / (c.secs / 3600) : 0)),
      getVal: velDia,
      keys: keysCaminatas,
      fmt: (v) => v.toFixed(1).replace(".", ","),
    },
    {
      titulo: "Hidratación",
      icon: "water-outline",
      color: "#3aa0e0",
      valor: (Number(aguaDias?.[hoy]) || 0).toLocaleString("es-AR"),
      unidad: "ml",
      barras: serie(aguaDias),
      getVal: (k) => Number(aguaDias?.[k]) || 0,
      keys: () => Object.keys(aguaDias || {}),
      fmt: (v) => Math.round(v).toLocaleString("es-AR"),
    },
    {
      titulo: "Calorías consumidas",
      icon: "flame-outline",
      color: "#cf522a",
      valor: kcalDia(comidasDias?.[hoy]).toLocaleString("es-AR"),
      unidad: "kcal",
      barras: dias7.map((k) => kcalDia(comidasDias?.[k])),
      getVal: (k) => kcalDia(comidasDias?.[k]),
      keys: () => Object.keys(comidasDias || {}),
      fmt: (v) => Math.round(v).toLocaleString("es-AR"),
    },
    {
      titulo: "Peso",
      icon: "body-outline",
      color: colors.greenBright,
      valor: pesoUlt != null ? String(pesoUlt).replace(".", ",") : "—",
      unidad: "kg",
      barras: pesoKeys.slice(-7).map((k) => Number(pesoDias[k]) || 0),
      getVal: (k) => Number(pesoDias?.[k]) || 0,
      keys: () => Object.keys(pesoDias || {}),
      fmt: (v) => String(v).replace(".", ","),
    },
  ];

  const esHoy = fecha === hoyReal;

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
            Todos los resultados
          </Text>
        </View>

        <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 28 }]}>
          {tendencia ? <View>{tendencia}</View> : null}

          <View style={styles.diaHead}>
            <Text style={styles.seccion}>Por día</Text>
            {esHoy ? null : (
              <TouchableOpacity
                style={styles.volverHoy}
                onPress={() => {
                  setFecha(hoyReal);
                  setCalAbierto(false);
                }}
                accessibilityRole="button"
              >
                <Ionicons name="return-up-back" size={13} color={colors.green} />
                <Text style={styles.volverHoyText}>Volver a hoy</Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.dateNav}>
            <TouchableOpacity
              style={styles.dateBtn}
              onPress={() => setFecha(addDays(fecha, -1))}
              accessibilityRole="button"
              accessibilityLabel="Día anterior"
            >
              <Ionicons name="chevron-back" size={16} color={colors.text} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.fechaBtn}
              onPress={() => setCalAbierto((v) => !v)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Elegir fecha"
              accessibilityState={{ expanded: calAbierto }}
            >
              <Ionicons name="calendar-outline" size={14} color={colors.muted} />
              <Text style={styles.fechaText} numberOfLines={1}>
                {fechaLabel(fecha, hoyReal)}
              </Text>
              <Ionicons name={calAbierto ? "chevron-up" : "chevron-down"} size={14} color={colors.muted} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.dateBtn}
              disabled={esHoy}
              onPress={() => fecha < hoyReal && setFecha(addDays(fecha, 1))}
              accessibilityRole="button"
              accessibilityLabel="Día siguiente"
              accessibilityState={{ disabled: esHoy }}
            >
              <Ionicons name="chevron-forward" size={16} color={esHoy ? colors.cardBorder : colors.text} />
            </TouchableOpacity>
          </View>

          {calAbierto ? (
            <CalendarioFechas
              fechaSel={fecha}
              tieneDatos={tieneDatos}
              onSelect={(k) => {
                setFecha(k);
                setCalAbierto(false);
              }}
            />
          ) : null}

          <View style={styles.lista}>
            {METRICAS.map((m, i) => (
              <TouchableOpacity
                key={m.titulo}
                style={[styles.fila, i === 0 && styles.filaPrimera]}
                activeOpacity={0.7}
                onPress={() => setHistSel(m.titulo)}
                accessibilityRole="button"
                accessibilityLabel={`${m.titulo}: ${m.valor} ${m.unidad}. Ver historial`}
              >
                <View style={styles.filaInfo}>
                  <View style={styles.filaTituloRow}>
                    <Ionicons name={m.icon} size={14} color={m.color} />
                    <Text style={styles.filaTitulo} numberOfLines={1}>
                      {m.titulo}
                    </Text>
                  </View>
                  <Text style={styles.valor} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                    {m.valor} <Text style={styles.unidad}>{m.unidad}</Text>
                  </Text>
                </View>
                <MiniBars valores={m.barras.length ? m.barras : [0]} color={m.color} track={colors.cardBorder} />
                <Ionicons name="chevron-forward" size={14} color={colors.muted} />
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.ayuda}>Las barras son los 7 días hasta la fecha elegida. Tocá un resultado para ver su historial.</Text>
        </ScrollView>

        <HistorialDetalle
          metric={histSel ? METRICAS.find((m) => m.titulo === histSel) : null}
          hoy={hoyReal}
          colors={colors}
          styles={styles}
          onClose={() => setHistSel(null)}
        />
      </View>
    </Modal>
  );
}

const ui = StyleSheet.create({
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 3, height: 32 },
});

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
    scroll: { paddingHorizontal: 16, paddingTop: 2, gap: 10 },

    diaHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      minHeight: 28,
      marginTop: 6,
    },
    seccion: { color: colors.text, fontSize: 15, fontWeight: "500" },
    volverHoy: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.greenBorder,
    },
    volverHoyText: { color: colors.green, fontSize: 12, fontWeight: "400" },

    dateNav: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 8,
      padding: 3,
    },
    dateBtn: { width: 34, height: 32, borderRadius: 6, alignItems: "center", justifyContent: "center" },
    fechaBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 7,
      height: 32,
    },
    fechaText: {
      flexShrink: 1,
      color: colors.text,
      fontSize: 13,
      fontWeight: "500",
      textTransform: "capitalize",
    },

    // Lista de resultados: un solo bloque con filas, sin tarjetas sueltas.
    lista: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
      overflow: "hidden",
    },
    fila: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
    },
    filaPrimera: { borderTopWidth: 0 },
    filaInfo: { flex: 1, minWidth: 0, gap: 2 },
    filaTituloRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    filaTitulo: { flexShrink: 1, color: colors.muted, fontSize: 12, fontWeight: "400" },
    valor: { color: colors.text, fontSize: 18, fontWeight: "500" },
    unidad: { color: colors.muted, fontSize: 12, fontWeight: "400" },
    ayuda: { color: colors.muted, fontSize: 11.5, fontWeight: "400", lineHeight: 16 },

    // Detalle / historial completo por métrica
    detOverlay: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.55)",
      justifyContent: "center",
      padding: 18,
    },
    detCard: {
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 12,
      padding: 14,
      gap: 8,
    },
    detHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
    detHeadLeft: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 7 },
    detTitle: { flexShrink: 1, color: colors.text, fontSize: 15, fontWeight: "500" },
    detSub: { color: colors.muted, fontSize: 11.5, fontWeight: "400" },
    detFila: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      paddingVertical: 8,
      borderTopWidth: 1,
      borderTopColor: colors.cardBorder,
    },
    detFecha: { flexShrink: 1, color: colors.muted, fontSize: 12.5, fontWeight: "400", textTransform: "capitalize" },
    detValor: { color: colors.text, fontSize: 13.5, fontWeight: "500" },
    detUnidad: { color: colors.muted, fontSize: 11.5, fontWeight: "400" },
    detVacio: { color: colors.muted, fontSize: 12.5, fontWeight: "400", paddingVertical: 12, textAlign: "center" },
  });
