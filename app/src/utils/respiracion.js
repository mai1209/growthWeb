// Respiración guiada: métodos, reloj y dibujo del recorrido.
// Todo es cálculo puro (sin React), así la web y la app usan la misma lógica.

// Cada paso tiene su color de marca: se usa en el recorrido y en el texto.
export const TIPOS = {
  inhalar: { verbo: "Inhalá", nombre: "Inhalar", color: "#75f94c", colorClaro: "#3bcb23" },
  sostener: { verbo: "Sostené", nombre: "Sostener", color: "#b68b35", colorClaro: "#b68b35" },
  soltar: { verbo: "Soltá", nombre: "Soltar", color: "#cf522a", colorClaro: "#cf522a" },
  pausa: { verbo: "Esperá", nombre: "Pausa", color: "#a3ab3c", colorClaro: "#8f9632" },
};

export const colorDeTipo = (tipo, claro = false) =>
  (claro ? TIPOS[tipo]?.colorClaro : TIPOS[tipo]?.color) || "#75f94c";

export const METODOS = [
  {
    id: "478",
    nombre: "4-7-8",
    para: "Para relajarte antes de dormir",
    detalle:
      "Inhalá por la nariz, sostené el aire y soltá despacio por la boca. Es el método del Dr. Andrew Weil.",
    fases: [
      { tipo: "inhalar", segundos: 4, via: "nariz" },
      { tipo: "sostener", segundos: 7 },
      { tipo: "soltar", segundos: 8, via: "boca" },
    ],
    ciclos: 4,
  },
  {
    id: "cuadrada",
    nombre: "Cuadrada",
    para: "Para enfocarte",
    detalle: "Cuatro pasos iguales: inhalá, sostené, soltá y esperá. Todo por la nariz.",
    fases: [
      { tipo: "inhalar", segundos: 4, via: "nariz" },
      { tipo: "sostener", segundos: 4 },
      { tipo: "soltar", segundos: 4, via: "nariz" },
      { tipo: "pausa", segundos: 4 },
    ],
    ciclos: 6,
  },
  {
    id: "coherente",
    nombre: "Coherente",
    para: "Para equilibrarte",
    detalle: "Inhalá y soltá al mismo ritmo, sin pausas y por la nariz.",
    fases: [
      { tipo: "inhalar", segundos: 5, via: "nariz" },
      { tipo: "soltar", segundos: 5, via: "nariz" },
    ],
    ciclos: 12,
  },
  {
    id: "relajante",
    nombre: "Relajante",
    para: "Para aflojar tensión",
    detalle: "Soltá más largo de lo que inhalás: entra por la nariz y sale por la boca.",
    fases: [
      { tipo: "inhalar", segundos: 4, via: "nariz" },
      { tipo: "soltar", segundos: 6, via: "boca" },
    ],
    ciclos: 10,
  },
  {
    id: "propia",
    nombre: "A tu medida",
    para: "Armá tu propio ritmo",
    detalle: "Elegí cuántos segundos dura cada paso.",
    fases: null, // salen de la config del usuario
    ciclos: 6,
  },
];

export const PROPIA_DEFAULT = { inhalar: 4, sostener: 4, soltar: 6, pausa: 0, soltarPor: "boca" };

export const SEGUNDOS_MAX = 20;
export const CICLOS_MAX = 30;

const entero = (v, min, max, porDefecto) => {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return porDefecto;
  return Math.min(max, Math.max(min, n));
};

// Inhalar y soltar duran al menos 1 segundo; sostener y pausa pueden ser 0.
export const limpiarPropia = (propia = {}) => ({
  inhalar: entero(propia.inhalar, 1, SEGUNDOS_MAX, PROPIA_DEFAULT.inhalar),
  sostener: entero(propia.sostener, 0, SEGUNDOS_MAX, PROPIA_DEFAULT.sostener),
  soltar: entero(propia.soltar, 1, SEGUNDOS_MAX, PROPIA_DEFAULT.soltar),
  pausa: entero(propia.pausa, 0, SEGUNDOS_MAX, PROPIA_DEFAULT.pausa),
  soltarPor: propia.soltarPor === "nariz" ? "nariz" : "boca",
});

