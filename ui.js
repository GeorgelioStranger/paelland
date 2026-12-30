// =====================================================
// PIEZAS COMUNES de todas las páginas internas:
// menú, permisos, fecha local, sesión vencida y Excel.
// Se carga en el <head>, antes del código de cada página.
// =====================================================

// Fecha de hoy (o de la fecha dada) en hora LOCAL. toISOString() usa hora de Londres:
// después de las 6 pm en Mérida ya devolvía el día siguiente.
function fechaLocal(d = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Lunes de la semana de esa fecha (el domingo pertenece a la semana que termina, no a la siguiente)
function lunesDe(d = new Date()) {
  const l = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
  l.setDate(l.getDate() - (l.getDay() + 6) % 7);
  return l;
}

const _permisos = (() => { try { return JSON.parse(localStorage.getItem('user_permisos')) || {}; } catch { return {}; } })();
function tienePermiso(p) { return localStorage.getItem('user_role') === 'admin' || !!_permisos[p]; }

// Si la sesión venció, volver al inicio de sesión en vez de mostrar errores sueltos
(() => {
  const original = window.fetch;
  let saliendo = false;
  window.fetch = async (...args) => {
    const res = await original(...args);
    if (res.status === 401 && new URL(res.url, location.href).origin === location.origin && !saliendo) {
      saliendo = true;
      ['auth_token', 'user_role', 'user_name', 'user_id', 'user_permisos'].forEach(k => localStorage.removeItem(k));
      avisar('Tu sesión venció. Vuelve a entrar.').then(() => { location.href = '/'; });
    }
    return res;
  };
})();

// ===================== VENTANAS DE AVISO =====================
// Sustituyen a alert/confirm/prompt del navegador: botones grandes y siempre donde se ven.
// avisar() -> al cerrar · confirmar() -> true/false · pedirDato() -> texto o null
let _colaVentanas = Promise.resolve();
function _ventana({ texto, aceptar = 'OK', cancelar = null, peligro = false, campo = null }) {
  const abrir = () => new Promise(resolver => {
    // El teclado abierto recorre la pantalla del iPhone y los toques caen en otro lado: primero se cierra
    if (document.activeElement?.matches?.('input, textarea, select')) document.activeElement.blur();
    const [titulo, ...resto] = String(texto).trim().split(/\n+/);
    const d = document.createElement('dialog');
    d.className = 'ventana';
    d.innerHTML = `<form method="dialog"><p class="ventana-t" id="ventana-t"></p><p class="ventana-d"></p>
      <div class="ventana-b">${cancelar ? '<button type="button" class="btn btn-ghost" data-no></button>' : ''}<button class="btn ${peligro ? 'btn-primary' : 'btn-oscuro'}" data-si></button></div></form>`;
    d.setAttribute('aria-labelledby', 'ventana-t');
    d.querySelector('.ventana-t').textContent = titulo;
    d.querySelector('.ventana-d').textContent = resto.join('\n');
    d.querySelector('[data-si]').textContent = aceptar;
    let entrada = null;
    if (campo) {
      entrada = Object.assign(document.createElement('input'), { type: campo.numero ? 'number' : 'text', value: campo.valor ?? '' });
      entrada.setAttribute('aria-labelledby', 'ventana-t');
      if (campo.numero) entrada.inputMode = 'numeric';
      d.querySelector('.ventana-b').before(entrada);
    }
    let si = false;
    d.querySelector('form').addEventListener('submit', () => { si = true; });
    if (cancelar) {
      const no = d.querySelector('[data-no]');
      no.textContent = cancelar;
      no.addEventListener('click', () => d.close());
    }
    d.addEventListener('close', () => { d.remove(); resolver(campo ? (si ? entrada.value : null) : si); });
    (document.body || document.documentElement).append(d);
    d.showModal();
    (entrada || d.querySelector('[data-si]')).focus();
  });
  return (_colaVentanas = _colaVentanas.then(abrir));   // si llegan dos seguidas, una después de la otra
}
const avisar = texto => _ventana({ texto });
const confirmar = (texto, aceptar = 'Aceptar', peligro = false) => _ventana({ texto, aceptar, cancelar: 'Cancelar', peligro });
const pedirDato = (texto, valor = '', numero = false) => _ventana({ texto, aceptar: 'Guardar', cancelar: 'Cancelar', campo: { valor, numero } });
window.alert = texto => { avisar(texto); };

// iPhone: al cerrar el teclado la página puede quedar recorrida y los botones responden más abajo de
// donde se ven. Un movimiento de un pixel obliga a Safari a volver a alinear lo dibujado con lo que se toca.
document.addEventListener('focusout', () => setTimeout(() => {
  if (document.activeElement?.matches?.('input, textarea, select')) return;
  if (!window.visualViewport || visualViewport.offsetTop < 1 || visualViewport.scale > 1.01) return;
  window.scrollBy(0, -1); window.scrollBy(0, 1);
}, 150));

// ===================== TELÉFONOS =====================
// Un cliente es su número (últimos 10 dígitos), sin importar el nombre, la lada del país o los espacios
function claveTelefono(tel) {
  const digitos = String(tel ?? '').replace(/\D/g, '');
  return digitos.length >= 7 ? digitos.slice(-10) : '';
}

// ===================== MENÚ =====================
const _iconos = {
  cotizador: '<path d="M6 2h9l4 4v16H6z"/><path d="M14 2v5h5M9 12h7M9 16h7"/>',
  admin: '<path d="M4 7l8-4 8 4v10l-8 4-8-4z"/><path d="M4 7l8 4 8-4M12 11v10"/>',
  estadisticas: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  finanzas: '<rect x="2" y="6" width="20" height="13" rx="2"/><circle cx="12" cy="12.5" r="2.5"/><path d="M6 12.5h.01M18 12.5h.01"/>',
  produccion: '<path d="M3 11h18a9 9 0 0 1-6 8.5V21H9v-1.5A9 9 0 0 1 3 11z"/><path d="M8 7c0-2 2-2 2-4M14 7c0-2 2-2 2-4"/>',
  usuarios: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.7a3.5 3.5 0 0 1 0 6.6M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>'
};
function pintarMenu() {
  const actual = location.pathname.slice(1);
  const icono = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${_iconos[n]}</svg>`;
  const enlaces = [
    ['cotizador', 'Cotizador'], ['admin', 'Historial'],
    ['estadisticas', 'Estadísticas', 'verEstadisticas'], ['finanzas', 'Finanzas', 'verFinanzas'], ['produccion', 'Producción', 'verProduccion']
  ].filter(([, , permiso]) => !permiso || tienePermiso(permiso))
    .map(([ruta, texto]) => `<a href="/${ruta}" ${ruta === actual ? 'class="active" aria-current="page"' : ''}>${icono(ruta)}<span class="nav-label">${texto}</span></a>`);
  if (localStorage.getItem('user_role') === 'admin')
    enlaces.push(`<a href="#" id="nav-usuarios" onclick="(window.abrirGestionUsuarios || window.abrirPanelUsuarios)(); return false;">${icono('usuarios')}<span class="nav-label">Usuarios</span></a>`);
  document.querySelector('.sidebar-nav').innerHTML =
    `<div class="nav-marca"><img src="/logoPaelland.png" alt="La Paella Mérida"></div>${enlaces.join('')}`;
}

// Enlace para conectar Claude, junto a "Cerrar sesión"
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('user-profile')?.insertAdjacentHTML('beforeend', '<a href="/conectar-claude">Conectar Claude</a>');
});

const ICONO_BORRAR = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';

// Gráficas sobrias: misma letra que la página, sin líneas verticales y barras delgadas
document.addEventListener('DOMContentLoaded', () => {
  if (!window.Chart) return;
  const d = Chart.defaults;
  d.font.family = getComputedStyle(document.body).fontFamily;
  d.color = '#6e6e73';
  d.scale.grid.color = ctx => ctx.chart.scales.x === ctx.scale ? 'transparent' : 'rgba(0,0,0,.06)';
  d.scale.border.display = false;
  d.datasets.bar.maxBarThickness = 28;
  d.datasets.doughnut.cutout = '72%';
  Object.assign(d.plugins.legend.labels, { usePointStyle: true, pointStyle: 'circle', boxHeight: 7 });
});

// ===================== EXCEL =====================
// Estadísticas y Finanzas arman sus hojas con el formato de la librería XLSX, que nunca se cargaba
// (el botón fallaba). Esto escribe esas mismas hojas con ExcelJS, que sí está en la página.
const XLSX = {
  utils: {
    aoa_to_sheet(filas) {
      const hoja = { filas: filas.length };
      filas.forEach((fila, r) => fila.forEach((v, c) => { hoja[String.fromCharCode(65 + c) + (r + 1)] = { v }; }));
      return hoja;
    },
    book_new: () => [],
    book_append_sheet: (libro, hoja, nombre) => libro.push([nombre, hoja])
  },
  async writeFile(libro, archivo) {
    const color = c => ({ argb: 'FF' + c.rgb });
    const wb = new ExcelJS.Workbook();
    libro.forEach(([nombre, hoja]) => {
      const ws = wb.addWorksheet(nombre);
      Object.entries(hoja).filter(([ref]) => /^[A-Z]\d+$/.test(ref)).forEach(([ref, { v, s = {}, z }]) => {
        const celda = ws.getCell(ref);
        celda.value = v === '' ? null : v;
        if (z) celda.numFmt = z;
        if (s.font) celda.font = { bold: s.font.bold, italic: s.font.italic, size: s.font.sz, ...(s.font.color && { color: color(s.font.color) }) };
        if (s.fill) celda.fill = { type: 'pattern', pattern: 'solid', fgColor: color(s.fill.fgColor) };
        if (s.alignment) celda.alignment = { ...s.alignment, vertical: 'middle' };
        if (s.border) celda.border = { top: { style: s.border.top.style, color: color(s.border.top.color) } };
      });
      (hoja['!cols'] || []).forEach((c, i) => { ws.getColumn(i + 1).width = c.wch; });
      (hoja['!rows'] || []).forEach((f, i) => { ws.getRow(i + 1).height = f.hpt; });
      (hoja['!merges'] || []).forEach(({ s, e }) => ws.mergeCells(s.r + 1, s.c + 1, e.r + 1, e.c + 1));
      if (hoja['!freeze']) ws.views = [{ state: 'frozen', ...hoja['!freeze'] }];
    });
    const url = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: archivo });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
};
