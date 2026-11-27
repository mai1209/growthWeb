import { useEffect, useRef, useState } from "react";
import { FiChevronDown, FiChevronUp, FiX } from "react-icons/fi";
import style from "../../style/NoteEditor.module.css";

// Texto del editor con un carácter por cada imagen o separador, para que las
// posiciones coincidan con las de Quill.
const plainText = (quill) =>
  quill
    .getContents()
    .ops.map((op) => (typeof op.insert === "string" ? op.insert : "￼"))
    .join("");

const findMatches = (quill, query) => {
  const needle = query.toLowerCase();
  if (!needle) return [];
  const haystack = plainText(quill).toLowerCase();
  const found = [];
  let at = haystack.indexOf(needle);
  while (at !== -1) {
    found.push(at);
    at = haystack.indexOf(needle, at + needle.length);
  }
  return found;
};

// Buscar y reemplazar dentro de la página abierta.
function FindReplace({ quillRef, pageKey, onChanged, onClose }) {
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [matches, setMatches] = useState([]);
  const [current, setCurrent] = useState(0);
  const markRef = useRef(null);

  const clearMark = () => {
    markRef.current?.remove();
    markRef.current = null;
  };

  // Marca la coincidencia con un recuadro superpuesto (no se guarda en la nota).
  const mark = (index, length) => {
    clearMark();
    const quill = quillRef.current;
    if (!quill || index === undefined) return;
    const [leaf] = quill.getLeaf(index + 1);
    leaf?.domNode?.parentElement?.scrollIntoView({ block: "center" });
    const bounds = quill.getBounds(index, length);
    if (!bounds) return;
    const box = document.createElement("div");
    box.className = style.findMark;
    Object.assign(box.style, {
      left: `${bounds.left}px`,
      top: `${bounds.top}px`,
      width: `${bounds.width}px`,
      height: `${bounds.height}px`,
    });
    quill.container.appendChild(box);
    markRef.current = box;
  };

  const search = (text, wanted = 0) => {
    const quill = quillRef.current;
    if (!quill) return;
    const found = findMatches(quill, text);
    const next = found.length ? Math.min(wanted, found.length - 1) : 0;
    setMatches(found);
    setCurrent(next);
    mark(found[next], text.length);
  };

  useEffect(() => {
    search(query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageKey]);

  useEffect(() => clearMark, []);

  const go = (step) => {
    if (!matches.length) return;
    const next = (current + step + matches.length) % matches.length;
    setCurrent(next);
    mark(matches[next], query.length);
  };

  const replaceAt = (index) => {
    const quill = quillRef.current;
    const formats = quill.getFormat(index, query.length);
    quill.deleteText(index, query.length, "api");
    if (replacement) quill.insertText(index, replacement, formats, "api");
  };

  const replaceOne = () => {
    if (!matches.length) return;
    replaceAt(matches[current]);
    onChanged();
    search(query, current);
  };

  const replaceAll = () => {
    if (!matches.length) return;
    [...matches].reverse().forEach(replaceAt);
    onChanged();
    search(query);
  };

  return (
    <div className={style.find}>
      <div className={style.findRow}>
        <input
          autoFocus
          value={query}
          placeholder="Buscar en la página"
          onChange={(event) => {
            setQuery(event.target.value);
            search(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              go(event.shiftKey ? -1 : 1);
            }
            if (event.key === "Escape") onClose();
          }}
          aria-label="Buscar"
        />
        <span className={style.findCount}>
          {query ? `${matches.length ? current + 1 : 0} de ${matches.length}` : ""}
        </span>
        <button type="button" className={style.tool} onClick={() => go(-1)} disabled={!matches.length} aria-label="Anterior">
          <FiChevronUp />
        </button>
        <button type="button" className={style.tool} onClick={() => go(1)} disabled={!matches.length} aria-label="Siguiente">
          <FiChevronDown />
        </button>
        <button type="button" className={style.tool} onClick={onClose} aria-label="Cerrar búsqueda">
          <FiX />
        </button>
      </div>
      <div className={style.findRow}>
        <input
          value={replacement}
          placeholder="Reemplazar por"
          onChange={(event) => setReplacement(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              replaceOne();
            }
            if (event.key === "Escape") onClose();
          }}
          aria-label="Reemplazar por"
        />
        <button type="button" className={style.findBtn} onClick={replaceOne} disabled={!matches.length}>
          Reemplazar
        </button>
        <button type="button" className={style.findBtn} onClick={replaceAll} disabled={!matches.length}>
          Todo
        </button>
      </div>
    </div>
  );
}

export default FindReplace;
