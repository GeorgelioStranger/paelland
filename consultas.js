// =====================================================
// CONSULTAS sobre pedidos que comparten la página y la conexión con Claude:
// clientes por teléfono y kilos por día. Solo leen, nunca modifican.
// =====================================================

const redondear = n => Math.round((n + Number.EPSILON) * 100) / 100;

// Un cliente es su número: los últimos 10 dígitos. Así "+52 9991234567", "999 123 4567" y
// "5219991234567" son la misma persona aunque el pedido lleve otro nombre.
function claveTelefono(tel) {
  const digitos = String(tel ?? '').replace(/\D/g, '');
  return digitos.length >= 7 ? digitos.slice(-10) : '';
}

const esNombreGenerico = n => /^(venta en (mostrador|local)|an[oó]nimo|cliente|)$/i.test(String(n ?? '').trim());

// Fecha YYYY-MM-DD en Mérida (el servidor corre en hora de Londres)
function fechaMerida(dias = 0) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date(Date.now() + dias * 86400000));
}

// ---------- Kilos ----------
function kilosDeItem(tipo, item) {
  const cantidad = Number(item.cantidad) || 0;
  if (tipo === 'kilo') return (Number(item.kilos) || 0) * cantidad;
  if (tipo === 'venta_directa') {
    const nombre = String(item.nombre || '').toLowerCase();
    if (nombre.includes('medio kilo')) return 0.5 * cantidad;
    if (nombre.includes('kilo') && !nombre.includes('medio')) return cantidad;
  }
  return 0;
}

const nombrePaella = nombre => String(nombre || 'Sin nombre').replace(/\s*[—–-]\s*(medio\s+)?kilos?\s*$/i, '').trim();

function describirItems(p) {
  const items = (p.itemsDetalle || []).map(it => {
    if (p.tipo === 'evento') return it.personas > 0 ? `${it.nombre} para ${it.personas} personas` : null;
    if (!(it.cantidad > 0)) return null;
    const kg = redondear(kilosDeItem(p.tipo, it));
    return kg > 0 ? `${nombrePaella(it.nombre)} ${kg} kg` : `${it.cantidad} × ${it.nombre}`;
  });
  const extras = (p.extras || []).map(ex => ex.nombre && ex.cantidad > 0 ? `${ex.cantidad} × ${ex.nombre}` : null);
  return [...items, ...extras].filter(Boolean);
}

async function kilosDelDia(Pedido, fecha) {
  const pedidos = await Pedido.find({ fechaEntrega: fecha }).lean();
  const r = {
    fecha,
    kilos_en_pedidos: 0, kilos_por_entregar: 0, kilos_entregados: 0,
    kilos_vendidos_en_mostrador: 0,
    pedidos_por_kilo: 0,
    por_paella: [],
    eventos: { cantidad: 0, personas: 0, platillos: [] }
  };
  const paellas = new Map(), platillos = new Map();
  for (const p of pedidos) {
    const entregado = p.status === 'Entregado';
    if (p.tipo === 'evento') {
      r.eventos.cantidad++;
      for (const it of p.itemsDetalle || []) {
        const personas = Number(it.personas) || 0;
        if (!personas) continue;
        r.eventos.personas += personas;
        platillos.set(it.nombre, (platillos.get(it.nombre) || 0) + personas);
      }
      continue;
    }
    if (p.tipo === 'kilo') r.pedidos_por_kilo++;
    for (const it of p.itemsDetalle || []) {
      const kg = kilosDeItem(p.tipo, it);
      if (!kg) continue;
      if (p.tipo === 'venta_directa') { r.kilos_vendidos_en_mostrador += kg; continue; }
      const nombre = nombrePaella(it.nombre);
      const fila = paellas.get(nombre) || { paella: nombre, kilos: 0, por_entregar: 0 };
      fila.kilos += kg;
      r.kilos_en_pedidos += kg;
      if (entregado) r.kilos_entregados += kg;
      else { r.kilos_por_entregar += kg; fila.por_entregar += kg; }
      paellas.set(nombre, fila);
    }
  }
  for (const k of Object.keys(r)) if (k.startsWith('kilos_')) r[k] = redondear(r[k]);
  r.por_paella = [...paellas.values()]
    .map(f => ({ ...f, kilos: redondear(f.kilos), por_entregar: redondear(f.por_entregar) }))
    .sort((a, b) => b.kilos - a.kilos);
  r.eventos.platillos = [...platillos].map(([platillo, personas]) => ({ platillo, personas }));
  return r;
}

