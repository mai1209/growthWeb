import { requireOptionalNativeModule } from "expo";

// Mantiene la pantalla prendida mientras haga falta (respiración guiada).
// Usa el módulo nativo que ya trae Expo; si no está, no hace nada.
const KeepAwake = requireOptionalNativeModule("ExpoKeepAwake");

export const mantenerPantalla = (prendida, etiqueta = "growth") => {
  try {
    const resultado = prendida ? KeepAwake?.activate?.(etiqueta) : KeepAwake?.deactivate?.(etiqueta);
    resultado?.catch?.(() => {});
  } catch {
    // sin el módulo: la pantalla sigue el bloqueo normal del teléfono
  }
};
