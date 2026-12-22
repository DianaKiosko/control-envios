// Recibe los resultados del rastreo automatico. Solo acepta la identidad firmada por GitHub de un repositorio
// concreto (configuracion.repositorio), asi que no hay contrasenas que guardar. Sin ese dato, rechaza todo.
// Una guia dada de alta solo con su numero de guia se guarda con ese numero como clave; al consultarla,
// se cambia por su numero de rastreo real (o se une con la que ya lo tenga).
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { createRemoteJWKSet, jwtVerify } from 'npm:jose@5.9.6';
import { enviar, pagina, tabla, entregada as ent, hoyMx, dia, type Guia } from './correo.ts';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const claves = createRemoteJWKSet(new URL('https://token.actions.githubusercontent.com/.well-known/jwks'));
const res = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const ok = <T>(r: { data: T; error: unknown }) => { if (r.error) throw r.error; return r.data; };
const txt = (v: unknown, n = 200) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const FH = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/, F = /^\d{4}-\d\d-\d\d$/, CLAVE = /^(\d{6,20}|[A-Z0-9]{6,20})$/, NUM = /^\d{6,20}$/;
const entregada = (e: { texto: string }[]) => e.some((x) => /entregada/i.test(x.texto || ''));

async function autorizado(req: Request) {
  try {
    const cfg = ok(await sb.from('configuracion').select('valor').eq('clave', 'repositorio').maybeSingle()) as { valor: string } | null;
    if (!cfg?.valor) return false;
    const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const { payload } = await jwtVerify(t, claves, { issuer: 'https://token.actions.githubusercontent.com', audience: 'control-envios' });
    return String(payload.repository).toLowerCase() === cfg.valor.toLowerCase() && payload.ref === 'refs/heads/main';
  } catch { return false; }
}

Deno.serve(async (req) => {
  if (!(await autorizado(req))) return res({ error: 'No autorizado' }, 401);
  try {
    if (req.method === 'GET') {
      const g = ok(await sb.from('guias').select('rastreo,eventos').limit(5000)) as { rastreo: string; eventos: { texto: string }[] }[];
      return res({ activas: g.filter((x) => !entregada(x.eventos)).map((x) => x.rastreo) });
    }
    if (req.method !== 'POST') return res({ error: 'Metodo no permitido' }, 405);
    const b = await req.json();
    if (b.resumen === true) return res(await resumen());
    const lista = Array.isArray(b.resultados) ? b.resultados.slice(0, 500) : [];
    let bien = 0, mal = 0;
    for (const r of lista) {
      const clave = String(r.clave || r.rastreo || '');
      if (!CLAVE.test(clave)) { mal++; continue; }
      const ev = (Array.isArray(r.eventos) ? r.eventos : []).filter((e: Record<string, unknown>) => FH.test(String(e?.fecha)) && txt(e?.texto)).slice(0, 100).map((e: Record<string, unknown>) => ({ fecha: e.fecha, texto: txt(e.texto, 300), lugar: txt(e.lugar) }));
      // Sin movimientos validos se conserva lo guardado y solo se anota el problema.
      if (r.error || !ev.length) { mal++; ok(await sb.from('guias').update({ error_consulta: txt(r.error) || 'No se pudo consultar' }).eq('rastreo', clave)); continue; }
      bien++;
      const cambio: Record<string, unknown> = { eventos: ev, error_consulta: '', consultado: new Date().toISOString() };
      for (const k of ['guia', 'origen', 'ciudad', 'destino', 'sucursal', 'servicio']) if (txt(r[k])) cambio[k] = txt(r[k]);
      const doc = ev.find((e: { texto: string }) => /documentada/i.test(e.texto));
      if (doc) cambio.envio = doc.fecha;
      if (F.test(String(r.estimada))) cambio.estimada = r.estimada;
      const real = String(r.rastreo || '');
      if (NUM.test(real) && real !== clave) {
        const otra = ok(await sb.from('guias').select('rastreo,guia').eq('rastreo', real).maybeSingle());
        if (otra) {
          // Ya existe con su rastreo: se actualiza esa y se quita la duplicada que solo tenia la guia.
          if (typeof cambio.guia === 'string' && String((otra as { guia: string }).guia || '').toUpperCase() !== cambio.guia.toUpperCase()) ok(await sb.from('guias').update({ guia: '' }).eq('rastreo', clave));
          ok(await sb.from('guias').update(cambio).eq('rastreo', real));
          // Los responsables de la duplicada pasan a la guía que se queda.
          const rs = ok(await sb.from('guia_responsables').select('perfil_id,asignado_por,asignado').eq('rastreo', clave)) as Record<string, unknown>[];
          if (rs.length) ok(await sb.from('guia_responsables').upsert(rs.map((x) => ({ ...x, rastreo: real })), { onConflict: 'rastreo,perfil_id', ignoreDuplicates: true }));
          ok(await sb.from('guias').delete().eq('rastreo', clave));
          continue;
        }
        cambio.rastreo = real;
      }
      ok(await sb.from('guias').update(cambio).eq('rastreo', clave));
    }
    ok(await sb.from('estado').upsert({ id: 'consulta', fecha: new Date().toISOString(), consultadas: bien, error: mal ? mal + (mal === 1 ? ' guía no se pudo consultar' : ' guías no se pudieron consultar') : '' }));
    return res({ bien, mal });
  } catch (e) { console.error(e); return res({ error: 'Error interno' }, 500); }
});


