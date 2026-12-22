// Envío de correos con Brevo y armado de la tabla de guías. Si faltan los secretos, no envía y lo anota.
type Ev = { fecha: string; texto: string; lugar?: string };
export type Guia = { rastreo: string; guia: string; campana: string; eventos: Ev[]; estimada: string | null; ciudad: string };

const TABLERO = 'https://envios-mikiosko.netlify.app/';
const e = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
export const entregada = (ev: Ev[]) => (ev || []).some((x) => /entregada/i.test(x.texto || ''));
export const ultimo = (ev: Ev[]) => [...(ev || [])].sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))[0];
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const dia = (s: string) => { const m = String(s || '').match(/^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d:\d\d))?/); return m ? `${+m[3]} ${MES[+m[2] - 1]}${m[4] ? ', ' + m[4] : ''}` : ''; };
export const hoyMx = () => new Date(Date.now() - 6 * 36e5).toISOString().slice(0, 10);

export function tabla(gs: Guia[]) {
  const td = 'padding:10px 8px;border-bottom:1px solid #e4e8ee;vertical-align:top;font-size:14px';
  const filas = gs.map((g) => {
    const u = ultimo(g.eventos), ok = entregada(g.eventos);
    const est = u ? `<b style="color:${ok ? '#14805e' : '#13253f'}">${e(u.texto)}</b><br><span style="color:#667085;font-size:12px">${e(dia(u.fecha))}${u.lugar ? ', ' + e(u.lugar) : ''}</span>` : '<span style="color:#667085">Aún sin consultar en Paquetexpress</span>';
    return `<tr><td style="${td}"><b>${e(g.guia || g.rastreo)}</b><br><span style="color:#667085;font-size:12px">${e(g.campana || 'Sin campaña')}${g.ciudad ? ' · ' + e(g.ciudad) : ''}</span></td><td style="${td}">${est}</td><td style="${td}">${ok ? '—' : e(dia(g.estimada || '') || 'Sin dato')}</td><td style="${td}"><a href="https://www.paquetexpress.com.mx/rastreo/${encodeURIComponent(g.rastreo)}" style="color:#0f7b5f">Rastrear</a></td></tr>`;
  }).join('');
  const th = 'text-align:left;padding:8px;font-size:12px;color:#667085;border-bottom:2px solid #e4e8ee';
  return `<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%"><tr><th style="${th}">Guía</th><th style="${th}">Última actualización</th><th style="${th}">Entrega estimada</th><th style="${th}"></th></tr>${filas}</table>`;
}

export const pagina = (titulo: string, intro: string, cuerpo: string) => `<!doctype html><html><body style="margin:0;background:#f2f5f8;font-family:Arial,Helvetica,sans-serif;color:#13253f"><div style="max-width:680px;margin:0 auto;padding:24px 16px"><div style="background:#13253f;color:#fff;padding:16px 20px;border-radius:10px 10px 0 0;font-size:13px">KIOSKO · Control de envíos MKT</div><div style="background:#fff;padding:20px;border-radius:0 0 10px 10px"><h1 style="font-size:20px;margin:0 0 6px">${e(titulo)}</h1><p style="margin:0 0 16px;color:#475467">${intro}</p>${cuerpo}<p style="margin:20px 0 0"><a href="${TABLERO}" style="background:#0f7b5f;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none;display:inline-block">Abrir el tablero</a></p></div><p style="color:#98a2b3;font-size:12px;text-align:center">Recibes este correo porque tienes guías asignadas en el tablero de envíos.</p></div></body></html>`;
export const esc = e;

export async function enviar(para: string, asunto: string, html: string): Promise<string> {
  const env = Deno.env.toObject(), k = (env.BREVO_API_KEY || '').trim(), de = (env.CORREO_REMITENTE || '').trim() || 'jmjimenez@mikiosko.mx';
  if (!k || !de) {
    // Solo nombres de secretos, nunca valores, para poder ver si alguno quedó mal escrito.
    const parecidos = Object.keys(env).filter((n) => /brevo|correo|remit|api.?key|sender/i.test(n) && !/^SUPABASE_/.test(n) && n !== 'BREVO_API_KEY' && n !== 'CORREO_REMITENTE');
    return 'Correo no configurado: falta ' + [!k && 'BREVO_API_KEY', !de && 'CORREO_REMITENTE'].filter(Boolean).join(' y ') + (parecidos.length ? '. Hay secretos con nombre parecido: ' + parecidos.join(', ') : '');
  }
  try {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST', headers: { 'api-key': k, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: 'Control de envíos MKT', email: de }, to: [{ email: para }], subject: asunto, htmlContent: html }),
    });
    if (r.ok) return '';
    return ('Brevo ' + r.status + ': ' + (await r.text())).slice(0, 300);
  } catch (x) { return String(x).slice(0, 300); }
}
