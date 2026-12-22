// Invitaciones y contraseñas. La función valida por sí misma: 'invitar' y 'contrasena' exigen la sesión de un
// administrador activo; 'ver' y 'aceptar' exigen un enlace vigente, de un solo uso.
// Roles: admin, consulta y proveedor (cuenta de un proveedor externo de impresión, ligada a su empresa).
import { createClient } from 'jsr:@supabase/supabase-js@2';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
const H = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
const res = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: H });
class Aviso extends Error { constructor(m: string, public s = 400) { super(m); } }
const hash = async (t: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const nuevo = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ok = <T>(r: { data: T; error: unknown }) => { if (r.error) throw r.error; return r.data; };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Yo = { id: string; rol: string; activo: boolean; principal: boolean; arma_pedidos: boolean };
async function admin(req: Request) {
  const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const { data } = await sb.auth.getUser(jwt);
  if (!data?.user) throw new Aviso('Inicia sesión otra vez.', 401);
  const p = ok(await sb.from('perfiles').select('id,rol,activo,principal,arma_pedidos').eq('id', data.user.id).maybeSingle()) as Yo | null;
  if (!p?.activo || p.rol !== 'admin') throw new Aviso('Solo un administrador puede hacer esto.', 403);
  return p;
}
async function crear(fila: Record<string, unknown>) {
  const t = nuevo();
  ok(await sb.from('invitaciones').delete().eq('correo', fila.correo).is('usada_en', null));
  ok(await sb.from('invitaciones').insert({ ...fila, token_hash: await hash(t) }));
  return { token: t };
}
async function vigente(token: unknown) {
  if (typeof token !== 'string' || token.length < 40 || token.length > 60) throw new Aviso('Este enlace no es válido.', 404);
  const i = ok(await sb.from('invitaciones').select('*').eq('token_hash', await hash(token)).is('usada_en', null).gt('vence', new Date().toISOString()).maybeSingle());
  if (!i) throw new Aviso('Este enlace ya se usó o venció. Pide uno nuevo a tu administrador.', 404);
  return i;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: H });
  try {
    if (req.method !== 'POST') throw new Aviso('Método no permitido.', 405);
    const b = await req.json().catch(() => ({}));
    if (b.accion === 'invitar') {
      const yo = await admin(req);
      const correo = String(b.correo || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || correo.length > 200) throw new Aviso('Revisa el correo.');
      if (!['admin', 'consulta', 'proveedor'].includes(b.rol)) throw new Aviso('Elige un rol.');
      if (ok(await sb.from('perfiles').select('id').eq('correo', correo).maybeSingle())) throw new Aviso('Ese correo ya tiene cuenta. Cambia sus permisos en la lista.');
      if (b.rol === 'proveedor') {
        const pid = String(b.proveedor || '');
        if (!UUID.test(pid) || !ok(await sb.from('proveedores').select('id').eq('id', pid).maybeSingle())) throw new Aviso('Elige el proveedor de esta cuenta.');
        return res(await crear({ correo, tipo: 'alta', rol: 'proveedor', proveedor_id: pid, todas_campanas: false, sin_campana: false, campanas: [], creada_por: yo.id }));
      }
      const arma = b.rol === 'admin' && !!b.arma;
      if (arma && !(yo.principal || yo.arma_pedidos)) throw new Aviso('Solo quien arma pedidos puede dar ese permiso.', 403);
      const campanas = (Array.isArray(b.campanas) ? b.campanas : []).filter((x: unknown) => typeof x === 'string' && UUID.test(x)).slice(0, 200);
      return res(await crear({ correo, tipo: 'alta', rol: b.rol, arma_pedidos: arma, todas_campanas: !!b.todas, sin_campana: !!b.sin, campanas, creada_por: yo.id }));
    }
    if (b.accion === 'contrasena') {
      const yo = await admin(req);
      const p = ok(await sb.from('perfiles').select('id,correo,rol,activo,principal').eq('id', String(b.id)).maybeSingle()) as { id: string; correo: string; rol: string; activo: boolean; principal: boolean } | null;
      if (!p?.activo) throw new Aviso('Esa cuenta no está activa.');
      if (p.rol === 'admin' && !yo.principal && p.id !== yo.id) throw new Aviso('Solo el administrador principal puede cambiar la contraseña de otro administrador.', 403);
      return res(await crear({ correo: p.correo, tipo: 'contrasena', rol: p.rol, creada_por: yo.id }));
    }
    if (b.accion === 'ver') { const i = await vigente(b.token); return res({ correo: i.correo, tipo: i.tipo }); }
    if (b.accion === 'aceptar') {
      const clave = String(b.clave || '');
      if (clave.length < 10 || clave.length > 72) throw new Aviso('La contraseña debe tener entre 10 y 72 caracteres.');
      const i = await vigente(b.token);
      // Se aparta el enlace antes de crear nada, para que no se pueda usar dos veces a la vez.
      const tomada = ok(await sb.from('invitaciones').update({ usada_en: new Date().toISOString() }).eq('id', i.id).is('usada_en', null).select('id')) as unknown[];
      if (!tomada.length) throw new Aviso('Este enlace ya se usó.', 404);
      try {
        let id = ok(await sb.rpc('id_por_correo', { p_correo: i.correo })) as string | null;
        const perfil = id ? ok(await sb.from('perfiles').select('activo').eq('id', id).maybeSingle()) as { activo: boolean } | null : null;
        if (i.tipo === 'contrasena') {
          if (!id || !perfil?.activo) throw new Aviso('Esa cuenta no está activa.', 403);
          ok(await sb.auth.admin.updateUserById(id, { password: clave }));
        } else {
          if (perfil) throw new Aviso('Ese correo ya tiene cuenta.');
          if (i.rol === 'proveedor' && !i.proveedor_id) throw new Aviso('Esta invitación ya no tiene proveedor. Pide una nueva.');
          // Si alguien registró antes ese correo por su cuenta, esa cuenta y sus sesiones se descartan.
          if (id) ok(await sb.auth.admin.deleteUser(id));
          const u = ok(await sb.auth.admin.createUser({ email: i.correo, password: clave, email_confirm: true }));
          id = u.user!.id;
          const prov = i.rol === 'proveedor';
          ok(await sb.from('perfiles').insert({ id, correo: i.correo, rol: i.rol, principal: i.principal, arma_pedidos: !prov && i.rol === 'admin' && !!i.arma_pedidos, proveedor_id: prov ? i.proveedor_id : null, todas_campanas: !prov && i.todas_campanas, sin_campana: !prov && i.sin_campana }));
          if (!prov) {
            const cs = ok(await sb.from('campanas').select('id').in('id', i.campanas || [])) as { id: string }[];
            if (cs.length) ok(await sb.from('perfil_campanas').insert(cs.map((c) => ({ perfil_id: id, campana_id: c.id }))));
          }
        }
      } catch (e) { await sb.from('invitaciones').update({ usada_en: null }).eq('id', i.id); throw e; }
      return res({ correo: i.correo });
    }
    throw new Aviso('Acción desconocida.');
  } catch (e) {
    if (e instanceof Aviso) return res({ error: e.message }, e.s);
    console.error(e);
    return res({ error: 'No se pudo completar. Inténtalo de nuevo.' }, 500);
  }
});
