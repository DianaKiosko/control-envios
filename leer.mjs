// Convierte el texto visible de la página pública de rastreo en datos. No deduce nada: lo que no aparece, queda vacío.
const MES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
const dia = (s) => { const m = String(s || '').toLowerCase().match(/^(\d{1,2}) de ([a-z]+) del? (\d{4})$/); return m && MES[m[2]] ? `${m[3]}-${String(MES[m[2]]).padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
const sinPais = (s) => String(s || '').replace(/,\s*M[eé]xico$/i, '').trim();
export function leer(texto) {
  const L = texto.split('\n').map((x) => x.replace(/[\u200b-\u200d\ufeff]/g, '').trim()).filter(Boolean);
  const pos = (t, desde = 0) => L.findIndex((x, i) => i >= desde && x.toLowerCase() === t.toLowerCase());
  const tras = (t, n = 1) => { const i = pos(t); return i < 0 ? '' : L[i + n] || ''; };
  const r = { rastreo: tras('Rastreo'), guia: tras('Guía'), servicio: tras('Servicio de entrega'), sucursal: tras('Sucursal de destino'), origen: sinPais(tras('Origen', 2)), destino: tras('Destino'), ciudad: sinPais(tras('Destino', 2)), estimada: dia(tras('Fecha de entrega estimada')), eventos: [] };
  const n = pos('Notificaciones');
  for (let i = n < 0 ? L.length : n; i < L.length; i++) {
    const h = L[i].match(/^(\d\d:\d\d) horas$/i), d = h && dia(L[i + 1]);
    if (d) r.eventos.push({ fecha: `${d}T${h[1]}`, texto: L[i + 2] || '', lugar: sinPais(L[i + 3]) });
  }
  return r;
}
