import {
  FiAlignCenter,
  FiAlignJustify,
  FiAlignLeft,
  FiAlignRight,
  FiCheck,
  FiCheckSquare,
  FiChevronsLeft,
  FiChevronsRight,
  FiDroplet,
  FiEdit3,
  FiImage,
  FiLink,
  FiList,
  FiMaximize2,
  FiMinimize2,
  FiMoreHorizontal,
  FiPrinter,
  FiRotateCcw,
  FiRotateCw,
  FiSearch,
  FiAlignLeft as FiOutline,
} from "react-icons/fi";
import { TbLineHeight, TbListNumbers, TbTable } from "react-icons/tb";
import ToolMenu from "./ToolMenu";
import style from "../../style/NoteEditor.module.css";

export const FONT_OPTIONS = [
  { value: "", label: "Predeterminada" },
  { value: "Arial, sans-serif", label: "Arial" },
  { value: "Verdana, sans-serif", label: "Verdana" },
  { value: "Georgia, serif", label: "Georgia" },
  { value: "Times New Roman, serif", label: "Times New Roman" },
  { value: "Courier New, monospace", label: "Courier New" },
];

export const LINE_HEIGHT_OPTIONS = [
  { value: "1.15", label: "Simple (1,15)" },
  { value: "", label: "Normal" },
  { value: "1.5", label: "1,5 líneas" },
  { value: "2", label: "Doble" },
];

const PARAGRAPH_STYLES = [
  { value: "normal", label: "Texto normal" },
  { value: "h1", label: "Título 1" },
  { value: "h2", label: "Título 2" },
  { value: "h3", label: "Título 3" },
  { value: "quote", label: "Cita" },
  { value: "code", label: "Bloque de código" },
];

const ALIGN_OPTIONS = [
  { value: "", label: "Izquierda", Icon: FiAlignLeft },
  { value: "center", label: "Centrado", Icon: FiAlignCenter },
  { value: "right", label: "Derecha", Icon: FiAlignRight },
  { value: "justify", label: "Justificado", Icon: FiAlignJustify },
];

const paragraphStyleOf = (formats) => {
  if (formats.header) return `h${formats.header}`;
  if (formats.blockquote) return "quote";
  if (formats.codeBlock) return "code";
  return "normal";
};

function Btn({ title, active, disabled, onClick, children }) {
  return (
    <button
      type="button"
      className={`${style.tool} ${active ? style.toolOn : ""}`}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      aria-pressed={active === undefined ? undefined : Boolean(active)}
    >
      {children}
    </button>
  );
}

function Item({ active, onClick, close, children, keepOpen }) {
  return (
    <button
      type="button"
      role="menuitem"
      className={`${style.menuItem} ${active ? style.menuItemOn : ""}`}
      onClick={() => {
        onClick();
        if (!keepOpen) close();
      }}
    >
      <span className={style.menuItemBody}>{children}</span>
      {active ? <FiCheck aria-hidden="true" /> : null}
    </button>
  );
}

function Swatches({ options, current, onPick, close, noneLabel }) {
  return (
    <div className={style.swatches}>
      {options.map((color) => (
        <button
          key={color.label}
          type="button"
          className={`${style.swatch} ${(color.value || "") === current ? style.swatchOn : ""} ${
            !color.value && noneLabel ? style.swatchNone : ""
          }`}
          style={{ backgroundColor: color.swatch }}
          onClick={() => {
            onPick(color.value);
            close();
          }}
          title={color.label}
          aria-label={color.label}
        />
      ))}
    </div>
  );
}

