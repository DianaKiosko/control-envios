{
const $=i=>document.getElementById(i),esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const ST=['Documentada','En tránsito','En sucursal destino','En ruta de entrega','Entregada'],LIM=48;
const KP=[['todos','Total de guías','#3c8fd0',()=>true],['transito','En tránsito / reparto','#7a6fe0',r=>r.st>=0&&r.st<4],['entregadas','Entregadas','#1fa37a',r=>r.st===4],['sin','Sin confirmar','#d99a1c',r=>r.st<0],['inc','Incidencias','#dc4b41',r=>r.inc.length]];
let auto=null,db=null,yo=null,users=[],invs=[],edit=false,known=false,rows=[],camps=[],imps=[],view='envios',camp='*',flt='todos',ready=false;const sel=new Set();
const D=s=>new Date(s),iso2=d=>new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,16);
const fmt=s=>s&&!isNaN(D(s))?D(s).toLocaleString('es-MX',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):'—';
const dia=s=>{const m=String(s||'').match(/^(\d{4})-(\d\d)-(\d\d)/);return m?new Date(+m[1],m[2]-1,+m[3]).toLocaleDateString('es-MX',{day:'numeric',month:'short'}):''};
const stage=t=>/entregada/i.test(t)?4:/en ruta/i.test(t)?3:/sucursal destino/i.test(t)?2:/tr[aá]nsito|transbordo/i.test(t)?1:/documentada/i.test(t)?0:-1;
const cn=id=>camps.find(c=>c.id===id)?.nombre||'';
const quien=id=>(typeof gente!=='undefined'&&gente.find(u=>u.id===id)?.correo)||'',corto=c=>String(c||'').split('@')[0];
const resDe=k=>typeof resp==='undefined'?[]:resp.filter(x=>x.rastreo===k);
function calc(r){const ev=Array.isArray(r.eventos)?r.eventos:[],k=ev.find(e=>stage(e.texto)>=0),st=k?stage(k.texto):-1,last=ev[0],al=[],dem=ev.some(e=>/demorad/i.test(e.texto));
  if(st!==4){if(dem)al.push('Con retraso');const h=last?(Date.now()-D(last.fecha))/36e5:0;if(h>LIM)al.push('Sin movimiento hace '+Math.floor(h/24)+' días');if(r.estimada&&iso2(new Date()).slice(0,10)>r.estimada)al.push('Pasó la fecha estimada');if(r.errorConsulta)al.push(String(r.errorConsulta))}
  const fin=st===4?k.fecha:'',doc=ev.find(e=>/documentada/i.test(e.texto)),inc=[...(fin&&r.estimada&&fin.slice(0,10)>r.estimada?['Entregada tarde']:[]),...(r.incTipo?[String(r.incTipo)]:[]),...(st===4&&dem?['Tuvo retraso']:[]),...al];return{...r,ev,st,al,inc,dem,ent:fin,rec:fin?(k.texto.match(/recibi[oó]\s+(.+)$/i)||[])[1]||'':'',env:doc?.fecha||r.envio||'',cid:cn(r.campana)?r.campana:''}}
