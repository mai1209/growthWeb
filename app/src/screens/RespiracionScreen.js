// Respiración guiada — igual que la web: elegís un ritmo y seguís el punto.
// En la app no hay sonido: el cambio de paso se avisa con una vibración.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Vibration,
  Platform,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, Path } from "react-native-svg";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import * as SecureStore from "expo-secure-store";
import { useTheme } from "../theme";
import { mantenerPantalla } from "../utils/pantallaActiva";
import {
  CICLOS_MAX,
  LIENZO,
  METODOS,
  PROPIA_DEFAULT,
  SEGUNDOS_MAX,
  VIAS,
  TIPOS,
  centroDeTexto,
  colorDeTipo,
  estadoEn,
  fasesDe,
  limpiarCiclos,
  limpiarPropia,
  metodoPorId,
  ritmoDe,
  segundosDeCiclo,
  suavizar,
  textoDuracion,
  textoVia,
  tramosDe,
} from "../utils/respiracion";

const KEY = "respiracion-prefs-v1";
const PREPARACION_MS = 3000;
const PREFS_DEFAULT = {
  metodo: METODOS[0].id,
  modo: "circulo",
  ciclos: {},
  propia: { ...PROPIA_DEFAULT },
  vibrar: true,
};

const limpiarPrefs = (raw = {}) => ({
  metodo: metodoPorId(raw.metodo).id,
  modo: raw.modo === "recorrido" ? "recorrido" : "circulo",
  ciclos: raw.ciclos && typeof raw.ciclos === "object" ? raw.ciclos : {},
  propia: limpiarPropia(raw.propia || PROPIA_DEFAULT),
  vibrar: raw.vibrar !== false,
});

// Una vibración distinta por paso (en iPhone el sistema usa siempre la misma).
const VIBRACIONES = {
  inhalar: 70,
  sostener: [0, 50, 90, 50],
  soltar: 180,
  pausa: 50,
  fin: [0, 220, 140, 220],
};

const vibrar = (clave) => {
  try {
    Vibration.vibrate(Platform.OS === "ios" && clave !== "fin" ? 1 : VIBRACIONES[clave]);
  } catch {
    // sin vibración: queda la guía visual
  }
};

