// Motor de cálculo del pedido de impresión.
// Lee nombres de archivo de artes, los cruza con el consolidado de tiendas
// y calcula piezas por zona, medida y material.
(function (root) {
  const ZONAS = [
    { z: 'VALLARTA', a: 'PV', al: ['PV'] },
    { z: 'TEPIC', a: 'TEP', al: ['TEP'] },
    { z: 'GUADALAJARA', a: 'GDL', al: ['GDL'] },
    { z: 'CULIACAN', a: 'CLN', al: ['CLN', 'CUL'] },
    { z: 'MOCHIS', a: 'MCH', al: ['MCH'] },
    { z: 'MAZATLAN', a: 'MZT', al: ['MZT'] },
    { z: 'COLIMA', a: 'COL', al: ['COL'] },
    { z: 'TECOMAN', a: 'TEC', al: ['TEC'] },
    { z: 'MANZANILLO', a: 'MZO', al: ['MZO'] },
    { z: 'GUZMAN', a: 'CG', al: ['CG', 'GUZ'] }
  ];
  // Embotelladoras: token del nombre de archivo -> regla sobre la tienda
  const EMB = [
    { t: 'ARC1', n: 'Arca R1', f: s => s.e === 'Arca R1' },
    { t: 'ARC3', n: 'Arca R3 (sin Culiacán)', f: s => s.e === 'Arca R3' && s.z !== 'CULIACAN' },
    { t: 'ARC3-CLN', n: 'Arca R3 Culiacán', f: s => s.e.startsWith('Arca R3') && s.z === 'CULIACAN' },
    { t: 'ARC4', n: 'Arca R4', f: s => s.e === 'Arca R4' },
    { t: 'DFTE', n: 'Del Fuerte', f: s => s.e === 'Del Fuerte' },
    { t: 'ELEC', n: 'Electroplus', f: s => s.e === 'Electroplus' },
    { t: 'NTEP', n: 'Nayar Tepic', f: s => s.e === 'Nayar Tepic' },
    { t: 'NPV', n: 'Nayar Vallarta', f: s => s.e === 'Nayar Vallarta' },
    { t: 'PMEX', n: 'Propimex', f: s => s.e === 'Propimex' }
  ];
  const PREF = {
    CL: ['Colonia'], CV: ['Conveniencia'], CR: ['Carretera'],
    N: ['Colonia', 'Conveniencia'], CN: ['Colonia', 'Conveniencia', 'Carretera']
  };
  const SEGS = ['Colonia', 'Conveniencia', 'Carretera'];
  const TIPOS = {
    FN: { n: 'Formato nuevo', g: 'FN', o: 'FN' },
    REMOD: { n: 'Remodeladas', g: 'REMOD', o: 'REMODELADAS' },
    ROJO: { n: 'Rojas', g: 'ROJO', o: 'ROJO' },
    TODAS: { n: 'Todas las tiendas', g: null, o: null }
  };
  const COMUNES = ['PUERTA', 'CF', 'MOSTRADOR', 'GONDOLAS', 'TODAS'];

  const MAT_WORDS = ['CARTULINA', 'SULFATADA', 'ESTATICO', 'VINIL', 'CITY', 'LIGHT', 'CITYLIGHT', 'CITYLIGTH',
    'LONA', 'FOTOGRAFICO', 'ADHERIBLE', 'PAPEL', 'BOND', 'CANT', 'CANT.'];
  const SYN = {
    POST: 'POSTER', POSTERS: 'POSTER', MED: 'MEDIA', MEDIAS: 'MEDIA', MOST: 'MOSTRADOR', MOSTARDOR: 'MOSTRADOR',
    BOTANAS: 'BOTANA', BOT: 'BOTANA', BOTS: 'BOTANA', VENT: 'VENTANA', GD: 'GDE', BRANDING: 'BRANDING', FIESTA: 'TUMBA', EXTERIOR: 'EXT', EXTERNA: 'EXT', EXTERNO: 'EXT', EXTERNAS: 'EXT',
    GRANDE: 'GDE', CHICA: 'CH', CHICO: 'CH', MODULO: 'MOD', MODULOS: 'MOD', MÓDULO: 'MOD', MEGA: 'MEGAPOSTER',
    LUNAS: 'LUNA', CENEFAS: 'CENEFA', BURBUJAS: 'BURBUJA', DANGLERS: 'DANGLER', INTERIOR: 'INT', INTERNO: 'INT'
  };
  const DROP = new Set(['PEQ', 'PEQUEÑO', 'PEQUENO', 'DE', 'LA', 'EL', 'Y', 'P1', '-']);
  const OPTIONAL = new Set(['CH', 'EXT']);

  const deacc = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const MED_RE = /(\d+(?:\.\d+)?)\s*[xX]\s*(\d+(?:\.\d+)?)/;
  const normMed = m => (m || '').toUpperCase().replace(/\s/g, '');

  function tokens(str) {
    return deacc(str.toUpperCase()).replace(/[()_,/-]/g, ' ').split(/\s+/)
      .map(t => t.replace(/^(LIGHT|CARTULINA)\d$/, '$1'))
      .map(t => SYN[t] || t).filter(t => t && !DROP.has(t));
  }

  function matBonito(t) { t = deacc(String(t)).toLowerCase().replace(/\s+/g, ' ').trim(); t = t.replace('estatico', 'estático').replace('fotografico', 'fotográfico'); return t.charAt(0).toUpperCase() + t.slice(1); }
  function material(name) {
    const n = deacc(name.toUpperCase());
    if (/ESTATICO/.test(n)) return /FOTOGRAFICO/.test(n) ? 'Vinil estático fotográfico' : 'Vinil estático';
    if (/ADHERIBLE/.test(n)) return 'Vinil adherible';
    if (/CARTULINA/.test(n)) return 'Cartulina sulfatada';
    if (/CITY ?LIG/.test(n)) return 'Papel citylight';
    if (/LONA/.test(n)) return 'Lona';
    if (/BOND/.test(n)) return 'Papel bond';
    if (/FOTOGRAFICO/.test(n)) return 'Fotográfico';
    return '';
  }

  // Prepara los elementos del consolidado: base (sin material), etiquetas y tokens.
  function prepElementos(els) {
    return els.map((e, i) => {
      const up = deacc(e.n.toUpperCase());
      const tags = [...up.matchAll(/\(([^)]+)\)/g)].map(m => m[1].trim())
        .filter(t => !['FN', 'TODAS', 'REMOD'].includes(t));
      const plain = up.replace(/\([^)]*\)/g, ' ');
      const tk = tokens(plain).filter(t => !MAT_WORDS.includes(t) && !/^\d+(\.\d+)?X/.test(t));
      const base = tk.join(' ');
      return Object.assign({}, e, {
        i, tags, tk, base, mat: e.matTxt ? matBonito(e.matTxt) : material(e.n),
        key: base + (tags.length ? ' · ' + tags.join(' · ') : ''),
        nums: tk.filter(t => /^\d+$/.test(t))
      });
    });
  }

  function gruposPermitidos(tipo) {
    const t = TIPOS[tipo] || TIPOS.FN;
    return t.g ? [t.g, ...COMUNES] : null;
  }

  // Busca el/los elementos del consolidado que corresponden a la pieza del nombre.
  function matchElemento(piezaTk, E, tipo) {
    const allow = gruposPermitidos(tipo);
    const art = new Set(piezaTk);
    const artNums = piezaTk.filter(t => /^\d+$/.test(t));
    const wantsMat = piezaTk.some(t => ['ESTATICO', 'VINIL'].includes(t)) ? 'est'
      : piezaTk.includes('CARTULINA') ? 'cart' : null;
    let best = -1, cands = [];
    for (const e of E) {
      if (allow && !allow.includes(e.g)) continue;
      const core = e.tk.filter(t => !/^\d+$/.test(t));
      if (!core.every(t => art.has(t) || OPTIONAL.has(t))) continue;
      if (e.nums.length && !e.nums.every(n => artNums.includes(n))) continue;
      if (!e.nums.length && artNums.length && core.length < 2) continue;
      let sc = core.filter(t => art.has(t)).length * 10 + (e.nums.length ? 5 : 0);
      sc -= piezaTk.filter(t => !/^\d+$/.test(t) && !e.tk.includes(t) && !['SUP', 'INF'].includes(t)).length;
      if (e.tags.includes('CERVEZA') && !art.has('CERVEZA') && !e.tk.includes('POSTER') && !e.tk.includes('PARED') && !e.tk.includes('TUMBA')) sc -= 3;
      if (wantsMat === 'est' && !/estático/i.test(e.mat)) continue;
      if (wantsMat === 'cart' && !/cartulina/i.test(e.mat)) continue;
      if (sc > best) { best = sc; cands = [e]; } else if (sc === best) cands.push(e);
    }
    if (!cands.length) return { key: null, els: [], dudoso: false };
    const key = cands[0].key;
    return { key, els: cands.filter(e => e.key === key).map(e => e.i), dudoso: cands.some(e => e.key !== key) };
  }

  const KNOWN = new Set(['TDZ', 'SVA', ...ZONAS.flatMap(z => z.al), ...EMB.map(e => e.t)]);
  function scopeTokens(s) {
    const raw = deacc(s.toUpperCase()).replace(/[,;+]/g, ' ').split(/\s+/).filter(Boolean);
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      if (raw[i] === 'ARC3' && raw[i + 1] === 'CLN') { out.push('ARC3-CLN'); i++; continue; }
      if (raw[i] === 'ARC3CLN') { out.push('ARC3-CLN'); continue; }
      out.push(raw[i]);
    }
    return out;
  }

  // Lee un nombre de archivo y devuelve la configuración del arte.
  function parseNombre(file, E, tipo) {
    let name = file.replace(/\.(jpe?g|png|webp|gif|pdf|tiff?|ai|psd|eps|svg|bmp)$/i, '').trim();
    name = name.replace(/\s*\(\d+\)$/, '').replace(/\s*-?\s*copia(\s*\d+)?$/i, '').trim();
    let up = deacc(name.toUpperCase());
    const avisos = [];
    let sva = false;
    if (/^SVA[_ -]/.test(up)) { sva = true; up = up.slice(4).trim(); }
    let segs = SEGS.slice(), pref = '';
    const pm = up.match(/^(CL|CV|CR|CN|N)[_-]/);
    if (pm) { pref = pm[1]; segs = PREF[pref].slice(); up = up.slice(pm[0].length); }
    else avisos.push('Sin prefijo de segmento (CL, CV, CR, N, CN): se aplica a los 3 segmentos');
    // alcance: el primer guion cuyo resto sean solo tokens conocidos
    let alcance = null, body = up, desconocidos = [];
    for (let i = 0; i < up.length; i++) {
      if (up[i] !== '-') continue;
      const tk = scopeTokens(up.slice(i + 1));
      if (tk.length && tk.every(t => KNOWN.has(t))) { alcance = tk; body = up.slice(0, i); break; }
    }
    if (!alcance) {
      const j = up.lastIndexOf('-');
      if (j > 0) {
        const tk = scopeTokens(up.slice(j + 1));
        alcance = tk.filter(t => KNOWN.has(t));
        desconocidos = tk.filter(t => !KNOWN.has(t));
        body = up.slice(0, j);
      }
      if (!alcance || !alcance.length) { alcance = ['TDZ']; avisos.push('No encontré el alcance (-TDZ, -PV, -ARC1…): se aplica a todas las zonas'); }
      if (desconocidos.length) avisos.push('No reconozco: ' + desconocidos.join(', '));
    }
    if (alcance.includes('SVA')) { sva = true; alcance = alcance.filter(t => t !== 'SVA'); if (!alcance.length) alcance = ['TDZ']; }
    const parts = body.split('_').map(p => p.trim()).filter(Boolean);
    let medida = '';
    const mm = body.match(MED_RE);
    if (mm) medida = mm[1] + 'X' + mm[2];
    const piezaTxt = (parts[0] || '').replace(MED_RE, '').trim();
    const tema = parts.slice(1).filter(p => !MED_RE.test(p)).join(' ');
    let pos = '';
    let ptk = tokens(piezaTxt);
    if (ptk.some(t => t === 'SUP' || t === 'SUPERIOR')) pos = 'SUP';
    if (ptk.some(t => t === 'INF' || t === 'INFERIOR')) pos = 'INF';
    ptk = ptk.filter(t => !['SUP', 'SUPERIOR', 'INF', 'INFERIOR'].includes(t));
    const m = matchElemento(ptk, E, tipo);
    if (!m.key) avisos.push('No identifiqué el elemento: elígelo en la lista');
    else if (m.dudoso) avisos.push('Revisa el elemento: hay más de una coincidencia');
    return {
      archivo: file, pieza: piezaTxt, tema, medida, pos, pref, segs, sva,
      alcance: alcance.join(' '), elKey: m.key, els: m.els, ids: '', avisos
    };
  }

  function zonaDeToken(t) { const z = ZONAS.find(z => z.al.includes(t)); return z && z.z; }

  function storeMatchesScope(s, alc) {
    const tk = scopeTokens(alc || 'TDZ');
    if (!tk.length || tk.includes('TDZ')) return true;
    const zs = tk.map(zonaDeToken).filter(Boolean);
    const es = tk.map(t => EMB.find(e => e.t === t)).filter(Boolean);
    return zs.includes(s.z) || es.some(e => e.f(s));
  }

  function especificidad(a, nIds) {
    const tk = scopeTokens(a.alcance || 'TDZ');
    let sc = 0;
    if (nIds == null ? parseIds(a.ids).size : nIds) sc += 100;
    if (a.sva) sc += 50;
    if (tk.some(t => EMB.find(e => e.t === t))) sc += 30;
    else if (tk.some(zonaDeToken)) sc += 20;
    sc += (3 - (a.segs || SEGS).length) * 3;
    return sc;
  }

  // Artes que solo cambian en la medida de diseño = adaptaciones de la misma promo
  function familia(a) {
    return JSON.stringify([[...a.els].sort(), a.pos || '', [...(a.segs || [])].sort(), scopeTokens(a.alcance || 'TDZ').sort(), !!a.sva, [...parseIds(a.ids)].sort(), a.lista || '', (a.tema || '').trim()]);
  }
  function distMed(a, b) { const x = MED_RE.exec(a || ''), y = MED_RE.exec(b || ''); return x && y ? Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]) : 9999; }
  function area(m) { const x = MED_RE.exec(m || ''); return x ? +x[1] * +x[2] : 0; }

  function parseIds(txt) { return new Set(((txt || '').match(/\d{4,6}/g) || []).map(Number)); }

  // Calcula todo: asignación por tienda, conflictos, líneas por zona y control.
  function calcular(db, E, artes, tipo, listas) {
    listas = listas || {};
    const idsDe = a => { const x = parseIds(a.ids); if (a.lista && listas[a.lista]) parseIds(listas[a.lista].ids).forEach(i => x.add(i)); return x; };
    const T = TIPOS[tipo] || TIPOS.FN;
    const universo = db.tiendas.filter(s => !T.o || s.o.includes(T.o));
    const slots = new Map(); // tienda|el|pos -> [{a,sc}]
    const prep = artes.map((a, k) => { const ids = idsDe(a); return { a, k, ids, sc: especificidad(a, ids.size), segs: new Set(a.segs), fam: familia(a), med: normMed(a.medida), area: area(a.medida) }; });
    for (const p of prep) {
      if (p.a.off) continue;
      if (p.a.lista && listas[p.a.lista] && !p.ids.size) continue; // lista pendiente, sin tiendas aún
      for (const s of universo) {
        if (!p.segs.has(s.s)) continue;
        if (p.a.sva && !s.sva) continue;
        if (p.ids.size) { if (!p.ids.has(s.id)) continue; }
        else if (!storeMatchesScope(s, p.a.alcance)) continue;
        for (const ei of p.a.els) {
          const v = s.el[ei];
          if (!v || !qty(v, p.a.pos)) continue;
          const key = s.id + '|' + ei + '|' + (p.a.pos || '');
          let l = slots.get(key);
          if (!l) slots.set(key, l = []);
          // dentro de una familia de adaptaciones gana la medida más cercana a la de la tienda
          l.push({ p, sc: p.sc, d: distMed(p.med, v[0]) });
        }
      }
    }
    const byId = new Map(universo.map(s => [s.id, s]));
    const asign = []; // {s, ei, pos, k, medida, q}
    const conflictos = new Map(); // k -> Map(otherK -> count)
    for (const [key, l] of slots) {
      const [sid, ei, pos] = key.split('|');
      l.sort((x, y) => y.sc - x.sc || x.p.k - y.p.k);
      const top = l.filter(o => o.sc === l[0].sc);
      const fam = top.filter(o => o.p.fam === l[0].p.fam).sort((x, y) => x.d - y.d || y.p.area - x.p.area || x.p.k - y.p.k);
      const w = fam[0].p;
      const rivales = top.filter(o => o.p.fam !== w.fam || (o.p !== w && o.p.med === w.med));
      const otrasFam = new Set();
      if (rivales.length) {
        for (const o of rivales.map(o => o.p)) {
          if (o.fam !== w.fam) { if (otrasFam.has(o.fam)) continue; otrasFam.add(o.fam); }
          for (const [x, y] of [[w.k, o.k], [o.k, w.k]]) {
            if (!conflictos.has(x)) conflictos.set(x, new Map());
            const m = conflictos.get(x); m.set(y, (m.get(y) || 0) + 1);
          }
        }
      }
      const s = byId.get(+sid);
      const v = s.el[ei], medida = v[0], q = qty(v, pos);
      asign.push({ s, ei: +ei, pos, k: w.k, medida: normMed(medida), q });
    }
    // líneas: arte x elemento(material) x medida x zona
    const lineas = new Map();
    const totArte = new Map();
    for (const x of asign) {
      const e = E[x.ei];
      const key = x.k + '|' + e.mat + '|' + x.medida;
      let L = lineas.get(key);
      if (!L) lineas.set(key, L = { k: x.k, mat: e.mat, medida: x.medida, el: e, zonas: {}, segs: {}, total: 0 });
      L.zonas[x.s.z] = (L.zonas[x.s.z] || 0) + x.q;
      L.segs[x.s.s] = (L.segs[x.s.s] || 0) + x.q;
      L.total += x.q;
      totArte.set(x.k, (totArte.get(x.k) || 0) + x.q);
    }
    // control: por elemento y posición usados, tiendas con el elemento sin arte
    const usados = new Map();
    artes.forEach(a => { if (!a.off) a.els.forEach(ei => usados.set(ei + '|' + (a.pos || ''), { ei, pos: a.pos || '' })); });
    const control = [];
    for (const { ei, pos } of usados.values()) {
      const con = universo.filter(s => s.el[ei] && qty(s.el[ei], pos));
      const sin = con.filter(s => !slots.has(s.id + '|' + ei + '|' + pos));
      control.push({ e: E[ei], pos, con: con.length, asignadas: con.length - sin.length, sin });
    }
    control.sort((a, b) => a.e.i - b.e.i || a.pos.localeCompare(b.pos));
    return { universo, asign, lineas: [...lineas.values()], totArte, conflictos, control };
  }

  // Cantidad de un elemento en una tienda. Los pósters del consolidado traen superior e inferior por separado: [medida, sup, inf]
  function qty(v, pos) {
    if (!v) return 0;
    if (v.length > 2) return pos === 'INF' ? v[2] : pos === 'SUP' ? v[1] : Math.max(v[1], v[2]);
    return v[1];
  }

  // Lee el CONSOLIDADO (hoja CONSOLIDADO GENERAL) como arreglo de renglones.
  // Formato 2027: renglón 1 secciones, renglón 2 material, renglón 3 encabezados, datos desde el 4.
  // También acepta el formato anterior (secciones en 1, encabezados en 2).
  const SECCIONES = [[/ROJ/, 'ROJO'], [/REMODEL/, 'REMOD'], [/NUEVA|\bFN\b/, 'FN'], [/PUERTA/, 'PUERTA'], [/CAMARA|CÁMARA/, 'CF'], [/MOSTRADOR/, 'MOSTRADOR'], [/GONDOLA|GÓNDOLA|MOBILIARIO/, 'GONDOLAS']];
  function seccionDe(txt) { const t = deacc(String(txt || '').toUpperCase()); for (const [re, g] of SECCIONES) if (re.test(t)) return g; return 'TODAS'; }
  function nombreElemento(h, grupo) {
    let n = deacc(String(h).toUpperCase()).replace(/\s+/g, ' ').trim();
    let pos2 = false;
    if (/\(SUP\/INF\)/.test(n)) { pos2 = true; n = n.replace(/\(SUP\/INF\)E?/, ' '); }
    n = n.replace(/CENEFA EXT GD ?1\b/, 'CENEFA EXT GDE (CERVEZA)').replace(/CENEFA EXT GD ?2\b/, 'CENEFA EXT GDE (ABARROTES)');
    n = n.replace(/\)\d+$/, ')')                    // "(EXT4)2"
      .replace(/(\d)R\b/g, '$1')                    // "POSTER EXT 1R"
      .replace(/\b(FN|V|C)$/, '')                   // "MOD PARED 1 FN", "BANNER EXT V"
      .replace(/([A-Z])(\d)/g, '$1 $2')            // "EXT1" -> "EXT 1"
      .replace(/\s+/g, ' ').trim();
    return { n, pos2 };
  }
  function parseConsolidado(rows, src) {
    const up = r => (r || []).map(x => x == null ? null : String(x).trim().toUpperCase());
    let hr = -1;
    for (let i = 0; i < Math.min(rows.length, 8); i++) { const u = up(rows[i]); if (u.includes('ID') && u.includes('ZONA')) { hr = i; break; } }
    if (hr < 0) throw new Error('No encontré los encabezados ID y ZONA en la hoja');
    const H = up(rows[hr]), secRow = rows[0] || [], matRow = hr >= 2 ? rows[hr - 1] : [];
    const col = n => H.indexOf(n);
    const C = { id: col('ID'), n: col('NOMBRE DE TIENDA'), z: col('ZONA'), sz: col('SUBZONA'), s: col('SEGMENTO'), e: col('EMBOTELLADORA'), f: col('FORMATO'), o: col('ORIGEN'), a: col('VENTA ALCOHOL'), ex: col('EXTERIOR'), in: col('INTERIOR') };
    let cur = null; const secAt = [];
    for (let i = 0; i < H.length; i++) { if (secRow[i]) cur = String(secRow[i]); secAt[i] = cur; }
    const els = [];
    const esCant = h => h && /^(CANT|KIT)|\bCANT\b/.test(h);
    for (let i = Math.max(C.a, C.o, C.in) + 1; i < H.length; i++) {
      const h = H[i];
      if (!h || esCant(h) || /^TOTAL/.test(h) || /ESPACIO/.test(h)) continue;
      const qs = []; let j = i + 1;
      while (j < H.length && esCant(H[j]) && qs.length < 2) qs.push(j++);
      if (!qs.length) continue;
      const g = /\(FN\)/i.test(rows[hr][i]) ? 'FN' : seccionDe(secAt[i]);
      const { n, pos2 } = nombreElemento(rows[hr][i], g);
      const matTxt = matRow[i] && !/MATERIAL DE/i.test(matRow[i]) ? String(matRow[i]).trim() : '';
      els.push({ c: i, q: qs, n, orig: String(rows[hr][i]).trim(), g, sec: g, matTxt, pos2: pos2 && qs.length === 2 });
      i = j - 1;
    }
    const med = v => { if (v == null || typeof v === 'number') return null; v = String(v).trim().toUpperCase().replace(/\s/g, ''); return /^\d+(\.\d+)?X\d+(\.\d+)?$/.test(v) ? v : null; };
    const num = v => typeof v === 'number' ? Math.round(v) : (/^\d+$/.test(String(v || '').trim()) ? +v : 0);
    const tiendas = [];
    for (const r of rows.slice(hr + 1)) {
      if (typeof r[C.id] !== 'number' || !r[C.z]) continue;
      const el = {};
      els.forEach((e, k) => {
        const m = med(r[e.c]); if (!m) return;
        const q = e.q.map(c => num(r[c]));
        if (q.some(x => x > 0)) el[k] = e.pos2 ? [m, q[0], q[1]] : [m, q[0]];
      });
      const o = String(r[C.o] || '').toUpperCase(), seg = String(r[C.s] || '').trim();
      tiendas.push({
        id: r[C.id], n: String(r[C.n] || '').trim(), z: String(r[C.z]).trim().toUpperCase(), sz: String(C.sz >= 0 ? r[C.sz] || '' : '').trim().toUpperCase(),
        s: seg.charAt(0).toUpperCase() + seg.slice(1).toLowerCase(), e: String(r[C.e] || '').trim(), f: String(r[C.f] || '').trim(),
        o: ['FN', 'REMODELADAS', 'ROJO'].filter(t => o.includes(t)), sva: String(r[C.a] || '').trim().toUpperCase() === 'SVA', el,
        ...(C.ex >= 0 && r[C.ex] ? { ext: String(r[C.ex]).trim(), int: String(r[C.in] || '').trim() } : {})
      });
    }
    if (!tiendas.length) throw new Error('No encontré tiendas en la hoja');
    els.forEach(e => { delete e.c; delete e.q; });
    return { src: src || 'consolidado', elementos: els, tiendas };
  }

  root.Motor = { qty, parseConsolidado, ZONAS, EMB, SEGS, PREF, TIPOS, prepElementos, parseNombre, calcular, matchElemento, tokens, scopeTokens, parseIds, especificidad, familia, normMed, material, gruposPermitidos };
})(typeof window !== 'undefined' ? window : globalThis);