const url=a=>'https://www.paquetexpress.com.mx/rastreo/'+a.map(encodeURIComponent).join('-');
const chip=r=>`<span class="chip ${r.al.length?'cI':r.st===4?'c4':r.st>=0?'cT':''}">${r.st<0?'Sin confirmar':ST[r.st]}</span>`;
let vis=[];
function draw(){
  const all=rows.map(calc).sort((a,b)=>(!b.env-!a.env)||b.env.localeCompare(a.env)||String(b.guia||'').localeCompare(String(a.guia||''))),inC=all.filter(r=>camp==='*'||r.cid===camp);
  for(const b of $('nav').children)b.setAttribute('aria-current',b.dataset.v===view);
  for(const v of['envios','imports','users'])$('v-'+v).hidden=v!==view;
  $('camps').innerHTML=[['*','Todas las guías'],['','Sin campaña'],...camps.map(c=>[c.id,c.nombre])].map(([i,n])=>`<button data-k="${esc(i)}" aria-current="${view==='envios'&&i===camp}" title="${esc(n)}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/></svg><span>${esc(n)}</span><small>${i==='*'?all.length:all.filter(r=>r.cid===i).length}</small></button>`).join('');
  const last=[...all.map(r=>r.consultado||''),auto?.fecha||''].sort().pop();
  if(ready)$('sub').textContent=last?'Última revisión: '+fmt(last)+(auto?.error?'. '+auto.error:''):all.length?'Aún no se ha consultado ningún estatus.':edit?'Importa el Excel del proveedor para empezar.':'Todavía no hay guías.';
  $('mias').setAttribute('aria-pressed',mias);$('k').innerHTML=KP.map(([k,t,c,f])=>`<button data-f="${k}" aria-pressed="${k===flt}"><i style="background:${c}"></i>${t}<b>${inC.filter(f).length}</b></button>`).join('');
  const q=$('q').value.trim().toLowerCase();vis=inC.filter(KP.find(k=>k[0]===flt)[3]).filter(r=>!mias||resDe(r.rastreo).some(x=>x.perfil_id===yo?.id)).filter(r=>!q||[r.guia,r.rastreo,r.cliente,r.ciudad,r.destino,r.sucursal,r.rec,...resDe(r.rastreo).map(x=>quien(x.perfil_id))].join(' ').toLowerCase().includes(q));
  $('lt').textContent=(camp==='*'?'Listado de envíos':camp?cn(camp):'Sin campaña')+' ('+vis.length+')';
  $('cdel').hidden=!cn(camp);drawFotos();
  $('vt').textContent=camp==='*'?'Todas las guías':camp?cn(camp)||'Todas las guías':'Sin campaña';document.title=$('vt').textContent+' · Periodos Promocionales';
  for(const i of[...sel])if(!vis.some(r=>r.rastreo===i))sel.delete(i);
  const lot=(sel.size?vis.filter(r=>sel.has(r.rastreo)):vis.some(r=>r.st!==4)?vis.filter(r=>r.st!==4):vis).slice(0,30);$('live').hidden=!lot.length;if(lot.length)$('live').href=url(lot.map(r=>r.rastreo));
  $('sel').hidden=!sel.size;$('sn').textContent=sel.size+(sel.size===1?' seleccionada':' seleccionadas');
  if(document.activeElement!==$('smv'))$('smv').innerHTML='<option value="#">Mover a campaña…</option><option value="">Sin campaña</option>'+camps.map(c=>`<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join('');
  $('all').checked=vis.length>0&&sel.size===vis.length;
  $('tb').innerHTML=vis.map(r=>`<tr><td data-e><input type="checkbox" data-s="${esc(r.rastreo)}" ${sel.has(r.rastreo)?'checked':''} aria-label="Seleccionar ${esc(r.guia||r.rastreo)}"></td><td><button class="lnk" data-d="${esc(r.rastreo)}">${esc(r.guia||r.rastreo)}</button><span class="mu">${/^\d+$/.test(r.rastreo)?esc(r.rastreo):'Rastreo pendiente'}</span></td><td>${r.ciudad?`<b>${esc(r.ciudad)}</b><span class="mu">${esc([r.destino,r.sucursal].filter(Boolean).join(', '))}</span>`:'<span class="mu">Pendiente de consultar</span>'}${r.cliente?`<span class="mu">Cliente: ${esc(r.cliente)}</span>`:''}</td><td>${esc(cn(r.cid)||'Sin campaña')}</td><td class="wide">${esc(fmt(r.env).replace(/ \d{4},/,','))}</td><td>${chip(r)}</td><td data-l="Estimada: ">${r.estimada?esc(dia(r.estimada)):'<span class="mu">Sin dato</span>'}</td><td data-l="Entregada: ">${r.ent?esc(fmt(r.ent).replace(/ \d{4},/,',')):'—'}${r.rec?`<span class="mu" style="display:block">Recibió ${esc(r.rec)}</span>`:''}</td><td>${r.inc.length?r.inc.map(a=>`<span class="chip cI">${esc(a)}</span>`).join(' ')+(r.incNota?`<span class="mu">${esc(r.incNota)}</span>`:''):'<span class="mu">Ninguna</span>'}</td><td data-l="Responsables: ">${resDe(r.rastreo).map(x=>`<span class="rs" title="${esc(quien(x.perfil_id))}">${esc(corto(quien(x.perfil_id))||'Usuario')}</span>`).join('')||'<span class="mu">Sin asignar</span>'}</td><td class="act"><a class="btn" href="${esc(url([r.rastreo]))}" target="_blank" rel="noopener" aria-label="Rastrear ${esc(r.guia||r.rastreo)} en Paquetexpress">Rastrear</a><button data-e data-as="${esc(r.rastreo)}">Asignar</button><button data-e data-n="${esc(r.rastreo)}">Editar</button></td></tr>`).join('');
  $('none').hidden=!ready||vis.length>0;$('none').textContent=all.length?'No hay guías con este filtro.':'Aquí aparecerán las guías.';
  $('il').innerHTML=imps.length?imps.map(i=>`<div class="pad" style="border-top:1px solid var(--line)"><b>${esc(i.archivo)}</b><p class="mu">${esc(fmt(i.fecha))}, ${esc(cn(i.campana)||'Sin campaña')}: ${+i.nuevas||0} nuevas, ${+i.actualizadas||0} actualizadas${i.subida_por?' · Subió '+esc(quien(i.subida_por)||'un usuario que ya no está'):''}</p></div>`).join(''):'<p class="pad mu">Todavía no se importa ningún archivo.</p>';
  document.body.classList.toggle('ro',!edit);const rol=edit?'Administrador':'Solo consulta';
  $('who').innerHTML=known?`<b>${rol}</b><span>${esc(yo?.correo)}</span>`:'';if(edit)drawUsers();
}
const say=(t,undo)=>{$('msg').textContent=t+' ';if(undo){const b=document.createElement('button');b.className='lnk';b.textContent='Deshacer';b.onclick=async()=>{b.remove();if(await run(undo))say('Listo, se restauró.')};$('msg').append(b)}};
const run=async f=>{if(!db){say('No se puede guardar: inicia sesión otra vez.');return false}batch++;try{await f();batch--;await load();return true}catch(e){batch=0;refresh();say('No se completó el cambio. Revisa tu conexión y que tengas permiso de administrador.');return false}};
const ask=(t,p,bs)=>new Promise(ok=>{$('qt').textContent=t;$('qp').textContent=p;$('qb').replaceChildren(...[...bs,['Cancelar',null]].map(([n,v,c])=>{const b=document.createElement('button');b.textContent=n;b.className=c||'';b.onclick=()=>{$('dask').close();ok(v)};return b}));$('dask').oncancel=()=>ok(null);$('dask').showModal()});
const E=i=>db.doc('envios/'+i),raw=i=>{const{rastreo,...d}=rows.find(r=>r.rastreo===i);return JSON.parse(JSON.stringify(d))};
async function newCamp(n){n=n.trim();const o=camps.find(c=>c.nombre.toLowerCase()===n.toLowerCase());if(o)return o.id;const id=crypto.randomUUID();await db.doc('campanas/'+id).set({nombre:n,creada:iso2(new Date())});if(!camps.some(c=>c.id===id))camps.push({id,nombre:n});return id}
// Alta sin duplicados: una guía se reconoce por su rastreo o por su número de guía. Si ya existe, solo se completa
// lo que le falte (nunca se cambia su campaña ni lo que ya traía).
const NG=v=>String(v||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,''),NR=v=>String(v||'').replace(/\D/g,'');
async function save(L){let n=0,u=0;const vistos=[];
  for(const x of L){const g=NG(x.guia),k=NR(x.rastreo);if(!g&&!k)continue;
    const igual=r=>(k&&r.rastreo===k)||(g&&(NG(r.guia)===g||r.rastreo===g));
    if(vistos.some(igual))continue;vistos.push({rastreo:k||g,guia:g});
    const ex=rows.find(igual);
    if(ex){const c={};if(g&&!ex.guia)c.guia=g;if(k&&ex.rastreo!==k&&!/^\d+$/.test(ex.rastreo))c.rastreo=k;if(x.campana&&!ex.campana)c.campana=x.campana;if(x.cliente&&!ex.cliente)c.cliente=x.cliente;
      if(Object.keys(c).length){await E(ex.rastreo).update(c);Object.assign(ex,c)}u++}
    else{await E(k||g).set({guia:g,cliente:x.cliente||'',campana:x.campana||'',eventos:[]});rows.push({rastreo:k||g,guia:g,campana:x.campana||''});n++}}
  return[n,u]}
const opts=()=>'<option value="">Sin campaña</option>'+camps.map(c=>`<option value="${esc(c.id)}" ${c.id===camp?'selected':''}>${esc(c.nombre)}</option>`).join('');
const iso=v=>{const m=String(v??'').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);return m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}T${(m[4]||'0').padStart(2,'0')}:${m[5]||'00'}`:''};
document.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('nav').onclick=e=>{const b=e.target.closest('[data-v]');if(b){view=b.dataset.v;draw()}};
$('camps').onclick=e=>{const b=e.target.closest('[data-k]');if(b){camp=b.dataset.k;view='envios';flt='todos';sel.clear();draw()}};
$('k').onclick=e=>{const b=e.target.closest('[data-f]');if(b){flt=b.dataset.f;draw()}};
$('q').oninput=draw;
$('all').onchange=e=>{sel.clear();if(e.target.checked)vis.forEach(r=>sel.add(r.rastreo));draw()};
let nid='';const openInc=(i,t,n,f)=>{const r=rows.find(x=>x.rastreo===i);if(!r)return;nid=i;$('ninfo').textContent=(r.guia||i)+(r.ciudad?', '+r.ciudad:'');$('ntipo').value=t;$('nnota').value=n;$('nest').value=f||'';$('dinc').showModal()};
$('finc').onsubmit=async e=>{e.preventDefault();const t=$('ntipo').value,n=t?$('nnota').value.trim():'';$('dinc').close();if(await run(()=>E(nid).update({incTipo:t,incNota:n,estimada:$('nest').value})))say('Cambios guardados.')};
$('tb').onclick=e=>{const as=e.target.closest('[data-as]');if(as)return openAsig([as.dataset.as]);const m=e.target.closest('[data-n]');if(m){const r=rows.find(x=>x.rastreo===m.dataset.n);return openInc(m.dataset.n,r.incTipo||'',r.incNota||'',r.estimada||'')}const s=e.target.closest('[data-s]'),d=e.target.closest('[data-d]');
  if(s){s.checked?sel.add(s.dataset.s):sel.delete(s.dataset.s);draw()}
  if(d){const r=calc(rows.find(x=>x.rastreo===d.dataset.d));$('det').innerHTML=`<h2>${esc(r.guia||r.rastreo)}</h2><p>${esc([r.origen,r.ciudad].filter(Boolean).join(' a '))}</p><p class="mu">${esc([r.servicio&&'Servicio: '+r.servicio,r.sucursal&&'Sucursal: '+r.sucursal,r.cliente&&'Cliente: '+r.cliente].filter(Boolean).join('. '))}</p><p style="margin:10px 0">${chip(r)}${r.inc.map(a=>` <span class="chip cI">${esc(a)}</span>`).join('')}</p>${r.incNota?`<p>${esc(r.incNota)}</p><br>`:''}<p class="mu">${r.creada_por?'Subida por '+esc(quien(r.creada_por)||'un usuario que ya no está')+(r.creada?', '+esc(fmt(r.creada)):''):'Subida antes de que se registrara quién sube las guías'}</p><p style="margin:6px 0 12px"><b>Responsables:</b> ${resDe(r.rastreo).map(x=>esc(quien(x.perfil_id)||'Usuario')+(x.asignado_por?` <span class="mu" style="display:inline">(asignó ${esc(corto(quien(x.asignado_por))||'otro usuario')}, ${esc(fmt(x.asignado))})</span>`:'')).join('; ')||'<span class="mu" style="display:inline">Sin asignar</span>'}</p><a class="btn" href="${esc(url([r.rastreo]))}" target="_blank" rel="noopener">Abrir en Paquetexpress</a><ol>${r.ev.map(v=>`<li><b>${esc(v.texto)}</b><br><span class="mu">${esc(fmt(v.fecha))}, ${esc(v.lugar)}</span></li>`).join('')||'<li>Esta guía aún no se consulta en Paquetexpress.</li>'}</ol>`;$('ddet').showModal()}};
$('smv').onchange=async e=>{const v=e.target.value,ids=[...sel];if(v==='#')return;e.target.blur();if(await run(async()=>{for(const i of ids)await E(i).update({campana:v})})){sel.clear();say(ids.length+' guías movidas a '+(cn(v)||'Sin campaña')+'.')}draw()};
async function kill(ids){const b=ids.map(i=>[i,raw(i)]);if(await run(async()=>{for(const i of ids)await E(i).delete()})){sel.clear();return async()=>{for(const[i,d]of b)await E(i).set(d)}}}
$('sdel').onclick=async()=>{const ids=[...sel];if(!await ask('¿Eliminar '+ids.length+(ids.length===1?' guía?':' guías?'),'Se borran del tablero para todos los usuarios, con su historial. Puedes deshacerlo solo mientras no cierres la página.',[['Eliminar',true,'dan']]))return;const u=await kill(ids);if(u)say(ids.length+' guías eliminadas.',u);draw()};
$('cdel').onclick=async()=>{const id=camp,n=cn(id),ids=rows.filter(r=>r.campana===id).map(r=>r.rastreo),nf=fotos.filter(f=>f.campana_id===id),a=await ask('¿Eliminar la campaña '+n+'?',(ids.length?'Tiene '+ids.length+' guías. Elige qué hacer con ellas.':'No tiene guías.')+(nf.length?(nf.length===1?' Su foto de referencia se borrará':' Sus '+nf.length+' fotos de referencia se borrarán')+' y no se puede recuperar.':''),ids.length?[['Conservar guías sin campaña','keep'],['Eliminar también las guías','all','dan']]:[['Eliminar campaña','keep','dan']]);if(!a)return;
  let u=null;if(a==='all'&&ids.length&&!(u=await kill(ids)))return;
  if(await run(async()=>{if(a==='keep')for(const i of ids)await E(i).update({campana:''});await db.doc('campanas/'+id).delete();if(nf.length)await sb.storage.from('campanas').remove(nf.map(f=>f.ruta))})){camp='*';say('Campaña '+n+' eliminada.',async()=>{await db.doc('campanas/'+id).set({nombre:n});if(u)await u();else for(const i of ids)await E(i).update({campana:id})})}draw()};
$('ag').oninput=()=>$('ag').setCustomValidity('');
$('v-imports').onclick=e=>{const b=e.target.closest('[data-go]');if(b)$(b.dataset.go).click()};
$('cnew').onclick=()=>$('dnew').showModal();
$('fnew').onsubmit=async e=>{e.preventDefault();const n=$('nname').value;if(!n.trim())return;$('dnew').close();if(await run(async()=>{camp=await newCamp(n)})){e.target.reset();view='envios';flt='todos'}draw()};
$('badd').onclick=()=>{$('acamp').innerHTML=opts();$('dadd').showModal()};
$('fadd').onsubmit=async e=>{e.preventDefault();const r=NR($('ar').value),g=NG($('ag').value);if(!r&&!g){$('ag').setCustomValidity('Escribe el número de guía o el de rastreo.');$('ag').reportValidity();return}
  if(g&&!/^[A-Z0-9]{6,20}$/.test(g)||r&&!/^\d{6,20}$/.test(r)){$('ag').setCustomValidity('Revisa los números: la guía lleva de 6 a 20 letras o números y el rastreo de 6 a 20 dígitos.');$('ag').reportValidity();return}
  $('dadd').close();let res;if(await run(async()=>{res=await save([{rastreo:r,guia:g,cliente:$('ac').value.trim(),campana:$('acamp').value}])})){e.target.reset();say(res[0]?'Guía agregada. Sus datos llegarán en la siguiente consulta a Paquetexpress, o toca Actualizar estatus.':'Esa guía ya estaba en el tablero; no se duplicó.')}};
$('bimp').onclick=()=>{$('icamp').innerHTML=opts()+'<option value="+">Crear campaña nueva…</option>';$('inl').hidden=true;$('iname').required=false;$('dimp').showModal()};
$('icamp').onchange=()=>{const n=$('icamp').value==='+';$('inl').hidden=!n;$('iname').required=n};
$('fimp').onsubmit=async e=>{e.preventDefault();const f=$('file').files[0],cv=$('icamp').value,nm=$('iname').value;$('dimp').close();view='envios';draw();let L;
  try{const wb=XLSX.read(await f.arrayBuffer()),g=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,raw:false,defval:'',dateNF:'dd/mm/yyyy hh:mm'}),esR=x=>/rastreo|tracking/i.test(x),esG=x=>/^(n[uú]m(ero)?\.?\s*(de\s*)?)?gu[ií]a$/i.test(x),hi=g.findIndex(r=>r.some(c=>esR(String(c).trim())||esG(String(c).trim())));
    if(hi<0)return say('No encontré columnas de guía o de rastreo en ese archivo.');
    const H=g[hi].map(c=>String(c).trim()),ri=H.findIndex(esR),gi=H.findIndex(esG),c=(r,i)=>i<0?'':String(r[i]??'').trim();
    L=g.slice(hi+1).map(r=>({rastreo:NR(c(r,ri)),guia:NG(c(r,gi))})).filter(r=>r.rastreo||r.guia)}
  catch(x){return say('No se pudo leer ese archivo.')}
  if(!L.length)return say('No encontré guías en ese archivo.');
  say('Guardando '+L.length+' guías…');let n,u;
  if(await run(async()=>{const id=cv==='+'?await newCamp(nm):cv;[n,u]=await save(L.map(r=>({...r,campana:id})));await db.doc('importaciones/i'+Date.now().toString(36)).set({archivo:f.name,fecha:iso2(new Date()),campana:id,nuevas:n,actualizadas:u});camp=id||'*'})){e.target.reset();flt='todos';say(`${n} ${n===1?'guía nueva':'guías nuevas'} y ${u} que ya ${u===1?'estaba':'estaban'} (no se duplicaron).${n?' Sus datos llegarán en la siguiente consulta a Paquetexpress, o toca Actualizar estatus.':''}`)}draw()};
