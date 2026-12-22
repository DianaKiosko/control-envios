// Abre la página pública de rastreo de Paquetexpress, una guía a la vez, y guarda lo que muestra.
import { chromium } from 'playwright-core';
import { leer } from './leer.mjs';
const PAGINA = process.env.PAGINA || 'https://www.paquetexpress.com.mx/rastreo/', DESTINO = process.env.DESTINO || 'https://dreiipyubftqmxihsbid.supabase.co/functions/v1/rastreo';
// Identidad temporal que firma GitHub: dura unos minutos, por eso se pide en cada llamada.
async function identidad() {
  const r = await fetch(process.env.ACTIONS_ID_TOKEN_REQUEST_URL + '&audience=control-envios', { headers: { authorization: 'Bearer ' + process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN } });
  if (!r.ok) throw Error('GitHub no entregó la identidad: ' + r.status);
  return (await r.json()).value;
}
async function llamar(cuerpo) {
  const r = await fetch(DESTINO, { method: cuerpo ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + (await identidad()), 'content-type': 'application/json' }, body: cuerpo && JSON.stringify(cuerpo) });
  if (!r.ok) throw Error('El tablero respondió ' + r.status + ': ' + (await r.text()));
  return r.json();
}
async function consultar(nav, n) {
  const p = await nav.newPage({ locale: 'es-MX' });
  try {
    const resp = await p.goto(PAGINA + n, { waitUntil: 'domcontentloaded', timeout: 45000 });
    if (!resp?.ok()) return { clave: n, error: 'Paquetexpress respondió ' + resp?.status(), alto: [403, 429].includes(resp?.status()) };
    let antes = '';
    for (let i = 0; i < 25; i++) {
      await p.waitForTimeout(1000);
      const t = await p.locator('h1', { hasText: 'Rastrea tu envío' }).first().locator('..').innerText({ timeout: 5000 }).catch(() => '');
      const d = leer(t);
      if ((d.rastreo === n || d.guia.toUpperCase() === n.toUpperCase()) && d.eventos.length && t === antes) return { ...d, clave: n };
      antes = t;
    }
    return { clave: n, error: 'No se encontró en Paquetexpress' };
  } catch { return { clave: n, error: 'No se pudo consultar' }; } finally { await p.close(); }
}
const { activas } = await llamar();
console.log('Guías por consultar:', activas.length);
const resultados = [];
if (activas.length) {
  const nav = await chromium.launch(process.env.NAVEGADOR ? { executablePath: process.env.NAVEGADOR } : { channel: 'chrome' });
  for (const n of activas) {
    const r = await consultar(nav, n);
    resultados.push(r);
    if (r.alto) { console.log('Paquetexpress rechazó la consulta. Me detengo.'); break; }
    await new Promise((f) => setTimeout(f, 1500));
  }
  await nav.close();
}
const fin = await llamar({ resultados });
console.log('Consultadas:', fin.bien, 'Con problema:', fin.mal);
// Resumen diario por correo: lo pide la consulta programada de la mañana (7 a 10 h de Ciudad de México).
// El servidor solo lo manda una vez por día, así que si corren dos consultas en ese horario no se repite.
const hora = new Date(Date.now() - 6 * 36e5).getUTCHours();
if (process.env.EVENTO === 'schedule' && hora >= 7 && hora < 10) {
  try { console.log('Resumen diario:', JSON.stringify(await llamar({ resumen: true }))); } catch (e) { console.log('Resumen diario falló:', e.message); }
}
if (activas.length && !fin.bien) process.exit(1);