async function pedidosDelDia(Pedido, fecha) {
  const pedidos = await Pedido.find({ fechaEntrega: fecha, tipo: { $ne: 'venta_directa' } }).lean();
  return pedidos
    .sort((a, b) => (a.horaEntrega || '99').localeCompare(b.horaEntrega || '99'))
    .map(p => ({
      hora: p.horaEntrega || null,
      cliente: p.nombre || 'Sin nombre',
      telefono: p.telefono || null,
      tipo: p.tipo,
      productos: describirItems(p),
      entrega: p.tipoEntrega === 'domicilio' ? 'A domicilio' : 'Recoge en local',
      direccion: p.direccion || null,
      estado: p.status || 'Pendiente',
      total: p.total || 0,
      saldo: p.status === 'Entregado' ? 0 : redondear(Math.max(0, (p.total || 0) - (p.anticipo || 0))),
      notas: p.notas || null
    }));
}

// ---------- Clientes ----------
// "992" encuentra a todos los que tengan 992 en su número; primero los que EMPIEZAN así.
// conDinero = false quita los montos (quien no es admin no ve cuánto ha gastado cada cliente).
async function buscarClientes(Pedido, { telefono = '', nombre = '', conDinero = false, limite = 8 }) {
  const digitos = String(telefono).replace(/\D/g, '').slice(-10);
  let filtro;
  if (digitos) {
    filtro = { telefono: { $regex: digitos.split('').join('\\D*') } };
  } else {
    // Con el nombre se ubican los teléfonos y de ahí salen todos sus pedidos, aunque lleven otro nombre
    const literal = String(nombre).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!literal) return [];
    const tels = (await Pedido.distinct('telefono', { nombre: { $regex: literal, $options: 'i' } })).map(claveTelefono).filter(Boolean);
    if (!tels.length) return [];
    filtro = { telefono: { $regex: [...new Set(tels)].slice(0, 50).map(t => t.split('').join('\\D*')).join('|') } };
  }
  const pedidos = await Pedido.find(filtro)
    .select('id nombre telefono tipo itemsDetalle extras fechaEntrega total status direccion createdAt').lean();

  const clientes = new Map();
  for (const p of pedidos) {
    const clave = claveTelefono(p.telefono);
    if (!clave || (digitos && !clave.includes(digitos))) continue;
    if (!clientes.has(clave)) clientes.set(clave, []);
    clientes.get(clave).push(p);
  }

  return [...clientes].map(([clave, lista]) => {
    lista.sort((a, b) => (b.fechaEntrega || '').localeCompare(a.fechaEntrega || '') || (b.createdAt || 0) - (a.createdAt || 0));
    const entregados = lista.filter(p => p.status === 'Entregado');
    const nombres = [...new Set(lista.map(p => String(p.nombre || '').trim()).filter(n => !esNombreGenerico(n)))];
    return {
      clave,
      telefono: lista[0].telefono,
      nombre: nombres[0] || '',
      otros_nombres: nombres.slice(1),
      direccion: lista.find(p => p.direccion)?.direccion || '',
      pedidos: lista.length,
      entregados: entregados.length,
      ultima_compra: entregados[0]?.fechaEntrega || null,
      ...(conDinero && { total_comprado: redondear(entregados.reduce((s, p) => s + (p.total || 0), 0)) }),
      recientes: lista.slice(0, 5).map(p => ({
        fecha: p.fechaEntrega || null,
        productos: describirItems(p),
        estado: p.status || 'Pendiente',
        ...(conDinero && { total: p.total || 0 })
      }))
    };
  }).sort((a, b) =>
    (digitos ? b.clave.startsWith(digitos) - a.clave.startsWith(digitos) : 0) || b.pedidos - a.pedidos
  ).slice(0, limite);
}

module.exports = { fechaMerida, kilosDelDia, pedidosDelDia, buscarClientes };