export const limpiarCiclos = (v, porDefecto = 6) => entero(v, 1, CICLOS_MAX, porDefecto);

export const metodoPorId = (id) => METODOS.find((m) => m.id === id) || METODOS[0];

// Pasos de un método (los del ritmo propio salen de su config; los de 0 s no cuentan).
export const fasesDe = (metodo, propia = PROPIA_DEFAULT) => {
  if (metodo?.fases) return metodo.fases;
  const p = limpiarPropia(propia);
  return [
    { tipo: "inhalar", segundos: p.inhalar, via: "nariz" },
    { tipo: "sostener", segundos: p.sostener },
    { tipo: "soltar", segundos: p.soltar, via: p.soltarPor },
    { tipo: "pausa", segundos: p.pausa },
  ].filter((f) => f.segundos > 0);
};

// "4 · 7 · 8"
export const ritmoDe = (fases) => fases.map((f) => f.segundos).join(" · ");

export const segundosDeCiclo = (fases) => fases.reduce((s, f) => s + f.segundos, 0);

// "1 min 16 s", "40 s", "2 min"
export const textoDuracion = (segundos) => {
  const s = Math.max(0, Math.round(segundos));
  const min = Math.floor(s / 60);
  const resto = s % 60;
  if (!min) return `${resto} s`;
  return resto ? `${min} min ${resto} s` : `${min} min`;
};

// "por la nariz" / "por la boca" (los pasos sin aire en movimiento no lo llevan)
export const textoVia = (fase) => (fase?.via ? `por la ${fase.via}` : "");

// Dónde estamos a los `ms` de haber empezado.
//   ciclo (desde 0), indice del paso, progreso del paso (0 a 1),
//   cuenta (1, 2, 3… del paso) y aire (0 = pulmones vacíos, 1 = llenos).
export const estadoEn = (fases, ciclos, ms) => {
  const msCiclo = segundosDeCiclo(fases) * 1000;
  const total = msCiclo * ciclos;
  if (!msCiclo || ms >= total) {
    const ultima = fases.length - 1;
    const tipoFinal = fases[ultima]?.tipo;
    return {
      terminado: true,
      ciclo: Math.max(0, ciclos - 1),
      indice: Math.max(0, ultima),
      fase: fases[ultima] || null,
      progreso: 1,
      cuenta: fases[ultima]?.segundos || 0,
      aire: tipoFinal === "inhalar" || tipoFinal === "sostener" ? 1 : 0,
    };
  }
  const t = Math.max(0, ms);
  const ciclo = Math.floor(t / msCiclo);
  let resto = t - ciclo * msCiclo;
  let indice = 0;
  while (indice < fases.length - 1 && resto >= fases[indice].segundos * 1000) {
    resto -= fases[indice].segundos * 1000;
    indice += 1;
  }
  const fase = fases[indice];
  const progreso = Math.min(1, resto / (fase.segundos * 1000));
  const aire =
    fase.tipo === "inhalar" ? progreso : fase.tipo === "sostener" ? 1 : fase.tipo === "soltar" ? 1 - progreso : 0;
  return {
    terminado: false,
    ciclo,
    indice,
    fase,
    progreso,
    cuenta: Math.min(fase.segundos, Math.floor(resto / 1000) + 1),
    aire,
  };
};

// Suaviza el aire para que el círculo no arranque ni frene de golpe.
export const suavizar = (x) => 0.5 - Math.cos(Math.PI * Math.min(1, Math.max(0, x))) / 2;

/* ------------------------------------------------------------------ */
/* Dibujo: cada paso es un tramo de un recorrido dentro de un lienzo    */
/* de 300 x 300. El punto avanza por el tramo del paso en curso.        */
/* ------------------------------------------------------------------ */

export const LIENZO = 300;
const CENTRO = LIENZO / 2;
const RADIO = 118;
const n2 = (v) => Math.round(v * 100) / 100;

