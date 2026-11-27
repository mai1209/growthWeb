// El editor solo reconoce celdas comunes (<td>). Las de encabezado (<th>), que
// traen casi todas las tablas pegadas, quedaban juntas en la primera celda.
// Antes de convertir el HTML, cada <th> pasa a ser un <td> en negrita, y se
// sacan los saltos de línea sueltos entre celdas (dejaban un espacio de más).
export const encabezadosComoCeldas = (html) => {
  if (!/<table[\s>]/i.test(html || "")) return html;
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("table, thead, tbody, tfoot, tr").forEach((nodo) => {
    Array.from(nodo.childNodes)
      .filter((hijo) => hijo.nodeType === Node.TEXT_NODE && !hijo.textContent.trim())
      .forEach((hijo) => hijo.remove());
  });
  doc.querySelectorAll("th").forEach((th) => {
    const td = doc.createElement("td");
    Array.from(th.attributes).forEach((a) => td.setAttribute(a.name, a.value));
    if (th.textContent.trim()) {
      const negrita = doc.createElement("strong");
      negrita.append(...th.childNodes);
      td.append(negrita);
    }
    th.replaceWith(td);
  });
  return doc.documentElement.outerHTML;
};

export const pegarEncabezadosDeTabla = (quill) => {
  const convertir = quill.clipboard.convertHTML.bind(quill.clipboard);
  quill.clipboard.convertHTML = (html) => convertir(encabezadosComoCeldas(html));
};
