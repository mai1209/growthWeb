// Preferencias de la pantalla de bienvenida (se guardan en el teléfono).
import * as SecureStore from "expo-secure-store";

// Última sección a la que se entró: "finanzas" | "desarrollo" | "salud" | "coworking" | "pro"
export const ULTIMO_KEY = "gm_lobby_ultimo";
// "1" = mostrar arriba el atajo "Seguí donde lo dejaste". Apagado por defecto.
const ATAJO_KEY = "gm_lobby_atajo";

export const leerAtajo = () =>
  SecureStore.getItemAsync(ATAJO_KEY)
    .then((v) => v === "1")
    .catch(() => false);

export const guardarAtajo = (activo) =>
  SecureStore.setItemAsync(ATAJO_KEY, activo ? "1" : "0").catch(() => {});
