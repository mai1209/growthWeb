import axios from "axios";
import { API_BASE_URL } from "./config";
import { getToken, getWorkspace, clearToken } from "./storage";

const api = axios.create({ baseURL: API_BASE_URL });

// Token + workspace automáticos en cada request (igual que la web)
api.interceptors.request.use(async (config) => {
  const token = await getToken();
  const workspace = await getWorkspace();

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  config.headers["X-Workspace"] = workspace;

  return config;
});

// Si el token expira (401), avisamos para mandar al login
let onUnauthorized = null;
export const setUnauthorizedHandler = (fn) => {
  onUnauthorized = fn;
};

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const url = error.config?.url || "";
    const isAuthRequest =
      url.includes("/api/auth/login") || url.includes("/api/auth/signup");

    if (error.response?.status === 401 && !isAuthRequest) {
      await clearToken();
      onUnauthorized?.();
    }

    return Promise.reject(error);
  }
);

// ===== Servicios (mismos endpoints que la web) =====
export const authService = {
  login: (data) => api.post("/api/auth/login", data),
  signup: (data) => api.post("/api/auth/signup", data),
  getProfile: () => api.get("/api/auth/profile"),
  updateProfile: (data) => api.put("/api/auth/profile", data),
  checkUsername: (u) => api.get("/api/auth/username-available", { params: { u } }),
  changePassword: (data) => api.post("/api/auth/change-password", data),
  forgotPassword: (data) => api.post("/api/auth/forgot-password", data),
  deleteAccount: () => api.delete("/api/auth/account"),
};

// Info de versión para el aviso de actualización (endpoint público).
export const appService = {
  version: () => api.get("/api/app-version"),
};

export const googleService = {
  getStatus: () => api.get("/api/google/status"),
  getAuthUrl: () => api.get("/api/google/auth"),
  sync: () => api.post("/api/google/sync"),
  disconnect: () => api.post("/api/google/disconnect"),
};

export const taskService = {
  getAll: (params) => api.get("/api/task", { params }),
  create: (data) => api.post("/api/task", data),
  // 🎨 Prioridades personalizadas (nombre + color)
  getPrioridades: () => api.get("/api/task/prioridades"),
  // "cambio" ({ de, nombre, color }) actualiza las tareas de la prioridad editada
  savePrioridades: (prioridades, cambio) =>
    api.put("/api/task/prioridades", { prioridades, cambio }),
  // 🏷️ Etiquetas de notas (nombre + color)
  getEtiquetasNotas: () => api.get("/api/task/etiquetas-notas"),
  saveEtiquetasNotas: (etiquetas) => api.put("/api/task/etiquetas-notas", { etiquetas }),
  update: (id, data) => api.put(`/api/task/${id}`, data),
  updateStatus: (id, data) => api.put(`/api/task/${id}/status`, data),
  delete: (id) => api.delete(`/api/task/${id}`),
  // 👥 Compartir tareas
  buscarUsuario: (u) => api.get("/api/task/buscar-usuario", { params: { u } }),
  compartir: (id, data) => api.post(`/api/task/${id}/compartir`, data),
  invitaciones: () => api.get("/api/task/invitaciones"),
  aceptarInvitacion: (id) => api.post(`/api/task/${id}/aceptar`),
  salir: (id) => api.post(`/api/task/${id}/salir`),
  quitarColaborador: (id, userId) => api.delete(`/api/task/${id}/colaborador/${userId}`),
};

export const movimientoService = {
  getAll: (params) => api.get("/api/add", { params }),
  create: (data) => api.post("/api/add", data),
  update: (id, data) => api.put(`/api/add/${id}`, data),
  delete: (id) => api.delete(`/api/add/${id}`),
  settleDebt: (id, data) => api.post(`/api/add/${id}/settle-debt`, data),
  emitirFactura: (id) => api.post(`/api/add/${id}/factura`),
};

