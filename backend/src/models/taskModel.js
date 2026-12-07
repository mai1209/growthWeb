
import mongoose from 'mongoose';

const TaskSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  // 👥 Colaboradores: tarea compartida entre usuarios. `user` es el dueño;
  // acá van los invitados (pendiente) y los que aceptaron (aceptado). Una tarea
  // aceptada aparece en la lista de ambos y cualquiera la edita/completa.
  colaboradores: {
    type: [
      {
        user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        estado: { type: String, enum: ['pendiente', 'aceptado'], default: 'pendiente' },
        _id: false,
      },
    ],
    default: [],
  },
  meta: {
    type: String,
    required: [true, 'La meta es obligatoria'],
    trim: true,
  },
  tipo: {
    type: String,
    enum: ['task', 'note', 'shopping'],
    default: 'task',
  },
  workspace: {
    type: String,
    default: 'personal',
    trim: true,
  },
  // Notas: favorita y papelera (borrado suave, se puede restaurar)
  favorita: { type: Boolean, default: false },
  papelera: { type: Boolean, default: false },
  eliminadaAt: { type: Date, default: null },
  carpeta: {
    type: String,
    default: '',
    trim: true,
  },
  contenido: {
    type: String,
    default: '',
  },
  flashcards: {
    type: [
      {
        id: { type: String },
        front: { type: String, default: '' },
        back: { type: String, default: '' },
        box: { type: Number, default: 0 },
        due: { type: String, default: '' },
        createdAt: { type: String },
        _id: false,
      },
    ],
    default: [],
  },
  // Ítems de una lista de compras (solo se usan cuando tipo === 'shopping').
  items: {
    type: [
      {
        id: { type: String },
        text: { type: String, default: '' },
        done: { type: Boolean, default: false },
        // Precio unitario opcional + cantidad (para el total de la compra).
        precio: { type: Number, default: null },
        cantidad: { type: Number, default: 1 },
        // Categoría del ítem (hogar/alimentos/limpieza/bebidas/ropa/otros).
        categoria: { type: String, default: null },
        _id: false,
      },
    ],
    default: [],
  },
  fecha: {
    type: Date,
    required: true,
  },
  horario: {
    type: String,
  },
  // 🔔 Aviso propio de la tarea (solo sirve si tiene hora exacta):
  // null = usa el aviso por defecto de cada dispositivo, -1 = sin aviso,
  // 0 o más = cuántos minutos antes de la hora.
  avisoMinutos: {
    type: Number,
    default: null,
  },
  // Prioridad: texto libre porque cada usuario puede crear las suyas
  // (la lista y el color de cada una viven en User.prioridadesTarea).
  urgencia: {
    type: String,
    trim: true,
    default: 'importante',
  },
    color: {
    type: String, 
    default: 'color1'
  },
  
diasRepeticion: {
  type: [String], // ["lun","mar","vie"]
  default: []
},

completadasEn: {
  type: [String], // ["2026-01-09"]
  default: []
}
,
  esRecurrente: {
    type: Boolean,
    default: false, // Por defecto, las tareas no son recurrentes
  },

  // 🔗 ID del evento vinculado en Google Calendar (sincronización Web → Calendar)
  googleEventId: {
    type: String,
    default: "",
  },

  // 🎯 Vínculo con un hito de una meta (si la tarea nació de un hito).
  metaId: {
    type: String,
    default: "",
  },
  hitoIndex: {
    type: Number,
    default: -1,
  },

}, {
  timestamps: true,
});

// 🔗 Evita tareas duplicadas para el mismo evento de Google (solo cuando googleEventId no está vacío)
TaskSchema.index(
  { user: 1, googleEventId: 1 },
  { unique: true, partialFilterExpression: { googleEventId: { $gt: "" } } }
);

const Task = mongoose.model('Task', TaskSchema);
export default Task;