$('exp').onclick=()=>{const t=vis.map(r=>({'Guía':r.guia||'','Rastreo':r.rastreo,'Destino':r.ciudad||'','Sucursal':r.sucursal||'','Cliente':r.cliente||'','Campaña':cn(r.cid),'Responsables':resDe(r.rastreo).map(x=>quien(x.perfil_id)).join(', '),'Subida por':quien(r.creada_por),'Fecha de envío':r.env?fmt(r.env):'','Estatus':r.st<0?'Sin confirmar':ST[r.st],'Entrega estimada':r.estimada||'','Fecha de entrega':r.ent?fmt(r.ent):'','Recibió':r.rec,'Último movimiento':r.ev[0]?.texto||'','Incidencias':r.inc.join('; '),'Nota de incidencia':r.incNota||''})),wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(t),'Envíos');XLSX.writeFile(wb,'envios.xlsx')};
$('exp').hidden=false;
// ---- Conexion con Supabase. La clave publica solo identifica el proyecto: los permisos se aplican en la base de datos.
const URL_SB='https://dreiipyubftqmxihsbid.supabase.co',KEY='sb_publishable_doTvCcFuXe6pLCwA7Mj_rg_n_wDUp8y';
const sb=supabase.createClient(URL_SB,KEY,{auth:{detectSessionInUrl:false}});
const F={campana:'campana_id',errorConsulta:'error_consulta',incTipo:'inc_tipo',incNota:'inc_nota'},NUL=['campana_id','estimada','envio','consultado'];
const toDb=d=>Object.fromEntries(Object.entries(d).map(([k,v])=>[F[k]||k,v]).map(([k,v])=>[k,v===''&&NUL.includes(k)?null:v]));
const loc=t=>t?iso2(new Date(t)):'';
const TB={envios:['guias','rastreo'],campanas:['campanas','id'],importaciones:['importaciones',null]};
const need=r=>{if(r.error)throw r.error;return r.data};
const api={doc(p){const[c,i]=p.split('/'),[t,k]=TB[c],done=async q=>{const d=need(await q);if(k&&!d.length)throw Error('sin permiso');await load();};
  return{set:d=>done(k?sb.from(t).upsert({...toDb(clean(c,d)),[k]:i}).select(k):sb.from(t).insert(toDb(clean(c,d))).select('id')),update:d=>done(sb.from(t).update(toDb(clean(c,d))).eq(k,i).select(k)),delete:()=>done(sb.from(t).delete().eq(k,i).select(k))}}};