// Por dónde va el aire en un paso (nariz o boca).
function SelectorVia({ etiqueta, valor, onChange, styles }) {
  return (
    <View style={styles.contador}>
      <Text style={styles.contadorEtiqueta}>{etiqueta}</Text>
      <View style={styles.modos}>
        {VIAS.map((via) => {
          const activo = valor === via;
          return (
            <TouchableOpacity
              key={via}
              style={[styles.modo, activo && styles.modoActivo]}
              onPress={() => onChange(via)}
              accessibilityRole="button"
              accessibilityLabel={`${etiqueta} la ${via}`}
              accessibilityState={{ selected: activo }}
            >
              <Text style={[styles.modoText, activo && styles.modoTextActivo]}>
                {via === "boca" ? "Boca" : "Nariz"}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

function Contador({ etiqueta, valor, min, max, unidad, onChange, styles, colors }) {
  const sinMenos = valor <= min;
  const sinMas = valor >= max;
  return (
    <View style={styles.contador}>
      <Text style={styles.contadorEtiqueta}>{etiqueta}</Text>
      <View style={styles.contadorControles}>
        <TouchableOpacity
          style={[styles.contadorBtn, sinMenos && styles.apagado]}
          onPress={() => onChange(valor - 1)}
          disabled={sinMenos}
          hitSlop={6}
          accessibilityLabel={`Menos ${etiqueta.toLowerCase()}`}
        >
          <Ionicons name="remove" size={15} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.contadorValor}>
          {valor}
          {unidad ? <Text style={styles.contadorUnidad}> {unidad}</Text> : null}
        </Text>
        <TouchableOpacity
          style={[styles.contadorBtn, sinMas && styles.apagado]}
          onPress={() => onChange(valor + 1)}
          disabled={sinMas}
          hitSlop={6}
          accessibilityLabel={`Más ${etiqueta.toLowerCase()}`}
        >
          <Ionicons name="add" size={15} color={colors.text} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function RespiracionScreen() {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { width } = useWindowDimensions();
  const lado = Math.min(320, width - 72);

  const [prefs, setPrefs] = useState(PREFS_DEFAULT);
  // quieto | preparando | respirando | pausado | terminado
  const [estado, setEstado] = useState("quieto");
  const [ms, setMs] = useState(0);
  const [prepMs, setPrepMs] = useState(0);

  useEffect(() => {
    SecureStore.getItemAsync(KEY)
      .then((raw) => {
        if (raw) setPrefs(limpiarPrefs(JSON.parse(raw)));
      })
      .catch(() => {});
  }, []);

  const guardar = (cambios) =>
    setPrefs((prev) => {
      const next = { ...prev, ...cambios };
      SecureStore.setItemAsync(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });

  const metodo = metodoPorId(prefs.metodo);
  const fases = useMemo(() => fasesDe(metodo, prefs.propia), [metodo, prefs.propia]);
  const ciclos = limpiarCiclos(prefs.ciclos[metodo.id], metodo.ciclos);
  const segundosTotales = segundosDeCiclo(fases) * ciclos;

  /* ----- Reloj ----- */
  const reloj = useRef({ ms: 0, prepMs: 0, ultimo: 0, paso: "" });
  const datos = useRef({ fases, ciclos, vibrar: prefs.vibrar });
  datos.current = { fases, ciclos, vibrar: prefs.vibrar };

  const reiniciar = useCallback(() => {
    reloj.current = { ms: 0, prepMs: 0, ultimo: 0, paso: "" };
    setMs(0);
    setPrepMs(0);
    setEstado("quieto");
  }, []);

  // Cambiar el ritmo en medio de una sesión la corta: los tiempos ya no valen.
  const claveRitmo = `${metodo.id}|${ritmoDe(fases)}|${ciclos}`;
  useEffect(() => {
    reiniciar();
  }, [claveRitmo, reiniciar]);

  useEffect(() => {
    if (estado !== "preparando" && estado !== "respirando") return undefined;
    let cuadro = 0;
    reloj.current.ultimo = Date.now();

    const avanzar = () => {
      const r = reloj.current;
      const ahora = Date.now();
      // Si la app estuvo en segundo plano, ese tiempo no cuenta (queda como en pausa).
      const delta = Math.min(250, Math.max(0, ahora - r.ultimo));
      r.ultimo = ahora;
      const { fases: f, ciclos: c, vibrar: conVibracion } = datos.current;

      if (estado === "preparando") {
        r.prepMs += delta;
        if (r.prepMs >= PREPARACION_MS) {
          setEstado("respirando");
          return;
        }
        setPrepMs(r.prepMs);
      } else {
        r.ms += delta;
        const e = estadoEn(f, c, r.ms);
        if (e.terminado) {
          setMs(r.ms);
          setEstado("terminado");
          if (conVibracion) vibrar("fin");
          return;
        }
        const paso = `${e.ciclo}-${e.indice}`;
        if (paso !== r.paso) {
          r.paso = paso;
          if (conVibracion) vibrar(e.fase.tipo);
        }
        setMs(r.ms);
      }
      cuadro = requestAnimationFrame(avanzar);
    };

    cuadro = requestAnimationFrame(avanzar);
    return () => cancelAnimationFrame(cuadro);
  }, [estado]);

  // La pantalla no se apaga mientras respirás.
  const ocupado = estado === "preparando" || estado === "respirando";
  useEffect(() => {
    if (!ocupado) return undefined;
    mantenerPantalla(true, "respiracion");
    return () => mantenerPantalla(false, "respiracion");
  }, [ocupado]);

  const empezar = () => {
    if (estado === "quieto" || estado === "terminado") {
      reloj.current = { ms: 0, prepMs: 0, ultimo: 0, paso: "" };
      setMs(0);
      setPrepMs(0);
      setEstado("preparando");
    } else if (estado === "pausado") {
      setEstado(reloj.current.prepMs >= PREPARACION_MS ? "respirando" : "preparando");
    } else {
      setEstado("pausado");
    }
  };

  /* ----- Qué se dibuja ----- */
  const enMarcha = estado === "respirando" || (estado === "pausado" && reloj.current.prepMs >= PREPARACION_MS);
  const e = estadoEn(fases, ciclos, estado === "terminado" ? Infinity : enMarcha ? ms : 0);
  const mostrandoPaso = enMarcha || estado === "terminado";
  const tramos = useMemo(
    () => tramosDe(fases, prefs.modo, mostrandoPaso ? e.ciclo : 0),
    [fases, prefs.modo, mostrandoPaso, e.ciclo]
  );
  const color = (tipo) => colorDeTipo(tipo, !isDark);
  const tipoActual = mostrandoPaso ? e.fase.tipo : fases[0].tipo;
  const [px, py] = mostrandoPaso ? tramos[e.indice].punto(e.progreso) : tramos[0].punto(0);
  const aire = mostrandoPaso ? suavizar(e.aire) : 0;
  const preparando = estado === "preparando" || (estado === "pausado" && !enMarcha);
  const cuentaPrep = Math.max(1, Math.ceil((PREPARACION_MS - prepMs) / 1000));
  const faltan = Math.max(0, Math.ceil(segundosTotales - ms / 1000));
  // En los triángulos el texto va corrido hacia donde hay más lugar (en flujo, no absoluto).
  const bajarTexto = (centroDeTexto(fases, prefs.modo) - 0.5) * lado * 2;

  const cambiarPropia = (campo, valor) => guardar({ propia: limpiarPropia({ ...prefs.propia, [campo]: valor }) });

  return (
    <SafeAreaView style={styles.safe} edges={[]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={styles.titulo}>Respiración</Text>
        <Text style={styles.bajada}>Elegí un ritmo y seguí el punto.</Text>

        {/* Ritmos */}
        <View style={styles.metodos}>
          {METODOS.map((m) => {
            const activo = m.id === metodo.id;
            return (
              <TouchableOpacity
                key={m.id}
                style={[styles.metodo, activo && styles.metodoActivo]}
                onPress={() => guardar({ metodo: m.id })}
                accessibilityState={{ selected: activo }}
              >
                <Text style={styles.metodoNombre} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                  {m.nombre}
                </Text>
                <Text style={[styles.metodoRitmo, activo && { color: colors.text }]}>
                  {ritmoDe(fasesDe(m, prefs.propia))}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Escenario */}
        <View style={styles.escenario}>
          <View style={styles.barra}>
            <View style={styles.modos}>
              {[
                ["circulo", "Círculo"],
                ["recorrido", "Recorrido"],
              ].map(([valor, nombre]) => {
                const activo = prefs.modo === valor;
                return (
                  <TouchableOpacity
                    key={valor}
                    style={[styles.modo, activo && styles.modoActivo]}
                    onPress={() => guardar({ modo: valor })}
                  >
                    <Text style={[styles.modoText, activo && styles.modoTextActivo]}>{nombre}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TouchableOpacity
              style={styles.vibrarBtn}
              onPress={() => guardar({ vibrar: !prefs.vibrar })}
              hitSlop={6}
              accessibilityLabel={prefs.vibrar ? "Vibración prendida" : "Vibración apagada"}
            >
              <MaterialCommunityIcons
                name={prefs.vibrar ? "vibrate" : "vibrate-off"}
                size={18}
                color={prefs.vibrar ? colors.text : colors.muted}
              />
            </TouchableOpacity>
          </View>

          {/* El Svg va absoluto de fondo y el texto en flujo, centrado. */}
          <View style={[styles.guia, { width: lado, height: lado }]}>
            <Svg
              width={lado}
              height={lado}
              viewBox={`0 0 ${LIENZO} ${LIENZO}`}
              style={StyleSheet.absoluteFill}
            >
              {prefs.modo === "circulo" ? (
                <Circle
                  cx={LIENZO / 2}
                  cy={LIENZO / 2}
                  r={38 + 48 * aire}
                  fill={color(tipoActual)}
                  opacity={0.16}
                />
              ) : null}
              {tramos.map((t, i) => (
                <Path
                  key={`base-${i}`}
                  d={t.d}
                  stroke={color(t.tipo)}
                  strokeWidth={6}
                  strokeLinecap="round"
                  fill="none"
                  opacity={0.22}
                />
              ))}
              {mostrandoPaso
                ? tramos.map((t, i) => {
                    if (i > e.indice) return null;
                    const d = i < e.indice || estado === "terminado" ? t.d : t.parcial(e.progreso);
                    return (
                      <Path
                        key={`hecho-${i}`}
                        d={d}
                        stroke={color(t.tipo)}
                        strokeWidth={6}
                        strokeLinecap="round"
                        fill="none"
                      />
                    );
                  })
                : null}
              <Circle cx={px} cy={py} r={9} fill={colors.text} stroke={color(tipoActual)} strokeWidth={3} />
            </Svg>

            <View style={[styles.centro, bajarTexto >= 0 ? { marginTop: bajarTexto } : { marginBottom: -bajarTexto }]}>
              {estado === "terminado" ? (
                <>
                  <View style={styles.listoIcono}>
                    <Ionicons name="checkmark" size={22} color="#06210a" />
                  </View>
                  <Text style={styles.verbo}>Listo</Text>
                  <Text style={styles.via}>
                    {ciclos} {ciclos === 1 ? "vuelta" : "vueltas"} en {textoDuracion(segundosTotales)}
                  </Text>
                </>
              ) : preparando ? (
                <>
                  <Text style={styles.cuenta}>{cuentaPrep}</Text>
                  <Text style={styles.verbo}>Preparate</Text>
                  <Text style={styles.via}>Soltá el aire</Text>
                </>
              ) : enMarcha ? (
                <>
                  <Text style={styles.cuenta}>{e.cuenta}</Text>
                  <Text style={[styles.verbo, { color: color(e.fase.tipo) }]}>{TIPOS[e.fase.tipo].verbo}</Text>
                  <Text style={styles.via}>{textoVia(e.fase) || " "}</Text>
                </>
              ) : (
                <>
                  <Text style={styles.ritmo}>{ritmoDe(fases)}</Text>
                  <Text style={styles.via}>segundos por paso</Text>
                </>
              )}
            </View>
          </View>

          <Text style={styles.vuelta}>
            {enMarcha
              ? `Vuelta ${e.ciclo + 1} de ${ciclos} · faltan ${textoDuracion(faltan)}`
              : estado === "terminado"
                ? "Quedate un momento respirando normal."
                : metodo.detalle}
          </Text>

          <View style={styles.pasos}>
            {fases.map((f, i) => {
              const actual = enMarcha && i === e.indice;
              return (
                <View key={f.tipo} style={[styles.paso, actual && { borderColor: colors.text }]}>
                  <View style={styles.pasoNombre}>
                    <View style={[styles.pasoColor, { backgroundColor: color(f.tipo) }]} />
                    <Text
                      style={[styles.pasoText, { flexShrink: 1 }, actual && { color: colors.text }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                    >
                      {TIPOS[f.tipo].nombre}
                    </Text>
                  </View>
                  <Text style={styles.pasoText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                    {f.segundos} s{f.via ? ` · ${f.via}` : ""}
                  </Text>
                </View>
              );
            })}
          </View>

          <View style={styles.acciones}>
            <TouchableOpacity style={styles.principal} onPress={empezar}>
              <Ionicons name={ocupado ? "pause" : "play"} size={15} color="#06210a" />
              <Text style={styles.principalText}>
                {ocupado
                  ? "Pausar"
                  : estado === "pausado"
                    ? "Seguir"
                    : estado === "terminado"
                      ? "Repetir"
                      : "Empezar"}
              </Text>
            </TouchableOpacity>
            {estado !== "quieto" ? (
              <TouchableOpacity style={styles.secundario} onPress={reiniciar}>
                <Ionicons name="refresh" size={15} color={colors.text} />
                <Text style={styles.secundarioText}>Reiniciar</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {/* Ajustes */}
        <View style={styles.ajustes}>
          <Contador
            etiqueta="Repeticiones"
            valor={ciclos}
            min={1}
            max={CICLOS_MAX}
            onChange={(v) => guardar({ ciclos: { ...prefs.ciclos, [metodo.id]: limpiarCiclos(v, metodo.ciclos) } })}
            styles={styles}
            colors={colors}
          />
          <Text style={styles.nota}>Dura {textoDuracion(segundosTotales)}.</Text>

          {metodo.id === "propia" ? (
            <>
              <Contador etiqueta="Inhalar" unidad="s" valor={prefs.propia.inhalar} min={1} max={SEGUNDOS_MAX} onChange={(v) => cambiarPropia("inhalar", v)} styles={styles} colors={colors} />
              <SelectorVia etiqueta="Inhalar por" valor={prefs.propia.inhalarPor} onChange={(v) => cambiarPropia("inhalarPor", v)} styles={styles} />
              <Contador etiqueta="Sostener" unidad="s" valor={prefs.propia.sostener} min={0} max={SEGUNDOS_MAX} onChange={(v) => cambiarPropia("sostener", v)} styles={styles} colors={colors} />
              <Contador etiqueta="Soltar" unidad="s" valor={prefs.propia.soltar} min={1} max={SEGUNDOS_MAX} onChange={(v) => cambiarPropia("soltar", v)} styles={styles} colors={colors} />
              <SelectorVia etiqueta="Soltar por" valor={prefs.propia.soltarPor} onChange={(v) => cambiarPropia("soltarPor", v)} styles={styles} />
              <Contador etiqueta="Pausa" unidad="s" valor={prefs.propia.pausa} min={0} max={SEGUNDOS_MAX} onChange={(v) => cambiarPropia("pausa", v)} styles={styles} colors={colors} />
            </>
          ) : null}

          <Text style={styles.nota}>Respirá cómodo. Si te mareás, pará y volvé a tu ritmo normal.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (colors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    scroll: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 40 },
    titulo: { color: colors.text, fontSize: 20, fontWeight: "400" },
    bajada: { color: colors.muted, fontSize: 13, fontWeight: "400", marginTop: 3 },

    metodos: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
    metodo: {
      flexGrow: 1,
      flexBasis: "30%",
      paddingVertical: 9,
      paddingHorizontal: 10,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      gap: 2,
    },
    metodoActivo: { borderColor: "#75f94c" },
    metodoNombre: { color: colors.text, fontSize: 13.5, fontWeight: "400" },
    metodoRitmo: { color: colors.muted, fontSize: 12, fontWeight: "400" },

    escenario: {
      marginTop: 14,
      alignItems: "center",
      gap: 12,
    },
    barra: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", alignSelf: "stretch" },
    modos: {
      flexDirection: "row",
      gap: 3,
      padding: 3,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    modo: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 6 },
    modoActivo: { backgroundColor: "#75f94c" },
    modoText: { color: colors.muted, fontSize: 12.5, fontWeight: "400" },
    modoTextActivo: { color: "#06210a" },
    vibrarBtn: {
      width: 36,
      height: 36,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 9,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },

    guia: { alignItems: "center", justifyContent: "center" },
    centro: { alignItems: "center", gap: 2, maxWidth: "62%" },
    cuenta: { color: colors.text, fontSize: 60, fontWeight: "400", lineHeight: 64 },
    ritmo: { color: colors.text, fontSize: 28, fontWeight: "400" },
    verbo: { color: colors.text, fontSize: 17, fontWeight: "400" },
    via: { color: colors.muted, fontSize: 12.5, fontWeight: "400", textAlign: "center" },
    listoIcono: {
      width: 42,
      height: 42,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 10,
      backgroundColor: "#75f94c",
      marginBottom: 4,
    },

    vuelta: {
      color: colors.muted,
      fontSize: 12.5,
      fontWeight: "400",
      lineHeight: 18,
      textAlign: "center",
      minHeight: 36,
    },
    // Los pasos van siempre en una fila, cada uno en dos renglones
    pasos: { flexDirection: "row", alignSelf: "stretch", gap: 6 },
    paso: {
      flex: 1,
      gap: 3,
      paddingVertical: 6,
      paddingHorizontal: 7,
      borderRadius: 7,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    pasoNombre: { flexDirection: "row", alignItems: "center", gap: 5 },
    pasoColor: { width: 8, height: 8, borderRadius: 2 },
    pasoText: { color: colors.muted, fontSize: 12, fontWeight: "400" },

    acciones: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8 },
    principal: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      minWidth: 140,
      paddingVertical: 10,
      paddingHorizontal: 18,
      borderRadius: 9,
      backgroundColor: "#75f94c",
    },
    principalText: { color: "#06210a", fontSize: 14, fontWeight: "400" },
    secundario: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingVertical: 10,
      paddingHorizontal: 16,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    secundarioText: { color: colors.text, fontSize: 14, fontWeight: "400" },

    ajustes: {
      marginTop: 12,
      padding: 12,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: colors.cardBorder,
      gap: 10,
    },
    contador: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
    contadorEtiqueta: { color: colors.text, fontSize: 14, fontWeight: "400" },
    contadorControles: { flexDirection: "row", alignItems: "center", gap: 8 },
    contadorBtn: {
      width: 32,
      height: 32,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 7,
      borderWidth: 1,
      borderColor: colors.cardBorder,
    },
    apagado: { opacity: 0.35 },
    contadorValor: { minWidth: 44, color: colors.text, fontSize: 14.5, fontWeight: "400", textAlign: "center" },
    contadorUnidad: { color: colors.muted, fontSize: 12 },
    nota: { color: colors.muted, fontSize: 12, fontWeight: "400", lineHeight: 17 },
  });
