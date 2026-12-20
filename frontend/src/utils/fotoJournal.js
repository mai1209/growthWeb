import { redimensionarImagen } from "./imagenComunidad";

// Prepara una foto para el collage del Journaling: la achica a un JPEG liviano
// y mide su proporción (ancho / alto), que se guarda para dibujar el marco
// con el tamaño justo antes de que la imagen termine de cargar.
export async function prepararFoto(file) {
  const imagen = await redimensionarImagen(file, 1400, 0.8);
  const ar = await new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.width && img.height ? img.width / img.height : 1);
    img.onerror = () => resolve(1);
    img.src = imagen;
  });
  return { imagen, ar: Math.round(ar * 1000) / 1000 };
}
