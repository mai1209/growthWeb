import mongoose from "mongoose";

// Collages guardados del journaling: un grupo de fotos con nombre que se arma
// una sola vez y se puede mostrar en cualquier día (cada hoja guarda solo cuál
// usa). Uno de ellos puede quedar "fijado" (journalConfigModel.collageFijado):
// es el que aparece solo en los días y hojas que todavía no tienen fotos.
const journalCollageSchema = new mongoose.Schema(
  {
    usuario: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    nombre: { type: String, required: true },
    // Cantidad de fotos, para listar los collages sin leerlas.
    nFotos: { type: Number, default: 0 },
    // Mismo formato que las fotos de una entrada (ver journalModel).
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

const JournalCollage = mongoose.model("JournalCollage", journalCollageSchema);

export default JournalCollage;
