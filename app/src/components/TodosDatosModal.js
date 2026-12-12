import React, { useEffect, useMemo, useState } from "react";
import { View, Text, TouchableOpacity, Modal, ScrollView, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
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
const mesDe = (key) => String(key).slice(0, 7);
const mesLabel = (ym) => {
  const t = new Date(`${ym}-01T00:00:00`).toLocaleDateString("es-AR", { month: "long", year: "numeric" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const fechaLarga = (key) =>
  new Date(`${key}T00:00:00`).toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" });
// Todos los días de un mes ("YYYY-MM") como claves YYYY-MM-DD.
const diasDelMes = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  const cuantos = new Date(y, m, 0).getDate();
  return Array.from({ length: cuantos }, (_, i) => `${ym}-${pad(i + 1)}`);
};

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

// Barras de un mes entero, una por día: la del día elegido va en color pleno.
function BarrasMes({ dias, valores, fecha, color, track }) {
  const max = Math.max(...valores, 1);
  return (
    <View style={ui.mesBars}>
      {dias.map((k, i) => {
        const v = valores[i];
        return (
          <View
            key={k}
            style={{
              flex: 1,
              height: v > 0 ? Math.max(3, Math.round((v / max) * 52)) : 2,
              borderRadius: 1.5,
              backgroundColor: v > 0 ? (k === fecha ? color : `${color}59`) : track,
            }}
          />
        );
      })}
    </View>
  );
}

// Un resultado por dentro: es una pantalla (no una ventana encima). El mes se
// recorre con el calendario, que marca con un punto los días con registro; al
// tocar un día se ve su valor. Así nunca queda una lista interminable.
function DetalleMetrica({ metric, fecha, hoy, mes, calKey, onFecha, onMes, onVolverHoy, colors, styles, padBottom }) {
  const { titulo, color, unidad, getVal, fmt, tipo } = metric;
  const dias = diasDelMes(mes);
  const valores = dias.map((k) => (k <= hoy ? getVal(k) : 0));
  const conDatos = valores.filter((v) => v > 0);
  const n = conDatos.length;
  const total = conDatos.reduce((a, v) => a + v, 0);
  const tiles = !n
    ? []
    : tipo === "medida"
    ? [
        { lbl: "Promedio", v: total / n },
        { lbl: "Mínimo", v: Math.min(...conDatos) },
        { lbl: "Máximo", v: Math.max(...conDatos) },
      ]
    : [
        { lbl: "Total", v: total },
        { lbl: "Promedio por día", v: total / n },
        { lbl: "Mejor día", v: Math.max(...conDatos) },
      ];
  const valorDia = getVal(fecha);
  const esHoy = fecha === hoy;
  return (
    <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: padBottom }]}>
      <CalendarioFechas
        key={calKey}
        fechaSel={fecha}
        tieneDatos={(k) => getVal(k) > 0}
        onSelect={onFecha}
        onCambiarMes={onMes}
      />

      <View style={styles.diaCard}>
        <View style={styles.diaCardInfo}>
          <Text style={styles.diaCardFecha} numberOfLines={1}>
            {esHoy ? "Hoy" : fechaLarga(fecha)}
          </Text>
          {valorDia > 0 ? (
            <Text style={styles.diaCardValor} numberOfLines={1}>
              {fmt(valorDia)} <Text style={styles.unidad}>{unidad}</Text>
            </Text>
          ) : (
            <Text style={styles.diaCardVacio}>Sin registro este día</Text>
          )}
        </View>
        {esHoy ? null : (
          <TouchableOpacity style={styles.volverHoy} onPress={onVolverHoy} accessibilityRole="button">
            <Ionicons name="return-up-back" size={13} color={colors.green} />
            <Text style={styles.volverHoyText}>Volver a hoy</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.diaHead}>
        <Text style={styles.seccion}>{mesLabel(mes)}</Text>
        <Text style={styles.mesCuenta}>
          {n === 0 ? "Sin registros" : n === 1 ? "1 día con registro" : `${n} días con registro`}
        </Text>
      </View>
      {n ? (
        <>
          <View style={styles.tiles}>
            {tiles.map((t, i) => (
              <View key={t.lbl} style={[styles.tile, i > 0 && styles.tileMedio]}>
                <Text style={styles.tileNum} numberOfLines={1}>
                  {fmt(t.v)} <Text style={styles.tileUnidad}>{unidad}</Text>
                </Text>
                <Text style={styles.tileLbl} numberOfLines={1}>
                  {t.lbl}
                </Text>
              </View>
            ))}
          </View>
          <View style={styles.mesGrafico}>
            <BarrasMes dias={dias} valores={valores} fecha={fecha} color={color} track={colors.cardBorder} />
            <View style={styles.mesEje}>
              <Text style={styles.mesEjeTxt}>1</Text>
              <Text style={styles.mesEjeTxt}>{Math.round(dias.length / 2)}</Text>
              <Text style={styles.mesEjeTxt}>{dias.length}</Text>
            </View>
          </View>
        </>
      ) : (
        <Text style={styles.detVacio}>
          No hay registros de {titulo.toLowerCase()} en este mes. Pasá de mes con las flechas del calendario.
        </Text>
      )}
    </ScrollView>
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
  const [histSel, setHistSel] = useState(null); // resultado abierto por dentro (pantalla de detalle)
  const [mesVisto, setMesVisto] = useState(mesDe(hoyReal)); // mes que muestra el calendario del detalle
  const [calKey, setCalKey] = useState(0); // rearma el calendario cuando hay que llevarlo a otro mes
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
      setHistSel(null);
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
      tipo: "suma",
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
      tipo: "suma",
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
      tipo: "suma",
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
      tipo: "medida",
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
      tipo: "suma",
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
      tipo: "suma",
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
      tipo: "medida",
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
  const metricaSel = histSel ? METRICAS.find((m) => m.titulo === histSel) : null;
  const abrirDetalle = (titulo) => {
    setMesVisto(mesDe(fecha));
    setCalAbierto(false);
    setHistSel(titulo);
  };
  // El botón de atrás (y el gesto de Android) sale primero del detalle.
  const atras = () => (metricaSel ? setHistSel(null) : onClose());

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={atras}>
      <View style={[styles.safe, { paddingTop: insets.top }]}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={atras}
            hitSlop={10}
            style={styles.headBtn}
            accessibilityRole="button"
            accessibilityLabel={metricaSel ? "Volver a todos los resultados" : "Volver"}
          >
            <Ionicons name="chevron-back" size={18} color={colors.text} />
          </TouchableOpacity>
          {metricaSel ? <Ionicons name={metricaSel.icon} size={16} color={metricaSel.color} /> : null}
          <Text style={styles.title} numberOfLines={1}>
            {metricaSel ? metricaSel.titulo : "Todos los resultados"}
          </Text>
        </View>

        {metricaSel ? (
          <DetalleMetrica
            metric={metricaSel}
            fecha={fecha}
            hoy={hoyReal}
            mes={mesVisto}
            calKey={`${metricaSel.titulo}:${calKey}`}
            onFecha={(k) => {
              setFecha(k);
              setMesVisto(mesDe(k));
            }}
            onMes={setMesVisto}
            onVolverHoy={() => {
              setFecha(hoyReal);
              setMesVisto(mesDe(hoyReal));
              setCalKey((v) => v + 1);
            }}
            colors={colors}
            styles={styles}
            padBottom={insets.bottom + 28}
          />
        ) : (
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
                onPress={() => abrirDetalle(m.titulo)}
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
          <Text style={styles.ayuda}>Las barras son los 7 días hasta la fecha elegida. Tocá un resultado para ver su mes en el calendario.</Text>
        </ScrollView>
        )}
      </View>
    </Modal>
  );
}

const ui = StyleSheet.create({
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 3, height: 32 },
  mesBars: { flexDirection: "row", alignItems: "flex-end", gap: 2, height: 54 },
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

    // Un resultado por dentro (pantalla de detalle)
    diaCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
      paddingVertical: 10,
      paddingHorizontal: 12,
    },
    diaCardInfo: { flex: 1, minWidth: 0, gap: 2 },
    diaCardFecha: { color: colors.muted, fontSize: 12, fontWeight: "400", textTransform: "capitalize" },
    diaCardValor: { color: colors.text, fontSize: 20, fontWeight: "500" },
    diaCardVacio: { color: colors.muted, fontSize: 13.5, fontWeight: "400" },
    mesCuenta: { color: colors.muted, fontSize: 12, fontWeight: "400" },
    tiles: {
      flexDirection: "row",
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
    },
    tile: { flex: 1, minWidth: 0, alignItems: "center", gap: 1, paddingVertical: 10, paddingHorizontal: 4 },
    tileMedio: { borderLeftWidth: 1, borderLeftColor: colors.cardBorder },
    tileNum: { color: colors.text, fontSize: 14.5, fontWeight: "500" },
    tileUnidad: { color: colors.muted, fontSize: 10.5, fontWeight: "400" },
    tileLbl: { color: colors.muted, fontSize: 11, fontWeight: "400" },
    mesGrafico: {
      borderWidth: 1,
      borderColor: colors.cardBorder,
      borderRadius: 10,
      paddingTop: 12,
      paddingBottom: 6,
      paddingHorizontal: 12,
      gap: 4,
    },
    mesEje: { flexDirection: "row", justifyContent: "space-between" },
    mesEjeTxt: { color: colors.muted, fontSize: 10.5, fontWeight: "400" },
    detVacio: { color: colors.muted, fontSize: 12.5, fontWeight: "400", lineHeight: 18, paddingVertical: 12, textAlign: "center" },
  });
