import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  View,
  Text,
  TextInput,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Modal,
  Alert,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { taskService } from "../api";
import { useTheme } from "../theme";
import {
  notePreview,
  getNoteColor,
  groupNotesForBoard,
  formatShortDate,
} from "../utils/notes";
import NoteEditorModal from "../components/NoteEditorModal";
import ShoppingListsPanel from "../components/ShoppingListsPanel";
import AfirmacionesPanel from "../components/AfirmacionesPanel";
import JournalingPanel from "../components/JournalingPanel";
import { getCustomFolders, setCustomFolders } from "../storage";
import ColorPickerModal from "../components/ColorPickerModal";
import { TAG_COLOR_CHOICES, colorDeEtiqueta, hashTagColor } from "../utils/etiquetasNotas";

const ALL_FOLDERS = "__all__";
const FAV_FOLDER = "__fav__"; // Favoritas
const TRASH_FOLDER = "__trash__"; // Papelera
const ESPECIALES = [ALL_FOLDERS, FAV_FOLDER, TRASH_FOLDER];

export default function NotasScreen() {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editorOpen, setEditorOpen] = useState(false);
  const [activeNote, setActiveNote] = useState(null);
  const [folder, setFolder] = useState(ALL_FOLDERS);
  const [shoppingOpen, setShoppingOpen] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);
  const [afirmacionesOpen, setAfirmacionesOpen] = useState(false);
  const [foldersOpen, setFoldersOpen] = useState(false);
  const [folderSearch, setFolderSearch] = useState("");
  const [customFolders, setCustom] = useState([]);
  const route = useRoute();
  const navigation = useNavigation();

  // Compras / Journaling / Afirmaciones son paneles que viven en esta pantalla,
  // pero se abren desde el menú estando en cualquier otra (ej. Finanzas → Compras).
  // Al cerrarlos hay que volver a la pantalla desde la que se abrieron, no
  // quedarse en Notas.
  const cerrarPanel = (setOpen) => {
    setOpen(false);
    const origen = route.params?.view ? route.params?._from : null;
    navigation.setParams({ view: undefined, _from: undefined });
    if (origen && origen !== route.name) navigation.navigate(origen);
  };

  // Permite abrir un sub-panel directo desde el menú (Compras / Journaling / Afirmaciones).
  useEffect(() => {
    const v = route.params?.view;
    if (v === "shopping") setShoppingOpen(true);
    else if (v === "journal") setJournalOpen(true);
    else if (v === "afirmaciones") setAfirmacionesOpen(true);
  }, [route.params?.view, route.params?._navTs]);
  const [newFolderName, setNewFolderName] = useState("");
  // Color elegido para la etiqueta nueva + colores guardados por etiqueta
  const [newFolderColor, setNewFolderColor] = useState(TAG_COLOR_CHOICES[0]);
  const [newFolderPickerOpen, setNewFolderPickerOpen] = useState(false);
  const [tagColors, setTagColors] = useState({});
  const insets = useSafeAreaInsets();

  // Etiquetas con color guardadas en el usuario (compartidas con la web).
  // Reemplaza la lista local: así una etiqueta borrada en la web también se va acá.
  const cargarEtiquetas = useCallback(async () => {
    try {
      const { data } = await taskService.getEtiquetasNotas();
      // Si el usuario todavía no guardó ninguna, se respetan las del teléfono.
      if (!Array.isArray(data?.etiquetas) || data.etiquetas.length === 0) return;
      const map = {};
      data.etiquetas.forEach((e) => {
        if (e?.nombre && e?.color) map[e.nombre.toLowerCase()] = e.color;
      });
      setTagColors(map);
      const nombres = data.etiquetas.map((e) => e?.nombre).filter(Boolean);
      setCustom(nombres);
      setCustomFolders(nombres).catch(() => {});
    } catch {
      // sin red: quedan las guardadas en el teléfono
    }
  }, []);

  useEffect(() => {
    getCustomFolders().then((arr) => setCustom(arr));
    cargarEtiquetas();
    // Al volver a la pantalla se vuelve a leer (por si se creó/borró una en la web)
    const unsub = navigation.addListener("focus", cargarEtiquetas);
    return unsub;
  }, [cargarEtiquetas, navigation]);

  // Borra una etiqueta vacía (sin notas): local + backend.
  const handleDeleteFolder = (name) => {
    const next = customFolders.filter((f) => f !== name);
    const nextColors = { ...tagColors };
    delete nextColors[name.toLowerCase()];
    setCustom(next);
    setTagColors(nextColors);
    setCustomFolders(next).catch(() => {});
    if (folder === name) setFolder(ALL_FOLDERS);
    guardarEtiquetas(folders.filter((f) => f !== name), nextColors);
  };

  // Guarda en el backend la lista completa de etiquetas con su color.
  const guardarEtiquetas = async (nombres, colores) => {
    const lista = [...new Set(nombres)].map((n) => ({
      nombre: n,
      color: colores[n.toLowerCase()] || hashTagColor(n),
    }));
    try {
      await taskService.saveEtiquetasNotas(lista);
    } catch {
      // noop: el color queda en esta sesión igual
    }
  };

  // Etiqueta creada desde el editor de una nota (nombre + color).
  const handleTagCreated = (name, color) => {
    const limpio = String(name || "").trim();
    if (!limpio) return;
    const nextColors = { ...tagColors, [limpio.toLowerCase()]: color };
    setTagColors(nextColors);
    const exists = [...customFolders, ...folders].some((f) => f.toLowerCase() === limpio.toLowerCase());
    const next = exists ? customFolders : [...customFolders, limpio];
    setCustom(next);
    setCustomFolders(next).catch(() => {});
    guardarEtiquetas([...folders, limpio], nextColors);
  };

  const handleCreateFolder = async () => {
    const name = newFolderName.trim();
    if (!name) return;
    // no duplicar (ignorando mayúsculas)
    const exists = [...customFolders, ...folders].some(
      (f) => f.toLowerCase() === name.toLowerCase()
    );
    const next = exists ? customFolders : [...customFolders, name];
    const nextColors = { ...tagColors, [name.toLowerCase()]: newFolderColor };
    setTagColors(nextColors);
    setCustom(next);
    setNewFolderName("");
    setNewFolderColor(TAG_COLOR_CHOICES[0]);
    setFolder(name); // la dejamos seleccionada
    setFoldersOpen(false);
    try {
      await setCustomFolders(next);
    } catch {
      // noop
    }
    guardarEtiquetas([...folders, name], nextColors);
  };

  const fetchNotes = useCallback(async () => {
    try {
      const res = await taskService.getAll({ tipo: "note" });
      const list = Array.isArray(res.data) ? res.data : res.data?.tasks || [];
      setNotes(list);
    } catch {
      // noop
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotes();
  }, [fetchNotes]);

  // Carpetas: las de las notas + las creadas por el usuario (aunque estén vacías),
  // ordenadas por cantidad de notas (las más usadas primero) + su conteo.
  const notasVivas = useMemo(() => notes.filter((n) => !n.papelera), [notes]);
  const enPapelera = useMemo(() => notes.filter((n) => n.papelera), [notes]);
  const favoritas = useMemo(() => notasVivas.filter((n) => n.favorita), [notasVivas]);

  const { folders, folderCounts } = useMemo(() => {
    const counts = new Map();
    notasVivas.forEach((n) => {
      const f = (n.carpeta || "").trim();
      if (f) counts.set(f, (counts.get(f) || 0) + 1);
    });
    const names = new Set(counts.keys());
    customFolders.forEach((f) => {
      if (f && f.trim()) names.add(f.trim());
    });
    const list = Array.from(names).sort(
      (a, b) => (counts.get(b) || 0) - (counts.get(a) || 0) || a.localeCompare(b, "es")
    );
    return { folders: list, folderCounts: counts };
  }, [notasVivas, customFolders]);

  const MAX_CHIPS = 4;
  const foldersFiltered = useMemo(() => {
    const q = folderSearch.trim().toLowerCase();
    return q ? folders.filter((f) => f.toLowerCase().includes(q)) : folders;
  }, [folders, folderSearch]);

  const visibleNotes = useMemo(() => {
    if (folder === TRASH_FOLDER) return enPapelera;
    if (folder === FAV_FOLDER) return favoritas;
    if (folder === ALL_FOLDERS) return notasVivas;
    return notasVivas.filter((n) => (n.carpeta || "").trim() === folder);
  }, [notasVivas, enPapelera, favoritas, folder]);

  // Cambia una nota en el servidor y en la lista al toque; si falla, vuelve atrás.
  const cambiarNota = async (id, cambios, mensajeError) => {
    const antes = notes;
    setNotes((prev) => prev.map((n) => (n._id === id ? { ...n, ...cambios } : n)));
    try {
      await taskService.update(id, cambios);
    } catch {
      setNotes(antes);
      Alert.alert("Error", mensajeError);
    }
  };
  const toggleFavorita = (n) => cambiarNota(n._id, { favorita: !n.favorita }, "No se pudo marcar la nota.");
  const restaurarNota = (n) => cambiarNota(n._id, { papelera: false }, "No se pudo restaurar la nota.");
  const moverAPapelera = (n) =>
    Alert.alert("¿Mover a la papelera?", `"${n.meta || "Sin título"}" se puede restaurar después desde la papelera.`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Mover a la papelera",
        style: "destructive",
        onPress: () => cambiarNota(n._id, { papelera: true }, "No se pudo mover a la papelera."),
      },
    ]);
  const eliminarParaSiempre = (n) =>
    Alert.alert("¿Eliminar para siempre?", `"${n.meta || "Sin título"}" se borra del todo y no se puede recuperar.`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Eliminar para siempre",
        style: "destructive",
        onPress: async () => {
          try {
            await taskService.delete(n._id);
            setNotes((prev) => prev.filter((x) => x._id !== n._id));
          } catch {
            Alert.alert("Error", "No se pudo eliminar la nota.");
          }
        },
      },
    ]);
  const vaciarPapelera = () => {
    if (!enPapelera.length) return;
    const cuantas = enPapelera.length === 1 ? "1 nota" : `${enPapelera.length} notas`;
    Alert.alert("¿Vaciar la papelera?", `Se borran ${cuantas} del todo y no se pueden recuperar.`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Vaciar papelera",
        style: "destructive",
        onPress: async () => {
          const ids = enPapelera.map((n) => n._id);
          const res = await Promise.allSettled(ids.map((id) => taskService.delete(id)));
          const borradas = new Set(ids.filter((_, i) => res[i].status === "fulfilled"));
          setNotes((prev) => prev.filter((n) => !borradas.has(n._id)));
          if (borradas.size < ids.length) Alert.alert("Error", "No se pudo vaciar la papelera del todo.");
        },
      },
    ]);
  };

  const groups = useMemo(() => groupNotesForBoard(visibleNotes), [visibleNotes]);

  const openNew = () => {
    setActiveNote(null);
    setEditorOpen(true);
  };
  const openNote = (note) => {
    setActiveNote(note);
    setEditorOpen(true);
  };

  return (
    <SafeAreaView style={styles.safe} edges={[]}>
      {/* Vistas y etiquetas (lo que en la web es la columna de la izquierda) */}
      <View style={styles.folderRowWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.folderRow}
        >
          {[
            { key: ALL_FOLDERS, label: "Todas", count: notasVivas.length },
            { key: FAV_FOLDER, label: "Favoritas", icon: "star-outline", count: favoritas.length },
            ...folders.slice(0, MAX_CHIPS).map((f) => ({ key: f, label: f, count: folderCounts.get(f) || 0 })),
          ].map((f) => {
            const active = folder === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                style={[styles.folderChip, active && styles.folderChipActive]}
                onPress={() => setFolder(f.key)}
                accessibilityRole="button"
                accessibilityLabel={`${f.label}, ${f.count}`}
                accessibilityState={{ selected: active }}
              >
                {f.icon ? (
                  <Ionicons name={f.icon} size={12} color={active ? "#06210a" : colors.muted} />
                ) : !ESPECIALES.includes(f.key) ? (
                  <View style={[styles.tagDot, { backgroundColor: colorDeEtiqueta(tagColors, f.key) }]} />
                ) : null}
                <Text style={[styles.folderChipText, active && styles.folderChipTextActive]} numberOfLines={1}>
                  {f.label}
                </Text>
                <Text style={[styles.folderChipCount, active && styles.folderChipTextActive]}>{f.count}</Text>
              </TouchableOpacity>
            );
          })}
          <TouchableOpacity
            style={[styles.folderChip, styles.folderChipMore]}
            onPress={() => {
              setFolderSearch("");
              setFoldersOpen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Ver todas las etiquetas"
          >
            <Ionicons name="pricetags-outline" size={13} color={colors.text} />
            <Text style={styles.folderChipText}>Etiquetas</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.folderChip, folder === TRASH_FOLDER && styles.folderChipActive]}
            onPress={() => setFolder(TRASH_FOLDER)}
            accessibilityRole="button"
            accessibilityLabel={`Papelera, ${enPapelera.length}`}
            accessibilityState={{ selected: folder === TRASH_FOLDER }}
          >
            <Ionicons name="trash-outline" size={12} color={folder === TRASH_FOLDER ? "#06210a" : colors.muted} />
            <Text style={[styles.folderChipText, folder === TRASH_FOLDER && styles.folderChipTextActive]}>
              Papelera
            </Text>
            <Text style={[styles.folderChipCount, folder === TRASH_FOLDER && styles.folderChipTextActive]}>
              {enPapelera.length}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {loading ? (
        <ActivityIndicator color={colors.green} style={{ marginTop: 30 }} />
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingTop: 2, paddingBottom: 90 }}
          refreshControl={
            <RefreshControl refreshing={false} onRefresh={fetchNotes} tintColor={colors.green} />
          }
        >
          {folder === TRASH_FOLDER && enPapelera.length > 0 ? (
            <View style={styles.trashBar}>
              <Text style={styles.trashBarText}>Las notas de la papelera se pueden restaurar cuando quieras.</Text>
              <TouchableOpacity style={styles.trashEmptyBtn} onPress={vaciarPapelera} accessibilityRole="button">
                <Text style={styles.trashEmptyText}>Vaciar papelera</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          {visibleNotes.length === 0 ? (
            <Text style={styles.empty}>
              {folder === ALL_FOLDERS
                ? "Todavía no tenés notas. Creá la primera con el botón +."
                : folder === FAV_FOLDER
                  ? "Todavía no marcaste favoritas. Tocá la estrella de una nota para tenerla a mano."
                  : folder === TRASH_FOLDER
                    ? "La papelera está vacía."
                    : `La etiqueta “${folder}” está vacía.`}
            </Text>
          ) : (
            groups.map((g) => (
              <View key={g.key} style={styles.group}>
                <View style={styles.groupHeader}>
                  <Text style={styles.groupTitle}>{g.label}</Text>
                  <View style={styles.groupCount}>
                    <Text style={styles.groupCountText}>{g.notes.length}</Text>
                  </View>
                  <View style={styles.groupLine} />
                </View>

                <View style={styles.grid}>
                  {g.notes.map((n) => {
                    const palette = getNoteColor(n.color);
                    const preview = notePreview(n.contenido, 120);
                    const titulo = n.meta || "Sin título";
                    return (
                      <TouchableOpacity
                        key={n._id}
                        style={[styles.card, { backgroundColor: palette.bg }]}
                        activeOpacity={0.85}
                        onPress={() => openNote(n)}
                        accessibilityRole="button"
                        accessibilityLabel={`Abrir la nota ${titulo}`}
                      >
                        {n.papelera ? (
                          <View style={styles.cardTrashActions}>
                            <TouchableOpacity
                              style={styles.cardTrashBtn}
                              onPress={() => restaurarNota(n)}
                              hitSlop={6}
                              accessibilityRole="button"
                              accessibilityLabel={`Restaurar la nota ${titulo}`}
                            >
                              <Ionicons name="arrow-undo-outline" size={13} color={palette.text} />
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.cardTrashBtn}
                              onPress={() => eliminarParaSiempre(n)}
                              hitSlop={6}
                              accessibilityRole="button"
                              accessibilityLabel={`Eliminar para siempre la nota ${titulo}`}
                            >
                              <Ionicons name="trash-outline" size={13} color={palette.text} />
                            </TouchableOpacity>
                          </View>
                        ) : (
                          <TouchableOpacity
                            style={styles.cardStar}
                            onPress={() => toggleFavorita(n)}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel={n.favorita ? `Quitar de favoritas ${titulo}` : `Marcar favorita ${titulo}`}
                            accessibilityState={{ selected: !!n.favorita }}
                          >
                            <Ionicons
                              name={n.favorita ? "star" : "star-outline"}
                              size={14}
                              color={palette.text}
                              style={{ opacity: n.favorita ? 0.9 : 0.5 }}
                            />
                          </TouchableOpacity>
                        )}
                        <Text
                          style={[styles.cardTitle, n.papelera && styles.cardTitleTrash, { color: palette.text }]}
                          numberOfLines={2}
                        >
                          {titulo}
                        </Text>
                        <Text
                          style={[styles.cardPreview, { color: palette.text, opacity: 0.7 }]}
                          numberOfLines={3}
                        >
                          {preview || "Sin contenido"}
                        </Text>
                        <View style={styles.cardFooter}>
                          <View style={styles.cardFootLeft}>
                            <Text style={[styles.cardDate, { color: palette.text, opacity: 0.6 }]}>
                              {formatShortDate(n.fecha)}
                            </Text>
                            {!n.papelera ? (
                              <TouchableOpacity
                                onPress={() => moverAPapelera(n)}
                                hitSlop={8}
                                accessibilityRole="button"
                                accessibilityLabel={`Mover a la papelera la nota ${titulo}`}
                              >
                                <Ionicons name="trash-outline" size={12} color={palette.text} style={{ opacity: 0.55 }} />
                              </TouchableOpacity>
                            ) : null}
                          </View>
                          {n.carpeta ? (
                            <View style={styles.cardFolder}>
                              <Ionicons
                                name="pricetag-outline"
                                size={10}
                                color={palette.text}
                                style={{ opacity: 0.6 }}
                              />
                              <Text
                                style={[styles.cardFolderText, { color: palette.text, opacity: 0.6 }]}
                                numberOfLines={1}
                              >
                                {n.carpeta}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                  {/* relleno si el grupo tiene cantidad impar, para mantener 2 columnas */}
                  {g.notes.length % 2 === 1 && <View style={[styles.card, styles.cardGhost]} />}
                </View>
              </View>
            ))
          )}
        </ScrollView>
      )}

      <TouchableOpacity
        style={styles.fab}
        onPress={openNew}
        accessibilityRole="button"
        accessibilityLabel="Nueva nota"
      >
        <Ionicons name="add" size={24} color="#06210a" />
      </TouchableOpacity>

      <NoteEditorModal
        visible={editorOpen}
        note={activeNote}
        folders={folders}
        tagColors={tagColors}
        onTagCreated={handleTagCreated}
        defaultCarpeta={!activeNote && !ESPECIALES.includes(folder) ? folder : ""}
        onClose={() => setEditorOpen(false)}
        onSaved={fetchNotes}
        onDeleted={fetchNotes}
      />

      <ShoppingListsPanel visible={shoppingOpen} onClose={() => cerrarPanel(setShoppingOpen)} />
      <AfirmacionesPanel
        visible={afirmacionesOpen}
        onClose={() => cerrarPanel(setAfirmacionesOpen)}
      />
      <JournalingPanel visible={journalOpen} onClose={() => cerrarPanel(setJournalOpen)} />

      {/* Todas las carpetas: buscador + lista con conteo */}
      <Modal
        visible={foldersOpen}
        animationType="slide"
        onRequestClose={() => setFoldersOpen(false)}
      >
        <View style={[styles.foldersModal, { paddingTop: insets.top + 6, paddingBottom: insets.bottom }]}>
          <View style={styles.foldersHeader}>
            <Text style={styles.foldersTitle}>Etiquetas</Text>
            <TouchableOpacity
              style={styles.headBtn}
              onPress={() => setFoldersOpen(false)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Cerrar"
            >
              <Ionicons name="close" size={17} color={colors.text} />
            </TouchableOpacity>
          </View>

          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={14} color={colors.muted} />
            <TextInput
              style={styles.searchInput}
              value={folderSearch}
              onChangeText={setFolderSearch}
              placeholder="Buscar etiqueta..."
              placeholderTextColor={colors.muted}
              autoCorrect={false}
            />
            {folderSearch ? (
              <TouchableOpacity onPress={() => setFolderSearch("")} hitSlop={8}>
                <Ionicons name="close" size={14} color={colors.muted} />
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Crear nueva carpeta */}
          <View style={styles.newFolderRow}>
            <Ionicons name="pricetag-outline" size={14} color={colors.green} />
            <TextInput
              style={styles.searchInput}
              value={newFolderName}
              onChangeText={setNewFolderName}
              placeholder="Nueva etiqueta..."
              placeholderTextColor={colors.muted}
              autoCorrect={false}
              returnKeyType="done"
              onSubmitEditing={handleCreateFolder}
            />
            <TouchableOpacity
              style={[styles.newFolderBtn, { backgroundColor: newFolderColor }, !newFolderName.trim() && { opacity: 0.4 }]}
              onPress={handleCreateFolder}
              disabled={!newFolderName.trim()}
            >
              <Ionicons name="add" size={17} color="#16241d" />
            </TouchableOpacity>
          </View>
          {/* Color de la etiqueta nueva: 5 a la vista + "+" para cualquier otro */}
          <View style={styles.newFolderColors}>
            {[
              ...TAG_COLOR_CHOICES,
              ...(TAG_COLOR_CHOICES.includes(newFolderColor) ? [] : [newFolderColor]),
            ].map((c) => {
              const active = newFolderColor === c;
              return (
                <TouchableOpacity
                  key={c}
                  style={[styles.tagColor, { backgroundColor: c }, active && styles.tagColorActive]}
                  onPress={() => setNewFolderColor(c)}
                >
                  {active ? <Ionicons name="checkmark" size={14} color="#16241d" /> : null}
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              style={styles.tagColorMore}
              onPress={() => setNewFolderPickerOpen(true)}
              accessibilityLabel="Elegir otro color"
            >
              <Ionicons name="add" size={16} color={colors.muted} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={{ padding: 16, paddingTop: 6 }}
            keyboardShouldPersistTaps="handled"
          >
            <TouchableOpacity
              style={styles.folderItem}
              onPress={() => {
                setFolder(ALL_FOLDERS);
                setFoldersOpen(false);
              }}
            >
              <Ionicons name="albums-outline" size={14} color={colors.muted} />
              <Text style={styles.folderItemName}>Todas</Text>
              <Text style={styles.folderItemCount}>{notasVivas.length}</Text>
            </TouchableOpacity>

            {foldersFiltered.map((f) => (
              <TouchableOpacity
                key={f}
                style={styles.folderItem}
                onPress={() => {
                  setFolder(f);
                  setFoldersOpen(false);
                }}
              >
                <View style={[styles.tagDot, { backgroundColor: colorDeEtiqueta(tagColors, f) }]} />
                <Text style={styles.folderItemName} numberOfLines={1}>
                  {f}
                </Text>
                <Text style={styles.folderItemCount}>{folderCounts.get(f) || 0}</Text>
                {(folderCounts.get(f) || 0) === 0 ? (
                  <TouchableOpacity
                    onPress={() =>
                      Alert.alert("¿Borrar etiqueta?", `Se va a borrar "${f}".`, [
                        { text: "Cancelar", style: "cancel" },
                        { text: "Borrar", style: "destructive", onPress: () => handleDeleteFolder(f) },
                      ])
                    }
                    hitSlop={8}
                    accessibilityLabel={`Borrar etiqueta ${f}`}
                  >
                    <Ionicons name="trash-outline" size={14} color="#E03625" />
                  </TouchableOpacity>
                ) : null}
              </TouchableOpacity>
            ))}

            {foldersFiltered.length === 0 ? (
              <Text style={styles.foldersEmpty}>No hay etiquetas que coincidan.</Text>
            ) : null}
          </ScrollView>
          <ColorPickerModal
            visible={newFolderPickerOpen}
            initialColor={newFolderColor}
            onClose={() => setNewFolderPickerOpen(false)}
            onSelect={(hex) => setNewFolderColor(hex)}
          />
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const makeStyles = (colors) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },

  // Vistas y etiquetas (lo que en la web es la columna de la izquierda)
  folderRowWrap: { paddingTop: 6, paddingBottom: 4 },
  folderRow: { paddingHorizontal: 16, gap: 6, paddingVertical: 4 },
  folderChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 30,
    maxWidth: 190,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  folderChipActive: { backgroundColor: "#75f94c", borderColor: "#75f94c" },
  folderChipText: { flexShrink: 1, color: colors.text, fontWeight: "400", fontSize: 12.5 },
  folderChipCount: { color: colors.muted, fontWeight: "400", fontSize: 11 },
  folderChipTextActive: { color: "#06210a" },
  folderChipMore: { borderStyle: "dashed" },
  tagDot: { width: 6, height: 6, borderRadius: 3 },

  newFolderColors: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 8,
  },
  tagColor: { width: 28, height: 28, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  tagColorActive: { borderWidth: 2, borderColor: colors.greenBright, transform: [{ scale: 1.06 }] },
  tagColorMore: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.cardBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  newFolderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 8,
    paddingLeft: 11,
    paddingRight: 4,
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.cardBorder,
  },
  newFolderBtn: {
    width: 30,
    height: 30,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
  },

  // Hoja "todas las etiquetas"
  foldersModal: { flex: 1, backgroundColor: colors.bg },
  foldersHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  foldersTitle: { color: colors.text, fontSize: 16, fontWeight: "500" },
  headBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 2,
    paddingHorizontal: 11,
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 14, fontWeight: "400", paddingVertical: 0 },
  // Etiquetas en filas con una línea entre medio, sin tarjetas sueltas
  folderItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.cardBorder,
  },
  folderItemName: { flex: 1, color: colors.text, fontSize: 13.5, fontWeight: "400" },
  folderItemCount: {
    minWidth: 20,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 5,
    backgroundColor: colors.cardSoft,
    color: colors.text,
    fontSize: 11,
    fontWeight: "400",
    textAlign: "center",
    overflow: "hidden",
  },
  foldersEmpty: { color: colors.muted, fontSize: 12.5, fontWeight: "400", textAlign: "center", marginTop: 24 },

  empty: {
    color: colors.muted,
    fontSize: 12.5,
    fontWeight: "400",
    textAlign: "center",
    marginTop: 30,
    lineHeight: 18,
  },

  // Papelera: aviso + vaciar
  trashBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 11,
    marginBottom: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  trashBarText: { flex: 1, color: colors.muted, fontSize: 12, fontWeight: "400", lineHeight: 17 },
  trashEmptyBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E03625",
  },
  trashEmptyText: { color: "#E03625", fontSize: 12, fontWeight: "400" },

  // Grupos por fecha (como la web): título chico + contador + línea
  group: { marginBottom: 16 },
  groupHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  groupTitle: { color: colors.text, fontSize: 13, fontWeight: "500", textTransform: "capitalize" },
  groupCount: {
    minWidth: 20,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 5,
    backgroundColor: colors.cardSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  groupCountText: { color: colors.text, fontSize: 10.5, fontWeight: "400" },
  groupLine: { flex: 1, height: 1, backgroundColor: colors.cardBorder },

  // Tarjetas de nota: mismas medidas que la web en el teléfono
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  card: {
    width: "48.5%",
    minHeight: 128,
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
  },
  cardGhost: { backgroundColor: "transparent", minHeight: 0 },
  cardStar: { position: "absolute", top: 8, right: 8, zIndex: 1, padding: 2 },
  cardTrashActions: { position: "absolute", top: 7, right: 7, zIndex: 1, flexDirection: "row", gap: 4 },
  cardTrashBtn: {
    width: 26,
    height: 26,
    borderRadius: 7,
    backgroundColor: "rgba(0,0,0,0.10)",
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: { fontSize: 13, fontWeight: "500", lineHeight: 17, paddingRight: 22 },
  cardTitleTrash: { paddingRight: 62 },
  cardPreview: { fontSize: 11.5, lineHeight: 16, marginTop: 5, flex: 1 },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    marginTop: 8,
  },
  cardFootLeft: { flexDirection: "row", alignItems: "center", gap: 7 },
  cardDate: { fontSize: 10.5, fontWeight: "400" },
  cardFolder: { flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 1 },
  cardFolderText: { flexShrink: 1, fontSize: 10.5, fontWeight: "400" },

  fab: {
    position: "absolute",
    right: 16,
    bottom: 16,
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: "#75f94c",
    alignItems: "center",
    justifyContent: "center",
  },
});