// Resumen diario: un correo por responsable con la última actualización de sus guías. Una guía entregada sale
// una última vez (como entregada) y después ya no se incluye. Solo se manda una vez por día.
async function resumen() {
  const hoy = hoyMx();
  const ya = ok(await sb.from('estado').select('fecha').eq('id', 'resumen').maybeSingle()) as { fecha: string } | null;
  if (ya && new Date(new Date(ya.fecha).getTime() - 6 * 36e5).toISOString().slice(0, 10) === hoy) return { omitido: 'Ya se envió hoy' };
  const asig = ok(await sb.from('guia_responsables').select('rastreo,perfil_id')) as { rastreo: string; perfil_id: string }[];
  if (!asig.length) { ok(await sb.from('estado').upsert({ id: 'resumen', fecha: new Date().toISOString(), consultadas: 0, error: '' })); return { enviados: 0 }; }
  const gs = ok(await sb.from('guias').select('rastreo,guia,campana_id,eventos,estimada,ciudad,entrega_avisada').in('rastreo', [...new Set(asig.map((a) => a.rastreo))])) as Record<string, any>[];
  const ps = ok(await sb.from('perfiles').select('id,correo,activo').in('id', [...new Set(asig.map((a) => a.perfil_id))])) as { id: string; correo: string; activo: boolean }[];
  const cs = ok(await sb.from('campanas').select('id,nombre')) as { id: string; nombre: string }[];
  const incluir = gs.filter((g) => !ent(g.eventos) || !g.entrega_avisada);
  let enviados = 0, fallas = 0;
  const fallidas = new Set<string>();
  for (const p of ps.filter((p) => p.activo)) {
    const mias: Guia[] = incluir.filter((g) => asig.some((a) => a.perfil_id === p.id && a.rastreo === g.rastreo))
      .map((g) => ({ rastreo: g.rastreo, guia: g.guia, campana: cs.find((c) => c.id === g.campana_id)?.nombre || '', eventos: g.eventos || [], estimada: g.estimada, ciudad: g.ciudad }))
      .sort((a, b) => Number(ent(a.eventos)) - Number(ent(b.eventos)) || (a.campana + a.guia).localeCompare(b.campana + b.guia));
    if (!mias.length) continue;
    const e = mias.filter((g) => ent(g.eventos)).length, c = mias.length - e;
    const partes = [c && `${c} en camino`, e && `${e} ${e === 1 ? 'entregada' : 'entregadas'}`].filter(Boolean).join(', ');
    const asunto = `Resumen de envíos del ${dia(hoy)}: ${partes}`;
    const err = await enviar(p.correo, asunto, pagina('Tus guías hoy', `Última actualización de Paquetexpress de las guías que tienes asignadas: ${partes}. Las entregadas ya no aparecerán mañana.`, tabla(mias)));
    await sb.from('avisos').insert({ correo: p.correo, motivo: 'resumen diario', guias: mias.length, error: err });
    if (err) { fallas++; mias.forEach((g) => fallidas.add(g.rastreo)); } else enviados++;
  }
  const listas = incluir.filter((g) => ent(g.eventos) && !fallidas.has(g.rastreo)).map((g) => g.rastreo);
  if (listas.length) ok(await sb.from('guias').update({ entrega_avisada: true }).in('rastreo', listas));
  ok(await sb.from('estado').upsert({ id: 'resumen', fecha: new Date().toISOString(), consultadas: enviados, error: fallas ? fallas + ' correos no se pudieron enviar' : '' }));
  return { enviados, fallas };
}
