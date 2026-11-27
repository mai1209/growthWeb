import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FiChevronDown } from "react-icons/fi";
import style from "../../style/NoteEditor.module.css";

// Botón con menú desplegable. El menú se dibuja en <body> con posición fija,
// así no lo recorta ni la barra con scroll ni la tarjeta del editor.
function ToolMenu({ label, title, active, caret = true, className = "", children }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const anchor = buttonRef.current.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = menuRef.current;
    const left = Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8));
    let top = anchor.bottom + 4;
    if (top + height > window.innerHeight - 8 && anchor.top - height - 4 > 8) {
      top = anchor.top - height - 4;
    }
    setPos({ left, top });
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const outside = (event) => {
      if (menuRef.current?.contains(event.target)) return;
      if (buttonRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onResize = () => setOpen(false);
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`${style.tool} ${active ? style.toolOn : ""} ${className}`}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen((prev) => !prev)}
        title={title}
        aria-label={title}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {label}
        {caret ? <FiChevronDown className={style.caret} aria-hidden="true" /> : null}
      </button>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              className={style.menu}
              role="menu"
              style={pos || { left: 0, top: 0, visibility: "hidden" }}
              onMouseDown={(event) => {
                // Sin esto el clic en el menú se lleva la selección del texto.
                if (!event.target.closest("input")) event.preventDefault();
              }}
            >
              {children(() => setOpen(false))}
            </div>,
            document.body
          )
        : null}
    </>
  );
}

export default ToolMenu;
