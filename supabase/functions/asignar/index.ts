// Asigna responsables a guías. Solo administradores activos. Guarda quién asignó y avisa por correo a los nuevos.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { enviar, pagina, tabla, esc, type Guia } from './correo.ts';

const URL_SB = Deno.env.get('SUPABASE_URL')!;
const sb = createClient(URL_SB, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const res = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const ok = <T>(r: { data: T; error: unknown }) => { if (r.error) throw r.error; return r.data; };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return res({ error: 'Método no permitido' }, 405);
  try {
    const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: u } = await sb.auth.getUser(t);
    if (!u?.user) return res({ error: 'Inicia sesión otra vez.' }, 401);
    const yo = ok(await sb.from('perfiles').select('id,correo,rol,activo').eq('id', u.user.id).maybeSingle()) as { id: string; correo: string; rol: string; activo: boolean } | null;
    if (!yo?.activo || yo.rol !== 'admin') return res({ error: 'Solo un administrador puede asignar guías.' }, 403);

    const b = await req.json().catch(() => ({}));
    const rastreos = [...new Set((Array.isArray(b.rastreos) ? b.rastreos : []).map(String))].slice(0, 500) as string[];
    const usuarios = [...new Set((Array.isArray(b.usuarios) ? b.usuarios : []).map(String).filter((x: string) => UUID.test(x)))].slice(0, 50) as string[];
    const modo = b.modo === 'reemplazar' ? 'reemplazar' : 'agregar';
    if (!rastreos.length) return res({ error: 'Elige al menos una guía.' }, 400);

    const gs = ok(await sb.from('guias').select('rastreo,guia,campana_id,eventos,estimada,ciudad').in('rastreo', rastreos)) as Record<string, any>[];
    if (gs.length !== rastreos.length) return res({ error: 'Alguna guía ya no existe. Recarga la página.' }, 400);
    const ps = usuarios.length ? ok(await sb.from('perfiles').select('id,correo,activo').in('id', usuarios)) as { id: string; correo: string; activo: boolean }[] : [];
    if (ps.length !== usuarios.length || ps.some((p) => !p.activo)) return res({ error: 'Alguno de los usuarios ya no tiene acceso.' }, 400);

    const antes = ok(await sb.from('guia_responsables').select('rastreo,perfil_id').in('rastreo', rastreos)) as { rastreo: string; perfil_id: string }[];
    const tiene = new Set(antes.map((a) => a.rastreo + '|' + a.perfil_id));
    const nuevos = rastreos.flatMap((r) => usuarios.filter((p) => !tiene.has(r + '|' + p)).map((p) => ({ rastreo: r, perfil_id: p, asignado_por: yo.id })));
    if (modo === 'reemplazar') {
      const quitar = antes.filter((a) => !usuarios.includes(a.perfil_id));
      for (const q of quitar) ok(await sb.from('guia_responsables').delete().eq('rastreo', q.rastreo).eq('perfil_id', q.perfil_id));
    }
    if (nuevos.length) ok(await sb.from('guia_responsables').insert(nuevos));

    // Aviso inmediato a cada usuario nuevo, con sus guías y el estatus de hoy.
    const cs = ok(await sb.from('campanas').select('id,nombre')) as { id: string; nombre: string }[];
    const g2 = (r: Record<string, any>): Guia => ({ rastreo: r.rastreo, guia: r.guia, campana: cs.find((c) => c.id === r.campana_id)?.nombre || '', eventos: r.eventos || [], estimada: r.estimada, ciudad: r.ciudad });
    let enviados = 0, fallas = 0, motivo = '';
    for (const p of ps) {
      const mias = nuevos.filter((n) => n.perfil_id === p.id).map((n) => g2(gs.find((g) => g.rastreo === n.rastreo)!));
      if (!mias.length) continue;
      const n = mias.length, asunto = n === 1 ? `Te asignaron la guía ${mias[0].guia || mias[0].rastreo}` : `Te asignaron ${n} guías`;
      const err = await enviar(p.correo, asunto, pagina(asunto, `${esc(yo.correo)} te asignó ${n === 1 ? 'esta guía' : 'estas guías'}. Recibirás un resumen cada día a las 8 am hasta que se entreguen.`, tabla(mias)));
      await sb.from('avisos').insert({ correo: p.correo, motivo: 'asignación', guias: n, error: err });
      if (err) { fallas++; motivo = err; } else enviados++;
    }
    return res({ asignadas: nuevos.length, enviados, fallas, correo: motivo.startsWith('Correo no configurado') ? 'no configurado' : motivo ? 'error' : 'ok' });
  } catch (e) { console.error(e); return res({ error: 'No se pudo asignar. Inténtalo de nuevo.' }, 500); }
});
