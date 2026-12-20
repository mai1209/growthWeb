import { redimensionarImagen } from "./imagenComunidad";

// En el collage una foto nunca se ve más grande que unos 450 px de ancho: con
// 1100 sobra aun en pantallas de mucha definición.
const INTENTOS = [
  [1100, 0.8],
  [900, 0.72],
  [700, 0.65],
];
// Tope del servidor para una foto (largo del texto que la representa).
const MAX_LARGO = 1_100_000;

// Prepara una foto para el collage del Journaling: la achica a un JPEG liviano
// y mide su proporción (ancho / alto), que se guarda para dibujar el marco
// con el tamaño justo antes de que la imagen termine de cargar.
export async function prepararFoto(file) {
  let imagen = "";
  for (const [lado, calidad] of INTENTOS) {
    imagen = await redimensionarImagen(file, lado, calidad);
    if (imagen.length <= MAX_LARGO) break;
  }
  const ar = await new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.width && img.height ? img.width / img.height : 1);
    img.onerror = () => resolve(1);
    img.src = imagen;
  });
  return { imagen, ar: Math.round(ar * 1000) / 1000 };
}