const BL = [50, 250];
const TL = [50, 50];
const TR = [250, 50];
const BR = [250, 250];
const PICO = [150, 50];

// Qué forma le toca al recorrido según los pasos del método:
//   cuadrado (4 pasos) · arco (sin pausa) · triangulo (sin sostener) · montana (2 pasos)
export const formaDe = (fases) => {
  const tiene = (tipo) => fases.some((f) => f.tipo === tipo);
  if (tiene("sostener") && tiene("pausa")) return "cuadrado";
  if (tiene("sostener")) return "arco";
  if (tiene("pausa")) return "triangulo";
  return "montana";
};

const RECORRIDOS = {
  cuadrado: { inhalar: [BL, TL], sostener: [TL, TR], soltar: [TR, BR], pausa: [BR, BL] },
  arco: { inhalar: [BL, TL], sostener: [TL, TR], soltar: [TR, BR] },
  triangulo: { inhalar: [BL, PICO], soltar: [PICO, BR], pausa: [BR, BL] },
  montana: { inhalar: [BL, PICO], soltar: [PICO, BR] },
};

// El arco y la montaña no cierran: la vuelta siguiente vuelve por el mismo
// camino al revés, así el punto nunca salta.
const VA_Y_VUELVE = { arco: true, montana: true };

const espejo = ([x, y]) => [LIENZO - x, y];

const tramoRecto = (tipo, a, b) => {
  const punto = (p) => [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p];
  return {
    tipo,
    d: `M${n2(a[0])} ${n2(a[1])} L${n2(b[0])} ${n2(b[1])}`,
    punto,
    parcial: (p) => {
      const [x, y] = punto(p);
      return `M${n2(a[0])} ${n2(a[1])} L${n2(x)} ${n2(y)}`;
    },
  };
};

const enCirculo = (grados) => {
  const rad = (grados * Math.PI) / 180;
  return [CENTRO + RADIO * Math.cos(rad), CENTRO + RADIO * Math.sin(rad)];
};

const arco = (desde, hasta) => {
  const [x0, y0] = enCirculo(desde);
  const [x1, y1] = enCirculo(hasta);
  const grande = hasta - desde > 180 ? 1 : 0;
  return `M${n2(x0)} ${n2(y0)} A${RADIO} ${RADIO} 0 ${grande} 1 ${n2(x1)} ${n2(y1)}`;
};

// Separación entre tramos del círculo, para que se lea dónde cambia el paso.
const HUECO = 5;

const tramoCurvo = (tipo, desde, hasta) => {
  const a = desde + HUECO / 2;
  const b = hasta - HUECO / 2;
  return {
    tipo,
    d: arco(a, b),
    punto: (p) => enCirculo(desde + (hasta - desde) * p),
    parcial: (p) => arco(a, a + Math.max(0.01, (b - a) * p)),
  };
};

// Tramos de una vuelta. modo: "circulo" | "recorrido".
export const tramosDe = (fases, modo = "circulo", ciclo = 0) => {
  if (modo === "circulo") {
    const total = segundosDeCiclo(fases) || 1;
    let grados = -90; // arranca arriba y gira como un reloj
    return fases.map((f) => {
      const desde = grados;
      grados += (f.segundos / total) * 360;
      return tramoCurvo(f.tipo, desde, grados);
    });
  }
  const forma = formaDe(fases);
  const alReves = VA_Y_VUELVE[forma] && ciclo % 2 === 1;
  return fases.map((f) => {
    const [a, b] = RECORRIDOS[forma][f.tipo];
    return alReves ? tramoRecto(f.tipo, espejo(a), espejo(b)) : tramoRecto(f.tipo, a, b);
  });
};

// A qué altura va el texto del centro (el triángulo y la montaña lo llevan más abajo).
export const centroDeTexto = (fases, modo) => {
  if (modo === "circulo") return 0.5;
  const forma = formaDe(fases);
  return forma === "triangulo" || forma === "montana" ? 0.66 : 0.5;
};