const clean=(c,d)=>{d={...d};delete d.fecha;delete d.creada;if(c==='envios'&&d.consultado)d.consultado=new Date(d.consultado).toISOString();return d};
let provs=[],resp=[],gente=[],mias=false,fotos=[],urls={},drawFotos=()=>{},batch=0,pide='',espera=0;
// Una solicitud sigue en curso si es más nueva que la última consulta y tiene menos de 10 minutos.
const enCurso=()=>!!pide&&(!auto?.t||new Date(pide)>new Date(auto.t))&&Date.now()-new Date(pide)<6e5;
function btnUpd(){const c=enCurso();$('upd').disabled=c;$('upd').textContent=c?'Consultando…':'Actualizar estatus';
  if(c&&!espera)espera=setInterval(async()=>{await refresh();if(!enCurso()){clearInterval(espera);espera=0;say(auto?.error?'Consulta terminada: '+auto.error:'Estatus actualizado.')}},15e3)}
$('upd').onclick=async()=>{$('upd').disabled=true;$('upd').textContent='Consultando…';
  try{const d=await acc2();pide=d.desde;say('Consultando Paquetexpress. Tarda de 1 a 3 minutos y los datos cambian solos.')}catch(x){say(x.message)}btnUpd()};
async function acc2(){const{data,error}=await sb.functions.invoke('actualizar',{body:{}});if(error){let m='No se pudo iniciar la consulta. Inténtalo de nuevo.';try{m=(await error.context.json()).error||m}catch(e){}throw Error(m)}return data}
async function load(force){if(!yo||(batch&&!force))return;
  const q=[sb.from('guias').select('*').limit(5000),sb.from('campanas').select('id,nombre').order('nombre'),sb.from('estado').select('*').in('id',['consulta','solicitud']),sb.from('campana_fotos').select('*').order('creada'),sb.from('guia_responsables').select('*'),sb.rpc('usuarios_tablero')];
  if(edit)q.push(sb.from('importaciones').select('*').order('fecha',{ascending:false}).limit(100),sb.from('perfiles').select('*').order('correo'),sb.from('perfil_campanas').select('*'),sb.from('invitaciones').select('id,correo,tipo,rol,vence').is('usada_en',null).order('creada',{ascending:false}),sb.from('proveedores').select('id,nombre').order('nombre'));
  const[g,c,e,fo,rp,gt,im,p,pc,iv,pv]=(await Promise.all(q)).map(need);if(pv)provs=pv;fotos=fo;resp=rp;gente=gt;
  rows=g.map(r=>({...r,campana:r.campana_id||'',errorConsulta:r.error_consulta,incTipo:r.inc_tipo,incNota:r.inc_nota,envio:(r.envio||'').slice(0,16),estimada:r.estimada||'',consultado:loc(r.consultado),creada:r.creada||''}));
  camps=c;const ec=e.find(x=>x.id==='consulta'),es=e.find(x=>x.id==='solicitud');auto=ec?{fecha:loc(ec.fecha),error:ec.error,t:ec.fecha}:null;pide=es?.fecha||'';
  if(edit){imps=im.map(i=>({...i,campana:i.campana_id||'',fecha:loc(i.fecha)}));users=p.map(u=>({...u,cs:pc.filter(x=>x.perfil_id===u.id).map(x=>x.campana_id)}));invs=iv}
  ready=true;draw();btnUpd()}