export const categoriesService = {
  getAll: () => api.get("/api/categories"),
  create: (data) => api.post("/api/categories", data),
  delete: (id) => api.delete(`/api/categories/${id}`),
};

// Config de facturación (ARCA) del perfil activo (workspace va en el header).
export const fiscalService = {
  get: () => api.get("/api/fiscal-config"),
  update: (data) => api.put("/api/fiscal-config", data),
};

export const timeEntryService = {
  getAll: (params) => api.get("/api/time-entries", { params }),
  create: (data) => api.post("/api/time-entries", data),
  update: (id, data) => api.put(`/api/time-entries/${id}`, data),
  delete: (id) => api.delete(`/api/time-entries/${id}`),
};

export const projectService = {
  getAll: () => api.get("/api/projects"),
  create: (data) => api.post("/api/projects", data),
  update: (id, data) => api.put(`/api/projects/${id}`, data),
  delete: (id) => api.delete(`/api/projects/${id}`),
};

export const metaService = {
  getAll: () => api.get("/api/metas"),
  create: (data) => api.post("/api/metas", data),
  update: (id, data) => api.put(`/api/metas/${id}`, data),
  delete: (id) => api.delete(`/api/metas/${id}`),
};

export const journalService = {
  // `fecha` es la fecha local del dispositivo (YYYY-MM-DD).
  get: (fecha) => api.get(`/api/journal?fecha=${fecha}`),
  save: (data) => api.put("/api/journal", data),
  savePreguntas: (data) => api.put("/api/journal/preguntas", data),
};

export const afirmacionService = {
  // `fecha` es la fecha local del dispositivo (YYYY-MM-DD): el "hoy" lo define
  // el teléfono, no el servidor.
  get: (fecha) => api.get(`/api/afirmaciones?fecha=${fecha}`),
  save: (data) => api.put("/api/afirmaciones", data),
  marcarLeido: (fecha) => api.post("/api/afirmaciones/leer", { fecha }),
  desmarcarLeido: (fecha) => api.delete(`/api/afirmaciones/leer?fecha=${fecha}`),
};

export const saludService = {
  get: () => api.get("/api/salud"),
  // Manda solo las secciones a actualizar; el backend mergea por día.
  update: (data) => api.put("/api/salud", data),
  // Recorridos con su trazado GPS. Con `mes` ("YYYY-MM") trae los de ese mes;
  // sin mes, los últimos.
  recorridos: (mes) => api.get("/api/salud/recorridos", mes ? { params: { mes } } : undefined),
  // Sube recorridos nuevos (no duplica si ya estaban).
  guardarRecorridos: (recorridos) => api.post("/api/salud/recorridos", { recorridos }),
};

export const gymService = {
  get: () => api.get("/api/gym"),
  update: (data) => api.put("/api/gym", data),
};

// Comunidad (Fase 1: perfil público, seguir, posteos, feed).
export const communityService = {
  getMiPerfil: () => api.get("/api/community/me"),
  updateMiPerfil: (data) => api.put("/api/community/me", data),
  getPerfil: (username) => api.get(`/api/community/users/${username}`),
  buscar: (q) => api.get("/api/community/buscar", { params: { q } }),
  seguir: (userId) => api.post(`/api/community/follow/${userId}`),
  dejarDeSeguir: (userId) => api.delete(`/api/community/follow/${userId}`),
  aceptarSolicitud: (userId) => api.post(`/api/community/solicitudes/${userId}/aceptar`),
  rechazarSolicitud: (userId) => api.post(`/api/community/solicitudes/${userId}/rechazar`),
  notificaciones: () => api.get("/api/community/notificaciones"),
  marcarLeidas: () => api.post("/api/community/notificaciones/leer"),
  // Chat
  conversaciones: () => api.get("/api/community/chat/conversaciones"),
  chatNoLeidos: () => api.get("/api/community/chat/no-leidos"),
  getDM: (userId) => api.get(`/api/community/chat/dm/${userId}`),
  enviarDM: (userId, texto) => api.post(`/api/community/chat/dm/${userId}`, { texto }),
  getChatGrupo: (grupoId) => api.get(`/api/community/chat/grupo/${grupoId}`),
  enviarChatGrupo: (grupoId, texto) => api.post(`/api/community/chat/grupo/${grupoId}`, { texto }),
  seguidores: (userId) => api.get(`/api/community/users/${userId}/followers`),
  siguiendo: (userId) => api.get(`/api/community/users/${userId}/following`),
  crearPost: (data) => api.post("/api/community/posts", data),
  feed: (params) => api.get("/api/community/feed", { params }),
  postsDeUsuario: (userId) => api.get(`/api/community/users/${userId}/posts`),
  postsDeGrupo: (groupId) => api.get(`/api/community/grupos/${groupId}/posts`),
  kudos: (postId) => api.post(`/api/community/posts/${postId}/kudos`),
  borrarPost: (postId) => api.delete(`/api/community/posts/${postId}`),
  comentarios: (postId) => api.get(`/api/community/posts/${postId}/comentarios`),
  comentar: (postId, texto) => api.post(`/api/community/posts/${postId}/comentarios`, { texto }),
  borrarComentario: (id) => api.delete(`/api/community/comentarios/${id}`),
};

