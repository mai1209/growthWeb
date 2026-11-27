// Imprime la nota completa (todas sus páginas). Desde el diálogo del navegador
// también se puede guardar como PDF.
const escapeHtml = (value) =>
  String(value).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function printNote({ title, pages }) {
  const body = pages
    .map(
      (page, index) =>
        `<section>${pages.length > 1 ? `<h4>${escapeHtml(page.title)}</h4>` : ""}${page.contenido || ""}</section>${
          index < pages.length - 1 ? '<div class="corte"></div>' : ""
        }`
    )
    .join("");

  const frame = document.createElement("iframe");
  // Sin "allow-scripts": el contenido de la nota nunca ejecuta código.
  frame.setAttribute("sandbox", "allow-same-origin allow-modals");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;opacity:0";
  frame.srcdoc = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
  @page { margin: 18mm; }
  body { font: 12pt/1.55 Helvetica, Arial, sans-serif; color: #111; }
  h1.doc { font-size: 18pt; font-weight: 600; margin: 0 0 14pt; }
  h4 { font-size: 9pt; font-weight: 600; color: #777; margin: 0 0 8pt; }
  img { max-width: 100%; }
  table { border-collapse: collapse; width: 100%; }
  td { border: 1px solid #999; padding: 4pt 6pt; vertical-align: top; }
  blockquote { border-left: 3px solid #999; margin-left: 0; padding-left: 10pt; color: #444; }
  pre, .ql-code-block-container { background: #f2f2f2; padding: 8pt; white-space: pre-wrap; font-family: monospace; }
  .ql-align-center { text-align: center; } .ql-align-right { text-align: right; } .ql-align-justify { text-align: justify; }
  .corte { break-after: page; }
</style></head><body><h1 class="doc">${escapeHtml(title)}</h1>${body}</body></html>`;

  frame.onload = () => {
    const win = frame.contentWindow;
    win.onafterprint = () => frame.remove();
    win.focus();
    win.print();
  };
  document.body.appendChild(frame);
}
