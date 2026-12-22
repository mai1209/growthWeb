import mongoose from "mongoose";

// Hojas extra de un día del journaling. La hoja 1 es la entrada de siempre
// (journalModel, con las preguntas); cada hoja que se agrega es una página en
// blanco para escribir, con su propio collage. Van en documentos aparte para
// que las fotos de una hoja nunca le saquen lugar a las de otra.
const journalHojaSchema = new mongoose.Schema(
  {
    usuario: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    // Fecha local "YYYY-MM-DD" del día al que pertenece.
    fecha: { type: String, required: true },
    texto: { type: String, default: "" },
    // Resumen de lo que tiene la hoja, para saber qué días están escritos sin
    // tener que leer el texto ni las fotos.
    conTexto: { type: Boolean, default: false },
    nFotos: { type: Number, default: 0 },
    // Qué collage muestra esta hoja (igual que en journalModel): "" = sin elegir (si no tiene fotos propias
    // muestra el collage fijado, si hay uno), "propio" = sus propias fotos, o el
    // id de un collage guardado. Las fotos propias no se pierden al elegir otro.
    collage: { type: String, default: "" },
    // Mismo formato que las fotos de la entrada (ver journalModel).
    fotos: {
      type: [
        {
          _id: false,
          id: String,
          url: String,
          x: { type: Number, default: 50 },
          y: { type: Number, default: 50 },
          w: { type: Number, default: 40 },
          rot: { type: Number, default: 0 },
          z: { type: Number, default: 1 },
          ar: { type: Number, default: 1 },
          leyenda: { type: String, default: "" },
        },
      ],
      default: [],
    },
  },
  { timestamps: true }
);

// El _id crece con el tiempo: ordenar por él da el orden en que se agregaron.
journalHojaSchema.index({ usuario: 1, fecha: 1, _id: 1 });
// Para listar los días con hojas escritas leyendo solo el índice.
journalHojaSchema.index({ usuario: 1, conTexto: 1, nFotos: 1, fecha: 1 });

const JournalHoja = mongoose.model("JournalHoja", journalHojaSchema);

export default JournalHoja;