const refresh=()=>load().catch(()=>say('No se pudieron actualizar los datos. Revisa tu conexión.'));
setInterval(()=>{if(!document.hidden&&!document.querySelector('dialog[open],#tb :focus,#finv :focus'))refresh()},6e4);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!document.querySelector('dialog[open]'))refresh()});
// ---- Usuarios
const boxes=(n,u)=>[['*','Todas las campañas, incluso las futuras',u?.todas_campanas],['','Sin campaña',u?.sin_campana],...camps.map(c=>[c.id,c.nombre,u?.cs.includes(c.id)])].map(([v,t,on])=>`<label class="chk"><input type="checkbox" name="${n}" value="${esc(v)}" ${on?'checked':''}>${esc(t)}</label>`).join('');
const picked=n=>{const v=[...document.getElementsByName(n)].filter(x=>x.checked).map(x=>x.value);return{todas:v.includes('*'),sin:v.includes(''),campanas:v.filter(x=>x&&x!=='*')}};
const ucs=u=>u.rol==='proveedor'?'Solo sus pedidos':u.rol==='admin'||u.todas_campanas?'Todas':[...(u.sin_campana?['Sin campaña']:[]),...u.cs.map(cn)].filter(Boolean).join(', ')||'Ninguna';
let vk='';
function drawPv(){$('pvl').innerHTML=provs.length?provs.map(x=>`<span class="pv">${esc(x.nombre)}</span>`).join(''):'Todavía no hay proveedores.'}
function drawUsers(){drawPv();const k=JSON.stringify(camps);if(k!==vk){vk=k;const old=picked('vcamp');$('vl').innerHTML=boxes('vcamp',{todas_campanas:old.todas,sin_campana:old.sin,cs:old.campanas})}
  $('ul').innerHTML=users.map(u=>`<div class="u"><b>${esc(u.correo)}</b><span>${u.principal?'Administrador principal':u.rol==='admin'?'Administrador':u.rol==='proveedor'?'Proveedor · '+esc(provs.find(x=>x.id===u.proveedor_id)?.nombre||''):'Consulta'}${u.rol==='admin'&&(u.arma_pedidos||u.principal)?' · Arma pedidos':''}<br><small class="mu">${u.activo?'Activo':'Revocado'}</small></span><span>${esc(ucs(u))}</span><span class="row">${u.principal||u.id===yo.id?'':u.activo?`<button data-pe="${u.id}">Editar permisos</button><button data-pw="${u.id}">Enlace de contraseña</button><button class="dan" data-px="${u.id}">Revocar</button>`:`<button data-pa="${u.id}">Reactivar</button>`}</span></div>`).join('');
  $('pc').hidden=!invs.length;$('pl').innerHTML=invs.map(i=>`<div class="u"><b>${esc(i.correo)}</b><span>${i.tipo==='alta'?(i.rol==='admin'?'Administrador':i.rol==='proveedor'?'Proveedor':'Consulta'):'Cambio de contraseña'}</span><span>${new Date(i.vence)<new Date()?'Vencida':'Vence '+esc(fmt(i.vence))}</span><button class="dan" data-ix="${i.id}">Cancelar</button></div>`).join('')}
