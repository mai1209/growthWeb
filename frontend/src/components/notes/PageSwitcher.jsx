import { FiCheck, FiChevronLeft, FiChevronRight, FiEdit2, FiFileText, FiPlus, FiTrash2 } from "react-icons/fi";
import ToolMenu from "./ToolMenu";
import style from "../../style/NoteEditor.module.css";

// Selector de páginas: un desplegable donde se elige la hoja por número o título.
function PageSwitcher({
  pages,
  activeIndex,
  getLabel,
  editingIndex,
  editingTitle,
  setEditingTitle,
  onSelect,
  onStartRename,
  onCommitRename,
  onCancelRename,
  onDelete,
  onAdd,
}) {
  const active = pages[activeIndex] || pages[0];
  const isEditing = editingIndex === activeIndex;

  return (
    <div className={style.pages} aria-label="Páginas de la nota">
      {/* Caja de la página: el lápiz va adentro para que se vea qué nombre edita */}
      <div className={style.pageBox}>
        {isEditing ? (
          <div className={style.pageRename}>
            <span className={style.pageNumber}>{activeIndex + 1}</span>
            <input
              value={editingTitle}
              autoFocus
              onFocus={(event) => event.target.select()}
              onChange={(event) => setEditingTitle(event.target.value)}
              onBlur={() => onCommitRename(activeIndex)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  onCommitRename(activeIndex);
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  onCancelRename();
                }
              }}
              aria-label="Nombre de la página"
            />
          </div>
        ) : (
          <ToolMenu
            title="Elegir página"
            className={style.pageCurrent}
            label={
              <>
                <span className={style.pageNumber}>{activeIndex + 1}</span>
                <span className={style.pageName}>{getLabel(active, activeIndex)}</span>
              </>
            }
          >
            {(close) => (
              <div className={style.pageList}>
                {pages.map((page, index) => (
                  <button
                    key={`page-${index}`}
                    type="button"
                    role="menuitem"
                    className={`${style.menuItem} ${index === activeIndex ? style.menuItemOn : ""}`}
                    onClick={() => {
                      if (index !== activeIndex) onSelect(index);
                      close();
                    }}
                  >
                    <span className={style.menuItemBody}>
                      <span className={style.pageNumber}>{index + 1}</span>
                      <span className={style.pageName}>{getLabel(page, index)}</span>
                    </span>
                    {index === activeIndex ? <FiCheck aria-hidden="true" /> : null}
                  </button>
                ))}
                <span className={style.menuLine} />
                <button
                  type="button"
                  role="menuitem"
                  className={style.menuItem}
                  onClick={() => {
                    onAdd();
                    close();
                  }}
                >
                  <span className={style.menuItemBody}>
                    <FiPlus /> Nueva página
                  </span>
                </button>
              </div>
            )}
          </ToolMenu>
        )}
        {!isEditing ? (
          <button
            type="button"
            className={style.pagePencil}
            onClick={() => onStartRename(activeIndex)}
            title="Cambiar el nombre de la página"
            aria-label="Cambiar el nombre de la página"
          >
            <FiEdit2 />
          </button>
        ) : null}
      </div>

      <button
        type="button"
        className={style.tool}
        onClick={() => onSelect(activeIndex - 1)}
        disabled={activeIndex === 0}
        title="Página anterior"
        aria-label="Página anterior"
      >
        <FiChevronLeft />
      </button>
      <button
        type="button"
        className={style.tool}
        onClick={() => onSelect(activeIndex + 1)}
        disabled={activeIndex >= pages.length - 1}
        title="Página siguiente"
        aria-label="Página siguiente"
      >
        <FiChevronRight />
      </button>
      <button
        type="button"
        className={`${style.tool} ${style.toolDanger}`}
        onClick={() => onDelete(activeIndex)}
        disabled={pages.length <= 1}
        title={pages.length <= 1 ? "No se puede eliminar la única página" : "Eliminar página"}
        aria-label="Eliminar página"
      >
        <FiTrash2 />
      </button>
      <button type="button" className={style.pageAdd} onClick={onAdd} title="Agregar página">
        <FiFileText /> <span>Nueva página</span>
      </button>
    </div>
  );
}

export default PageSwitcher;
