import mongoose from "mongoose";

// Un recorrido (caminata, carrera o salida en bici) por documento. Antes vivían
// todos juntos dentro del documento de Salud y había que ponerles un tope; acá
// no hay tope: el historial queda para siempre.
//
// `firma` ("fecha|metros|secs") identifica al recorrido: subir dos veces el
// mismo no lo duplica (índice único por usuario + firma).
const recorridoSchema = new mongoose.Schema({
  usuario: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  firma: { type: String, required: true },
  fecha: { type: String, required: true }, // "YYYY-MM-DD"
  metros: { type: Number, default: 0 },
  secs: { type: Number, default: 0 },
  tipo: { type: String, default: "caminata" }, // "caminata" | "carrera" | "bici"
  kcal: { type: Number, default: 0 },
  // Cantidad de puntos del trazado: permite saber si tiene mapa sin traer la ruta.
  puntos: { type: Number, default: 0 },
  // Para ordenar los del mismo día (más nuevo primero).
  creado: { type: Number, default: 0 },
  ruta: { type: [{ _id: false, latitude: Number, longitude: Number }], default: undefined },
});

recorridoSchema.index({ usuario: 1, firma: 1 }, { unique: true });
recorridoSchema.index({ usuario: 1, fecha: -1, creado: -1 });

const Recorrido = mongoose.model("Recorrido", recorridoSchema);

export default Recorrido;