const um=t=>$('um').textContent=t;
async function acc(b){const{data,error}=await sb.functions.invoke('accesos',{body:b});if(error){let m='No se pudo completar. Inténtalo de nuevo.';try{m=(await error.context.json()).error||m}catch(e){}throw Error(m)}return data}
const showLink=(tok,correo,alta)=>{$('kt').textContent=alta?'Invitación lista':'Enlace de contraseña listo';$('kp').textContent='Envíalo solo a '+correo+'. Vence en 24 horas, sirve una sola vez y no se volverá a mostrar.';$('kl').value=location.origin+location.pathname+'#invitacion='+tok;$('kc').textContent='Copiar enlace';$('dlink').showModal()};
$('kc').onclick=async()=>{$('kl').select();try{await navigator.clipboard.writeText($('kl').value);$('kc').textContent='Copiado'}catch(e){$('kc').textContent='Cópialo con Ctrl+C'}};
const optsPv=sel=>'<option value="">Elige el proveedor…</option>'+provs.map(x=>`<option value="${esc(x.id)}" ${x.id===sel?'selected':''}>${esc(x.nombre)}</option>`).join('');const puedeArma=()=>yo&&yo.rol==='admin'&&(yo.arma_pedidos||yo.principal);$('vr').onchange=()=>{const r=$('vr').value;$('vf').hidden=r!=='consulta';$('vpl').hidden=r!=='proveedor';$('val').hidden=r!=='admin'||!puedeArma();if(r==='proveedor')$('vp').innerHTML=optsPv('')};$('pr').onchange=()=>{const r=$('pr').value,u=users.find(x=>x.id===pid);$('pf').hidden=r!=='consulta';$('ppl').hidden=r!=='proveedor';$('pal').hidden=r!=='admin'||!puedeArma();if(r==='proveedor')$('pp').innerHTML=optsPv(u?.proveedor_id)};
$('finv').onsubmit=async e=>{e.preventDefault();const correo=$('vc').value.trim().toLowerCase(),b=e.submitter;b.disabled=true;try{const rol=$('vr').value;if(rol==='proveedor'&&!$('vp').value){um('Elige el proveedor de esta cuenta.');b.disabled=false;return}const d=await acc({accion:'invitar',correo,rol,proveedor:$('vp').value,arma:$('va').checked,...picked('vcamp')});e.target.reset();$('vf').hidden=false;$('vpl').hidden=true;$('val').hidden=true;um('');showLink(d.token,correo,true);await load()}catch(x){um(x.message)}b.disabled=false};
let pid='';
const perm=async(u,o)=>{const{error}=await sb.rpc('guardar_permisos',{p_id:u.id,p_rol:u.rol,p_todas:u.todas_campanas,p_sin:u.sin_campana,p_activo:u.activo,p_campanas:u.cs,...o});if(error){um(error.message);return}um('Permisos guardados.');await load()};
$('ul').onclick=async e=>{const d=e.target.dataset,u=users.find(x=>x.id===(d.pe||d.pw||d.px||d.pa));if(!u)return;
  if(d.pe){pid=u.id;$('pn').textContent=u.correo;$('pr').value=u.rol;$('pa2').checked=!!u.arma_pedidos;$('pcs').innerHTML=boxes('pcamp',u);$('pr').onchange();$('dper').showModal()}
  if(d.pw)try{showLink((await acc({accion:'contrasena',id:u.id})).token,u.correo,false);await load()}catch(x){um(x.message)}
  if(d.px&&await ask('¿Revocar el acceso de '+u.correo+'?','Deja de ver los datos de inmediato. Puedes reactivarlo después.',[['Revocar',true,'dan']]))await perm(u,{p_activo:false});
  if(d.pa)await perm(u,{p_activo:true})};