// Barra de herramientas del editor, ordenada como en un procesador de texto:
// historial · estilo y letra · formato · párrafo · insertar · utilidades.
function NoteToolbar({
  formats,
  actions,
  sizeInput,
  setSizeInput,
  minSize,
  maxSize,
  textColors,
  highlights,
  numberingStyles,
  autoCap,
  paperColors,
  paperColor,
  paperClasses,
  isExpanded,
  hasOutline,
  outlineOpen,
  findOpen,
  inTable,
}) {
  const paragraph = paragraphStyleOf(formats);
  const font = FONT_OPTIONS.find((f) => f.value === formats.font) || FONT_OPTIONS[0];
  const align = ALIGN_OPTIONS.find((a) => a.value === formats.align) || ALIGN_OPTIONS[0];

  return (
    <div className={style.toolbar} role="toolbar" aria-label="Herramientas de texto">
      <div className={style.group}>
        <Btn title="Deshacer (Cmd+Z)" onClick={actions.undo}>
          <FiRotateCcw />
        </Btn>
        <Btn title="Rehacer (Cmd+Shift+Z)" onClick={actions.redo}>
          <FiRotateCw />
        </Btn>
      </div>

      <div className={style.group}>
        <ToolMenu
          title="Estilo de párrafo"
          className={style.toolStyle}
          label={<span>{PARAGRAPH_STYLES.find((p) => p.value === paragraph)?.label}</span>}
        >
          {(close) =>
            PARAGRAPH_STYLES.map((option) => (
              <Item
                key={option.value}
                close={close}
                active={paragraph === option.value}
                onClick={() => actions.paragraph(option.value)}
              >
                <span className={style[`preview_${option.value}`]}>{option.label}</span>
              </Item>
            ))
          }
        </ToolMenu>
        <ToolMenu title="Tipografía" className={style.toolFont} label={<span>{font.value ? font.label : "Fuente"}</span>}>
          {(close) =>
            FONT_OPTIONS.map((option) => (
              <Item
                key={option.label}
                close={close}
                active={formats.font === option.value}
                onClick={() => actions.font(option.value)}
              >
                <span style={{ fontFamily: option.value || "Helvetica, Arial, sans-serif" }}>{option.label}</span>
              </Item>
            ))
          }
        </ToolMenu>
        <div className={style.size}>
          <Btn title="Achicar letra" onClick={() => actions.stepSize(-1)}>
            −
          </Btn>
          <input
            type="number"
            className={style.sizeInput}
            value={sizeInput}
            min={minSize}
            max={maxSize}
            onChange={(event) => setSizeInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                actions.commitSize();
              }
            }}
            onBlur={actions.commitSize}
            title="Tamaño de letra"
            aria-label="Tamaño de letra"
          />
          <Btn title="Agrandar letra" onClick={() => actions.stepSize(1)}>
            +
          </Btn>
        </div>
      </div>

      <div className={style.group}>
        <Btn title="Negrita (Cmd+B)" active={formats.bold} onClick={() => actions.inline("bold")}>
          <b>B</b>
        </Btn>
        <Btn title="Cursiva (Cmd+I)" active={formats.italic} onClick={() => actions.inline("italic")}>
          <i className={style.serif}>I</i>
        </Btn>
        <Btn title="Subrayado (Cmd+U)" active={formats.underline} onClick={() => actions.inline("underline")}>
          <u>U</u>
        </Btn>
        <Btn title="Tachado" active={formats.strike} onClick={() => actions.inline("strike")}>
          <s>S</s>
        </Btn>
        <ToolMenu
          title="Color de texto"
          label={
            <span className={style.colorGlyph}>
              A<i style={{ background: formats.color || "currentColor" }} />
            </span>
          }
        >
          {(close) => (
            <Swatches options={textColors} current={formats.color} onPick={actions.textColor} close={close} />
          )}
        </ToolMenu>
        <ToolMenu
          title="Resaltado"
          label={
            <span className={style.colorGlyph}>
              <FiEdit3 />
              <i style={{ background: formats.background || "#fff2a8" }} />
            </span>
          }
        >
          {(close) => (
            <Swatches
              options={highlights}
              current={formats.background}
              onPick={actions.highlight}
              close={close}
              noneLabel
            />
          )}
        </ToolMenu>
      </div>

      <div className={style.group}>
        <ToolMenu title="Alineación" label={<align.Icon />}>
          {(close) =>
            ALIGN_OPTIONS.map((option) => (
              <Item
                key={option.label}
                close={close}
                active={formats.align === option.value}
                onClick={() => actions.align(option.value)}
              >
                <option.Icon /> {option.label}
              </Item>
            ))
          }
        </ToolMenu>
        <Btn title="Viñetas" active={formats.bulletList} onClick={actions.bulletList}>
          <FiList />
        </Btn>
        <ToolMenu title="Lista numerada" active={formats.orderedList} label={<TbListNumbers />}>
          {(close) => (
            <>
              {numberingStyles.map((option) => (
                <Item
                  key={option.title}
                  close={close}
                  active={formats.orderedList && formats.listStyle === option.value}
                  onClick={() => actions.numbering(option.value)}
                >
                  <span className={style.menuKey}>{option.label}</span> {option.title}
                </Item>
              ))}
              {formats.orderedList ? (
                <Item close={close} onClick={actions.orderedList}>
                  Quitar numeración
                </Item>
              ) : null}
            </>
          )}
        </ToolMenu>
        <Btn title="Lista de tareas" active={formats.checkList} onClick={actions.checkList}>
          <FiCheckSquare />
        </Btn>
        <Btn title="Quitar sangría (Shift+Tab)" disabled={!formats.indent} onClick={() => actions.indent(-1)}>
          <FiChevronsLeft />
        </Btn>
        <Btn title="Aumentar sangría (Tab)" onClick={() => actions.indent(1)}>
          <FiChevronsRight />
        </Btn>
        <ToolMenu title="Interlineado" label={<TbLineHeight />}>
          {(close) =>
            LINE_HEIGHT_OPTIONS.map((option) => (
              <Item
                key={option.label}
                close={close}
                active={formats.lineHeight === option.value}
                onClick={() => actions.lineHeight(option.value)}
              >
                {option.label}
              </Item>
            ))
          }
        </ToolMenu>
      </div>

      <div className={style.group}>
        <Btn title="Enlace (Cmd+K)" active={formats.link} onClick={actions.link}>
          <FiLink />
        </Btn>
        <Btn title="Insertar imagen" onClick={actions.image}>
          <FiImage />
        </Btn>
        <ToolMenu title="Tabla" active={inTable} label={<TbTable />}>
          {(close) =>
            inTable ? (
              <>
                <Item close={close} onClick={() => actions.table("insertRowAbove")}>Fila arriba</Item>
                <Item close={close} onClick={() => actions.table("insertRowBelow")}>Fila abajo</Item>
                <Item close={close} onClick={() => actions.table("insertColumnLeft")}>Columna a la izquierda</Item>
                <Item close={close} onClick={() => actions.table("insertColumnRight")}>Columna a la derecha</Item>
                <span className={style.menuLine} />
                <Item close={close} onClick={() => actions.table("deleteRow")}>Borrar fila</Item>
                <Item close={close} onClick={() => actions.table("deleteColumn")}>Borrar columna</Item>
                <Item close={close} onClick={() => actions.table("deleteTable")}>Borrar tabla</Item>
              </>
            ) : (
              [2, 3, 4].map((cols) => (
                <Item key={cols} close={close} onClick={() => actions.insertTable(3, cols)}>
                  Tabla de 3 filas × {cols} columnas
                </Item>
              ))
            )
          }
        </ToolMenu>
        <Btn title="Línea separadora" onClick={actions.divider}>
          ―
        </Btn>
      </div>

      <div className={style.group}>
        <ToolMenu title="Mayúsculas y minúsculas" label={<span>Aa</span>}>
          {(close) => (
            <>
              <Item close={close} active={autoCap} onClick={actions.toggleAutoCap}>
                Mayúscula automática
              </Item>
              <Item close={close} onClick={() => actions.textCase("lower")}>Pasar a minúsculas</Item>
              <Item close={close} onClick={() => actions.textCase("upper")}>Pasar a MAYÚSCULAS</Item>
            </>
          )}
        </ToolMenu>
        <ToolMenu title="Más formato" caret={false} label={<FiMoreHorizontal />}>
          {(close) => (
            <>
              <Item close={close} active={formats.script === "super"} onClick={() => actions.script("super")}>
                Superíndice x²
              </Item>
              <Item close={close} active={formats.script === "sub"} onClick={() => actions.script("sub")}>
                Subíndice x₂
              </Item>
              <Item close={close} onClick={actions.clear}>Limpiar formato</Item>
            </>
          )}
        </ToolMenu>
        <ToolMenu title="Color de la hoja" label={<FiDroplet />}>
          {(close) => (
            <div className={style.paperGrid}>
              {paperColors.map((color) => (
                <button
                  key={color.value}
                  type="button"
                  className={`${style.paperDot} ${paperClasses[color.value]} ${
                    paperColor === color.value ? style.swatchOn : ""
                  }`}
                  onClick={() => {
                    actions.paper(color.value);
                    close();
                  }}
                  title={`Hoja ${color.label.toLowerCase()}`}
                  aria-label={`Hoja ${color.label.toLowerCase()}`}
                />
              ))}
            </div>
          )}
        </ToolMenu>
      </div>

      <div className={style.group}>
        <Btn title="Buscar y reemplazar (Cmd+F)" active={findOpen} onClick={actions.find}>
          <FiSearch />
        </Btn>
        {hasOutline ? (
          <Btn title="Índice de títulos" active={outlineOpen} onClick={actions.outline}>
            <FiOutline />
          </Btn>
        ) : null}
        <Btn title="Imprimir o guardar como PDF" onClick={actions.print}>
          <FiPrinter />
        </Btn>
        <Btn title={isExpanded ? "Salir de pantalla completa" : "Pantalla completa"} onClick={actions.expand}>
          {isExpanded ? <FiMinimize2 /> : <FiMaximize2 />}
        </Btn>
      </div>
    </div>
  );
}

export default NoteToolbar;
