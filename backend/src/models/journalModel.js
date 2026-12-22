import mongoose from "mongoose";

// Journaling diario: una entrada por usuario y por día (fecha local del
// cliente). Como las afirmaciones, es personal: sin workspace.
// Formato guiado estilo "5 minute journal" + campo libre + ánimo.
const journalSchema = new mongoose.Schema(
  {
    usuario: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    // Fecha local "YYYY-MM-DD" a la que pertenece la entrada.
    fecha: {
      type: String,
      required: true,
    },
    // Ánimo del día: 1 (muy mal) a 5 (muy bien). 0 = sin marcar.
    animo: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    gratitud: { type: String, default: "" }, // Hoy agradezco…
    mejor: { type: String, default: "" }, // Lo mejor de hoy fue…
    distinto: { type: String, default: "" }, // ¿Qué harías distinto?
    libre: { type: String, default: "" }, // Notas libres
    // Snapshot de las preguntas activas cuando se escribió ese día: así
    // cambiar las preguntas después no reescribe los días viejos.
    preguntas: {
      gratitud: { type: String, default: "" },
      mejor: { type: String, default: "" },
      distinto: { type: String, default: "" },
    },
    // Preguntas extra de ese día: texto (snapshot) + respuesta. Así cambiar
    // o borrar una pregunta extra después no reescribe los días viejos.
    extras: {
      type: [{ _id: false, id: String, texto: String, valor: { type: String, default: "" } }],
      default: [],
    },
    // Fotos del día, pegadas en el collage. La imagen vive en Vercel Blob (acá
    // va solo la URL); si el almacenamiento no está disponible, `url` guarda la
    // imagen misma, por eso los listados la dejan afuera. x / y son el centro de la foto y w su ancho, los tres en
    // porcentaje de la zona del collage: así se ve igual en cualquier pantalla.
    // rot son grados, z el orden de apilado y ar la proporción ancho/alto.
    // Qué collage muestra esta hoja: "" = sin elegir (si no tiene fotos propias
    // muestra el collage fijado, si hay uno), "propio" = sus propias fotos, o el
    // id de un collage guardado. Las fotos propias no se pierden al elegir otro.
    collage: { type: String, default: "" },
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

journalSchema.index({ usuario: 1, fecha: -1 }, { unique: true });

const Journal = mongoose.model("Journal", journalSchema);

export default Journal;