// Clubes / grupos (Fase 3).
export const gruposService = {
  crear: (data) => api.post("/api/community/grupos", data),
  descubrir: (q) => api.get("/api/community/grupos", { params: { q } }),
  mios: () => api.get("/api/community/grupos/mios"),
  get: (id) => api.get(`/api/community/grupos/${id}`),
  unirse: (id) => api.post(`/api/community/grupos/${id}/join`),
  salir: (id) => api.delete(`/api/community/grupos/${id}/join`),
  miembros: (id) => api.get(`/api/community/grupos/${id}/miembros`),
  editar: (id, data) => api.put(`/api/community/grupos/${id}`, data),
  borrar: (id) => api.delete(`/api/community/grupos/${id}`),
};

// Retos / desafíos (Fase 3).
export const retosService = {
  crear: (data) => api.post("/api/community/retos", data),
  descubrir: (q) => api.get("/api/community/retos", { params: { q } }),
  mios: () => api.get("/api/community/retos/mios"),
  get: (id) => api.get(`/api/community/retos/${id}`),
  unirse: (id) => api.post(`/api/community/retos/${id}/join`),
  salir: (id) => api.delete(`/api/community/retos/${id}/join`),
  ranking: (id) => api.get(`/api/community/retos/${id}/ranking`),
  editar: (id, data) => api.put(`/api/community/retos/${id}`, data),
  borrar: (id) => api.delete(`/api/community/retos/${id}`),
};

export const nutricionService = {
  // Envía la foto (base64 sin prefijo) y devuelve { nombre, kcal, carbG, protG, fatG }.
  analizarFoto: (imagenBase64, mediaType) =>
    api.post("/api/nutricion/analizar-foto", { imagenBase64, mediaType }),
};

export const sharedGroupsService = {
  getAll: () => api.get("/api/shared-groups"),
  getById: (id) => api.get(`/api/shared-groups/${id}`),
  create: (data) => api.post("/api/shared-groups", data),
  delete: (id) => api.delete(`/api/shared-groups/${id}`),
  createExpense: (id, data) => api.post(`/api/shared-groups/${id}/expenses`, data),
  updateExpense: (groupId, expenseId, data) =>
    api.put(`/api/shared-groups/${groupId}/expenses/${expenseId}`, data),
  deleteExpense: (groupId, expenseId) =>
    api.delete(`/api/shared-groups/${groupId}/expenses/${expenseId}`),
  addMember: (id, data) => api.post(`/api/shared-groups/${id}/members`, data),
  createDebt: (id, data) => api.post(`/api/shared-groups/${id}/debts`, data),
  settleDebt: (groupId, debtId, data) =>
    api.post(`/api/shared-groups/${groupId}/debts/${debtId}/settle`, data),
};

export default api;