$('fper').onsubmit=async e=>{e.preventDefault();const u=users.find(x=>x.id===pid),p=picked('pcamp'),r=$('pr').value;if(r==='proveedor'){if(!$('pp').value){um('Elige el proveedor.');return}$('dper').close();const{error}=await sb.rpc('guardar_acceso_pedidos',{p_id:u.id,p_arma:false,p_proveedor:$('pp').value});um(error?error.message:'Permisos guardados.');await load();return}$('dper').close();await perm(u,{p_rol:r,p_todas:p.todas,p_sin:p.sin,p_campanas:p.campanas});if(r==='admin'&&puedeArma()&&$('pa2').checked!==!!u.arma_pedidos){const{error}=await sb.rpc('guardar_acceso_pedidos',{p_id:u.id,p_arma:$('pa2').checked,p_proveedor:null});um(error?error.message:'Permisos guardados.');await load()}};
$('pl').onclick=async e=>{const i=e.target.dataset.ix;if(!i)return;const{error}=await sb.from('invitaciones').delete().eq('id',i);um(error?'No se pudo cancelar.':'Invitación cancelada.');await load()};
// ---- Entrada
addEventListener('hashchange',()=>{if(location.hash.startsWith('#invitacion='))location.reload()});
let tok=(location.hash.match(/^#invitacion=([\w-]{40,60})$/)||[])[1]||'';if(tok)history.replaceState(null,'',location.pathname);
const gate=(on)=>{$('gate').hidden=!on;$('app').hidden=on};
async function enter(){const{data:{session}}=await sb.auth.getSession();if(!session){gate(true);return}
  const p=need(await sb.from('perfiles').select('*').eq('id',session.user.id).maybeSingle());
  if(!p?.activo){await sb.auth.signOut();gate(true);$('ge').textContent='Tu cuenta no tiene acceso. Pídelo a tu administrador.';return}
  if(p.rol==='proveedor'){location.replace('pedidos.html');return}yo=p;edit=p.rol==='admin';known=true;db=api;$('navPed').hidden=!(p.rol==='admin'&&(p.arma_pedidos||p.principal));gate(false);draw();await load()}
$('fin').onsubmit=async e=>{e.preventDefault();$('ge').textContent='';$('gb').disabled=true;
  try{let correo=$('lc').value.trim();const clave=$('lp').value;
    if(tok){if(clave.length<10)throw Error('Usa al menos 10 caracteres.');if(clave!==$('lp2').value)throw Error('Las contraseñas no coinciden.');correo=(await acc({accion:'aceptar',token:tok,clave})).correo;tok=''}
    const{error}=await sb.auth.signInWithPassword({email:correo,password:clave});if(error)throw Error(error.status===400?'El correo o la contraseña no son correctos.':'No se pudo iniciar sesión. Inténtalo más tarde.');
    e.target.reset();await enter()}catch(x){$('ge').textContent=x.message||'No se pudo entrar.'}$('gb').disabled=false};
$('out').onclick=async()=>{await sb.auth.signOut();location.reload()};
(async()=>{if(!tok)return enter();await sb.auth.signOut({scope:'local'});gate(true);
  try{const i=await acc({accion:'ver',token:tok});$('lc').value=i.correo;$('lc').readOnly=true;$('g2').hidden=false;$('lp2').required=true;$('lp').autocomplete='new-password';$('gh').hidden=true;$('gt').textContent=i.tipo==='alta'?'Crea tu cuenta':'Nueva contraseña';$('gs').textContent='Elige una contraseña de al menos 10 caracteres.';$('gb').textContent='Guardar y entrar'}
  catch(x){tok='';$('ge').textContent=x.message}})().catch(()=>{gate(true);$('ge').textContent='No se pudo conectar. Revisa tu internet y recarga.'});

// ---- Responsables: los administradores asignan usuarios a las guías; cada responsable recibe un correo al
// asignarlo y un resumen diario a las 8 am hasta que la guía se entregue.
let aids=[];
function openAsig(ids){aids=ids;const uno=ids.length===1,r=uno?rows.find(x=>x.rastreo===ids[0]):null,ya=uno?resDe(ids[0]):[];
  $('at').textContent=uno?'Responsables de '+(r.guia||r.rastreo):'Asignar '+ids.length+' guías';
  $('ainfo').textContent=uno?(r.creada_por?'Subida por '+(quien(r.creada_por)||'un usuario que ya no está')+(r.creada?', '+fmt(r.creada):'')+'.':'')+' Cada responsable recibe un correo ahora y un resumen diario a las 8 am hasta que se entregue.':'Las personas que marques se agregan a cada guía, sin quitar a quienes ya estén. Reciben un correo ahora y un resumen diario a las 8 am hasta la entrega.';
  const act=gente.filter(u=>u.activo);
  $('al').innerHTML=act.map(u=>{const x=ya.find(y=>y.perfil_id===u.id);return`<label class="chk"><input type="checkbox" name="asig" value="${esc(u.id)}" ${x?'checked':''}>${esc(u.correo)}${x?`<small>Asignó ${esc(corto(quien(x.asignado_por))||'—')}<br>${esc(fmt(x.asignado))}</small>`:''}</label>`}).join('')||'<p class="mu">No hay usuarios activos.</p>';
  $('amodo').textContent=uno?'Desmarca a alguien para quitarlo; ya no recibirá correos de esta guía.':'';$('dasig').showModal()}
$('sas').onclick=()=>openAsig([...sel]);
$('mias').onclick=()=>{mias=!mias;draw()};
$('fasig').onsubmit=async e=>{e.preventDefault();const us=[...document.getElementsByName('asig')].filter(x=>x.checked).map(x=>x.value),uno=aids.length===1;
  if(!uno&&!us.length){$('amodo').textContent='Marca al menos a una persona.';return}
  const b=e.submitter;b.disabled=true;
  try{const{data,error}=await sb.functions.invoke('asignar',{body:{rastreos:aids,usuarios:us,modo:uno?'reemplazar':'agregar'}});
    if(error){let m='No se pudo asignar. Inténtalo de nuevo.';try{m=(await error.context.json()).error||m}catch(x){}throw Error(m)}
    $('dasig').close();if(!uno)sel.clear();await load();
    say((uno?'Responsables guardados.':'Responsables asignados a '+aids.length+' guías.')+(data.correo==='no configurado'&&data.asignadas?' Los correos todavía no salen: falta conectar el servicio de correo.':data.fallas?' '+data.fallas+(data.fallas===1?' correo no se pudo enviar.':' correos no se pudieron enviar.'):data.enviados?' Se avisó por correo.':''))}
  catch(x){$('amodo').textContent=x.message}b.disabled=false};

// ---- Fotos de referencia por campaña. Archivos privados: se muestran con enlaces firmados que vencen en 1 hora.
{
const MAX=20,LADO=1600;
const firmar=async rs=>{const falta=rs.filter(r=>!urls[r]||urls[r].t<Date.now());if(falta.length){const{data}=await sb.storage.from('campanas').createSignedUrls(falta,3600);(data||[]).forEach(d=>{if(d.signedUrl)urls[d.path]={u:d.signedUrl,t:Date.now()+50*6e4}})}};
let ultima='';
drawFotos=async()=>{const c=cn(camp)?camp:'',box=$('fotos');box.hidden=!c||view!=='envios';if(box.hidden)return;
  const fs=fotos.filter(f=>f.campana_id===c),k=c+fs.map(f=>f.id).join();$('fsub').hidden=!edit||fs.length>=MAX;
  $('fm').textContent=fs.length?fs.length+(fs.length===1?' foto':' fotos')+' del material de esta campaña.':edit?'Agrega fotos del material que se envía en esta campaña.':'Esta campaña todavía no tiene fotos.';
  if(k===ultima)return;ultima=k;await firmar(fs.map(f=>f.ruta));if(ultima!==k)return;
  $('fg').innerHTML=fs.map(f=>`<figure><button class="v" data-fv="${esc(f.id)}" aria-label="Ver ${esc(f.nombre||'foto')}"><img src="${esc(urls[f.ruta]?.u||'')}" alt="${esc(f.nombre)}" loading="lazy"></button>${edit?`<button class="x" data-fx="${esc(f.id)}" aria-label="Borrar foto">×</button>`:''}</figure>`).join('')};
// Reduce cada foto a 1600 px por lado en JPEG antes de subirla.
const achicar=f=>new Promise((ok,mal)=>{const im=new Image(),u=URL.createObjectURL(f);im.onload=()=>{URL.revokeObjectURL(u);const s=Math.min(1,LADO/Math.max(im.width,im.height)),cv=document.createElement('canvas');cv.width=Math.round(im.width*s);cv.height=Math.round(im.height*s);const x=cv.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,cv.width,cv.height);x.drawImage(im,0,0,cv.width,cv.height);cv.toBlob(b=>b?ok(b):mal(),'image/jpeg',.82)};im.onerror=()=>{URL.revokeObjectURL(u);mal()};im.src=u});
$('ffile').onchange=async e=>{const c=camp,lista=[...e.target.files];e.target.value='';if(!lista.length||!cn(c))return;
  const libre=MAX-fotos.filter(f=>f.campana_id===c).length,van=lista.slice(0,libre);let bien=0;say('Subiendo '+van.length+(van.length===1?' foto…':' fotos…'));
  for(const f of van){try{const b=await achicar(f),ruta=c+'/'+crypto.randomUUID()+'.jpg';
      const up=await sb.storage.from('campanas').upload(ruta,b,{contentType:'image/jpeg'});if(up.error)throw up.error;
      const{error}=await sb.from('campana_fotos').insert({campana_id:c,ruta,nombre:f.name.slice(0,120)});if(error){await sb.storage.from('campanas').remove([ruta]);throw error}bien++}catch(x){}}
  await load();say(bien===van.length?(bien===1?'Foto agregada.':bien+' fotos agregadas.'):`Se subieron ${bien} de ${van.length}. Revisa que sean imágenes JPG, PNG o WEBP.`+(lista.length>libre?' Cada campaña admite hasta '+MAX+' fotos.':''))
  if(lista.length>libre&&bien===van.length)say(bien+' fotos agregadas. Cada campaña admite hasta '+MAX+' fotos; las demás no se subieron.')};
$('fg').onclick=async e=>{const v=e.target.closest('[data-fv]'),x=e.target.closest('[data-fx]');
  if(v){const f=fotos.find(z=>z.id===v.dataset.fv);if(!f)return;await firmar([f.ruta]);$('fbig').src=urls[f.ruta]?.u||'';$('fbig').alt=f.nombre;$('fdl').href=urls[f.ruta]?.u||'#';$('dfoto').showModal()}
  if(x){const f=fotos.find(z=>z.id===x.dataset.fx);if(!f||!await ask('¿Borrar esta foto?','Se borra para todos los usuarios y no se puede recuperar.',[['Borrar',true,'dan']]))return;
    const{error}=await sb.from('campana_fotos').delete().eq('id',f.id);if(!error)await sb.storage.from('campanas').remove([f.ruta]);say(error?'No se pudo borrar la foto.':'Foto borrada.');await load()}};
}

$('fpv').onsubmit=async e=>{e.preventDefault();const n=$('npv').value.trim();if(!n)return;const{error}=await sb.from('proveedores').insert({nombre:n});um(error?(/duplicate|unique/i.test(error.message)?'Ese proveedor ya existe.':'No se pudo agregar el proveedor.'):'Proveedor agregado: '+n);if(!error)e.target.reset();await load()};
}
