/**
 * GYM TRACKER — Análisis de progreso, peso sugerido, descarga y series por músculo.
 *
 * Funciones puras: no tocan la pantalla ni la red, y "hoy" siempre llega como parámetro (dd/MM/yyyy).
 * Todo se calcula desde el Historial, así que corregir un registro corrige también el resultado.
 * Se prueban con: node pagina/prueba-analisis.js
 */
(function (raiz) {
  'use strict';

  /* Puntos de partida calibrados con datos reales; no son verdades científicas. */
  const U = {
    REPS_MAX_FORMULA: 15,      // con más reps, la fórmula de 1RM pierde precisión
    SERIES_FUERZA: 3,          // la fuerza comparable usa las primeras 3 series de trabajo
    SERIE_TRABAJO: 0.85,       // para medir fuerza: series con al menos 85% del peso mayor del día
    SERIE_CUENTA: 0.7,         // para contar volumen por músculo: bajo 70% antes de la serie pesada = aproximación
    MARGEN: 1.5,               // % de cambio que se considera "igual"
    SALTO: 25,                 // % entre dos sesiones que hace dudar de la máquina o de cómo se anotó
    VENTANA: 6, VENTANA_MAX: 12, DIAS_VENTANA: 28, MIN_SESIONES: 3, MIN_ESTANCADO: 4,
    PENDIENTE: 0.5, CAMBIO: 3, // % por semana y % en total para hablar de tendencia
    DIAS_TENDENCIA: 21, DIAS_SIN_MARCA: 21, DIAS_RECIENTE: 45,
    PAUSA: 14,
    DIAS_DOLOR: 21,
    SUBIDA_GRANDE: 10, BAJA_SUGERIDA: 0.05,
    DESCARGA_DIAS: 7, DESCARGA_REBAJA: 0.10, DESCARGA_EJERCICIOS: 2, DESCARGA_ESPERA: 28, DESCARGA_MIN_DIAS_28: 6,
    SERIES_MIN: 10, SERIES_MAX: 20, SECUNDARIO: 0.5
  };

  /* ---------- Utilidades ---------- */
  const parseReps = s => (!s ? [] : String(s).split(/[\s,;\/-]+/).map(parseFloat).filter(n => !isNaN(n)));
  function parsePesos(v) {
    if (v === null || v === undefined || v === '') return [];
    let s = String(v).trim().replace(/kg|lbs?/gi, '');
    if ((s.match(/,/g) || []).length === 1 && /\d,\d/.test(s) && !/,\s/.test(s) && s.indexOf('.') === -1) s = s.replace(',', '.');
    return s.split(/[\s,;\/]+/).map(parseFloat).filter(n => !isNaN(n));
  }
  const parseRir = s => (s ? String(s).split(',').map(x => (x.trim() === '' || isNaN(+x) ? null : +x)) : []);
  const dia = f => { const p = String(f).split('/'); return Math.round(Date.UTC(+p[2], +p[1] - 1, +p[0]) / 864e5); };
  const aFecha = d => { const x = new Date(d * 864e5), z = n => String(n).padStart(2, '0'); return z(x.getUTCDate()) + '/' + z(x.getUTCMonth() + 1) + '/' + x.getUTCFullYear(); };
  const lunes = d => d - ((d + 3) % 7);
  const prom = a => a.reduce((x, y) => x + y, 0) / a.length;
  const mediana = a => { const s = a.slice().sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
  const nf = (n, d = 1) => Number(n || 0).toLocaleString('es-CL', { maximumFractionDigits: d });
  const signo = x => (x > 0 ? '+' : '') + nf(x) + '%';
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
  const corta = f => { const p = f.split('/'); return +p[0] + ' ' + MES[+p[1] - 1]; };
  const plural = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);
  const DOLOR = /dolor|molest|tir[oó]n|\btiro\b|lesi[oó]n|pinchaz|puntada/i, NEGADO = /\b(sin|no|ni|ning[uú]n|ninguna|nada de)\s+(\S+\s+){0,2}?(dolor|molest|tir[oó]n|lesi[oó]n)\S*/gi;
  const hayDolor = t => DOLOR.test(String(t || '').replace(NEGADO, ''));
  const ASISTIDO = /asistid/i, uReps = e => (/plancha|isom[eé]tric/i.test(e) ? 'segundos' : 'reps');

  /* ---------- Series y sesiones ---------- */
  function series(r) {
    const R = parseReps(r.reps), P = parsePesos(r.peso), I = parseRir(r.rir), conRir = I.length === R.length;
    return R.map((x, i) => ({ r: x, p: P.length ? (P[i] !== undefined ? P[i] : P[P.length - 1]) : 0, rir: conRir ? I[i] : null }));
  }
  const fuerzaSerie = s => (s.p <= 0 ? s.r : s.r <= 1 ? s.p : s.p * (1 + Math.min(s.r, U.REPS_MAX_FORMULA) / 30));
  const fuerza = (trabajo, k) => prom(trabajo.slice(0, k || U.SERIES_FUERZA).map(fuerzaSerie));
  const maxPeso = l => Math.max.apply(null, l.map(s => s.p));

  /** Orden de los ejercicios de cada día. Si se anotaron de golpe (o después), el orden no es confiable. */
  function ordenDias(regs) {
    const g = {};
    regs.forEach(r => (g[r.fecha] = g[r.fecha] || []).push(r));
    Object.keys(g).forEach(f => {
      const l = g[f].sort((a, b) => (a.fila || 0) - (b.fila || 0));
      const m = l.map(r => { const p = String(r.hora || '').split(':'); return +p[0] * 60 + +p[1]; });
      const dur = Math.max.apply(null, m) - Math.min.apply(null, m);
      g[f] = { regs: l, confiable: l.length === 1 || (!isNaN(dur) && dur / (l.length - 1) >= 4) };
    });
    return g;
  }

  /** Una sesión por día: si el ejercicio se anotó dos veces el mismo día, se suman sus series. */
  function sesiones(regs, ejercicio, op) {
    op = op || {};
    const dias = op.dias || ordenDias(regs), out = [];
    Object.keys(dias).forEach(f => {
      const mios = dias[f].regs.filter(r => r.ejercicio === ejercicio);
      if (!mios.length) return;
      const todas = mios.reduce((a, r) => a.concat(series(r)), []);
      if (!todas.length) return;
      const mx = maxPeso(todas), trabajo = todas.filter(s => s.p >= mx * U.SERIE_TRABAJO);
      const nombres = dias[f].regs.map(r => r.ejercicio).filter((x, i, a) => a.indexOf(x) === i), pos = nombres.indexOf(ejercicio);
      let previa = null;
      if (dias[f].confiable) {
        const yo = musculosDe(ejercicio, mios[0].musculo, op.ajustes).p;
        previa = 0;
        dias[f].regs.forEach(r => {
          if (nombres.indexOf(r.ejercicio) >= pos) return;
          const m = musculosDe(r.ejercicio, r.musculo, op.ajustes);
          if (m.p.concat(m.s).some(x => yo.indexOf(x) >= 0)) previa += parseReps(r.reps).length;
        });
      }
      out.push({
        fecha: f, d: dia(f), todas, trabajo, max: mx, n: todas.length,
        vol: Math.round(todas.reduce((a, s) => a + s.r * s.p, 0) * 10) / 10, reps: todas.reduce((a, s) => a + s.r, 0),
        textoReps: mios.map(r => r.reps).join(' + '), textoPeso: mios.map(r => String(r.peso)).filter((x, i, a) => a.indexOf(x) === i).join(' + '),
        fuerza: fuerza(trabajo), pos: dias[f].confiable ? pos + 1 : null, previa,
        notas: mios.map(r => r.notas).filter(Boolean).join(' · '), descarga: enDescarga(op.ajustes, f)
      });
    });
    out.sort((a, b) => a.d - b.d);
    out.forEach((x, i) => {
      const antes = out.slice(0, i);
      const nueva = i ? x.trabajo.filter(s => !antes.some(y => y.todas.some(b => b.p >= s.p && b.r >= s.r))) : [];
      x.marca = nueva.length ? nueva.sort((a, b) => fuerzaSerie(b) - fuerzaSerie(a))[0] : null;
      if (i) {
        const y = antes[i - 1], k = Math.min(U.SERIES_FUERZA, x.trabajo.length, y.trabajo.length);
        x.cambio = (fuerza(x.trabajo, k) / fuerza(y.trabajo, k) - 1) * 100;
        x.brusco = !(x.max === 0 && y.max === 0) && Math.abs(x.cambio) > U.SALTO && !x.descarga && !y.descarga;
        x.salto = x.brusco && !antes.slice(0, -1).some(z => mismoPeso(z, x));
      }
    });
    return out;
  }

  const mismoPeso = (a, b) => (b.max === 0 ? a.max === 0 : Math.abs(a.max / b.max - 1) <= 0.03);
  /** Sesiones comparables con la última: un cambio brusco abre otra referencia, y al volver a un peso conocido se retoma la anterior. */
  function comparables(ses) {
    const grupos = []; let act = null;
    ses.forEach(x => {
      if (!act || x.brusco) { act = (act && grupos.slice().reverse().find(g => g.some(z => mismoPeso(z, x)))) || null; if (!act) grupos.push(act = []); }
      act.push(x);
    });
    return act || [];
  }

  /** Últimas 6 sesiones, o más si hacen falta para cubrir 4 semanas (ejercicios que se hacen 2 veces por semana). */
  function ventana(l) {
    let i = Math.max(0, l.length - U.VENTANA);
    while (i > 0 && l.length - i < U.VENTANA_MAX && l[l.length - 1].d - l[i].d < U.DIAS_VENTANA) i--;
    return l.slice(i);
  }

  /* ---------- ¿Cómo me fue hoy? ---------- */
  const punto = x => ({ fecha: x.fecha, series: x.n, reps: x.textoReps, peso: x.textoPeso, vol: x.vol, max: x.max });
  const kg = p => (p > 0 ? nf(p, 2) + ' kg' : 'peso corporal');

  /** Diferencias de contexto que pueden explicar un cambio. Nunca se corrigen los números. */
  function contexto(hoy, antes, op, previa) {
    const l = [], cardio = f => ((op && op.cardio) || []).some(c => c.fecha === f);
    if (hoy.pos && antes.pos && Math.abs(hoy.pos - antes.pos) >= 2) l.push(`esta vez fue tu ${hoy.pos}.º ejercicio y la anterior, el ${antes.pos}.º`);
    else if (hoy.previa !== null && antes.previa !== null && Math.abs(hoy.previa - antes.previa) >= 4) l.push(hoy.previa > antes.previa ? `llegaste con ${hoy.previa} series previas de esos músculos (la vez anterior, ${antes.previa})` : `llegaste más descansado: ${hoy.previa} series previas en vez de ${antes.previa}`);
    if (hoy.d - previa.d > U.PAUSA) l.push(`pasaron ${hoy.d - previa.d} días desde la última vez`);
    if (cardio(hoy.fecha) && !cardio(antes.fecha)) l.push('ese día también hiciste cardio');
    return l;
  }

  function comparar(regs, ejercicio, fecha, op) {
    const ses = sesiones(regs, ejercicio, op), i = ses.findIndex(x => x.fecha === fecha), hoy = ses[i];
    if (!hoy) return null;
    if (!i) return { tipo: 'new', titulo: '¡Primer registro!', big: 'Nuevo', corto: 'Nuevo', texto: 'Desde ahora podrás ver tu progreso en este ejercicio.', causa: '' };
    const mias = comparables(ses.slice(0, i + 1)).slice(0, -1), brusco = !mias.length;     // solo sesiones con la misma referencia
    const refs = brusco ? ses.slice(0, i) : hoy.brusco ? mias.filter(x => mismoPeso(x, hoy)) : mias;    // al volver a un peso conocido, contra ese peso
    const antes = (hoy.descarga ? null : refs.filter(x => !x.descarga).pop()) || refs[refs.length - 1], k = Math.min(U.SERIES_FUERZA, hoy.trabajo.length, antes.trabajo.length);
    const c = (fuerza(hoy.trabajo, k) / fuerza(antes.trabajo, k) - 1) * 100, corporal = hoy.max === 0 && antes.max === 0;
    const rs = uReps(ejercicio), que = corporal ? rs + ' por serie' : 'fuerza estimada';
    const rirProm = s => { const l = s.trabajo.slice(0, k).map(x => x.rir); return l.length && l.every(x => x !== null) ? prom(l) : null; };
    const r1 = rirProm(hoy), r0 = rirProm(antes), masReserva = r1 !== null && r0 !== null && r1 - r0 >= 0.9;
    const base = { pct: c, big: Math.abs(c) < U.MARGEN && (hoy.marca || masReserva) ? '🏅' : signo(c), filas: [Object.assign({ etiqueta: corta(antes.fecha) }, punto(antes)), punto(hoy)], fechaAnterior: antes.fecha };
    const ctx = contexto(hoy, antes, op, ses[i - 1]), frases = [];
    if (hoy.max !== antes.max) frases.push(`${hoy.max > antes.max ? 'Subiste' : 'Bajaste'} de ${kg(antes.max)} a ${kg(hoy.max)}`);
    if (hoy.n !== antes.n) frases.push(`Hiciste ${plural(hoy.n, 'serie', 'series')} en vez de ${antes.n}`);
    const volMenos = !corporal && hoy.vol < antes.vol * 0.98;
    let tipo, titulo, extra = '';

    if (hoy.descarga) { tipo = 'eq'; titulo = 'Semana de descarga'; extra = 'Hoy tocaba ir más liviano: no cuenta para tu tendencia.'; }
    else if (ASISTIDO.test(ejercicio)) { tipo = 'eq'; titulo = 'Registrado'; extra = 'En los ejercicios asistidos, más peso es más ayuda: no calculo avance.'; }
    else if (brusco) { tipo = 'eq'; titulo = 'Cambio muy grande'; extra = 'Puede ser otra máquina o una forma distinta de anotar. No lo cuento como avance ni retroceso.'; }
    else if (c >= U.MARGEN || (hoy.marca && c > -U.MARGEN)) {
      tipo = 'up'; titulo = '¡Avanzaste!';
      if (volMenos && c > 0) extra = `Moviste menos volumen, pero tu ${que} subió ${nf(c)}%.`;
      else if (hoy.marca) extra = `Marca nueva: ${plural(hoy.marca.r, 'rep', 'reps')} con ${kg(hoy.marca.p)}.`;
    } else if (c <= -U.MARGEN && hoy.marca) { tipo = 'eq'; titulo = 'Marca nueva, con menos en el resto'; extra = `${plural(hoy.marca.r, 'rep', 'reps')} con ${kg(hoy.marca.p)} es lo mejor que has hecho en esa combinación.`; }
    else if (c <= -U.MARGEN) { tipo = 'down'; titulo = 'Un poco menos que la última vez'; extra = 'Un día así es normal; importa la tendencia.'; }
    else if (masReserva) { tipo = 'up'; titulo = '¡Avanzaste!'; extra = 'Lo mismo, pero con más reps en reserva.'; }
    else { tipo = 'eq'; titulo = 'Te mantuviste'; if (hoy.n < antes.n) extra = 'Bajó el volumen por hacer menos series, no por perder fuerza.'; }
    if (ctx.length && tipo !== 'up') extra += (extra ? ' ' : '') + 'Coincide con que ' + ctx.join(' y ') + '.';
    else if (ctx.length) extra += (extra ? ' ' : '') + 'Contexto: ' + ctx.join(' y ') + '.';
    if (!brusco && antes !== ses[i - 1] && !ses[i - 1].descarga) extra = `Comparo con el ${corta(antes.fecha)}, la última vez con pesos parecidos. ` + extra;
    const u = corporal ? rs : 'kg', U1 = corporal ? (rs === 'reps' ? 'Reps' : 'Segundos') + ' por serie' : 'Fuerza estimada';
    return Object.assign(base, {
      tipo, titulo, causa: [frases.join('. '), extra].filter(Boolean).join('. ').replace(/\.\./g, '.'),
      texto: `${U1}: ${nf(fuerza(antes.trabajo, k))} → ${nf(fuerza(hoy.trabajo, k))} ${u} (${signo(c)}) vs ${corta(antes.fecha)}`,
      corto: tipo === 'eq' ? titulo : `${signo(c)} ${corporal ? rs : 'fuerza'}`
    });
  }

  /* ---------- ¿Cómo voy? ---------- */
  const ESTADOS = {
    retrocede: { icono: '🔴', nombre: 'Retrocediendo', clase: 'down' }, estancado: { icono: '🟡', nombre: 'Estancado', clase: 'warn' },
    avanza: { icono: '🟢', nombre: 'Avanzando', clase: 'up' }, consolida: { icono: '🔵', nombre: 'Consolidando', clase: 'eq' },
    estable: { icono: '⚪', nombre: 'Estable', clase: '' }, pocas: { icono: '⚫', nombre: 'Pocas sesiones recientes', clase: '' },
    sin: { icono: '⚫', nombre: 'Sin datos suficientes', clase: '' }, inactivo: { icono: '⚫', nombre: 'Sin hacerlo hace tiempo', clase: '' }
  };

  function estado(regs, ejercicio, hoy, op) {
    const lim = dia(hoy), todas = sesiones(regs, ejercicio, op).filter(x => x.d <= lim), ses = todas.filter(x => !x.descarga);
    const r = (id, razon, x) => Object.assign({ id, ejercicio, confianza: '', razon, accion: '', ses: todas }, ESTADOS[id], x || {});
    if (!ses.length) return r('sin', 'Aún no hay registros.');
    if (ASISTIDO.test(ejercicio)) return r('sin', 'En los ejercicios asistidos, más peso es más ayuda: revisa sus sesiones.');
    const L = ses[ses.length - 1];
    if (lim - L.d > U.DIAS_RECIENTE) return r('inactivo', `La última vez fue el ${corta(L.fecha)}.`);
    const mias = comparables(ses), w = ventana(mias), n = w.length, otra = mias[0] !== ses[0];
    if (n < U.MIN_SESIONES) return r('sin', otra ? `El peso cambió mucho el ${corta(mias[0].fecha)} (¿otra máquina?). Comparo desde ahí y llevas ${plural(n, 'sesión', 'sesiones')}.` : `Llevas ${plural(n, 'sesión', 'sesiones')}; con ${U.MIN_SESIONES} ya puedo ver una tendencia.`);
    if (w.filter(x => L.d - x.d <= U.DIAS_RECIENTE).length < U.MIN_SESIONES) return r('pocas', `Lo has hecho poco en las últimas ${Math.round(U.DIAS_RECIENTE / 7)} semanas. Falta frecuencia para saber si avanzas.`);

    const k = Math.min.apply(null, [U.SERIES_FUERZA].concat(w.map(x => x.trabajo.length))), v = w.map(x => fuerza(x.trabajo, k)), pend = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) pend.push((v[j] - v[i]) / ((w[j].d - w[i].d) / 7));
    const p = mediana(pend) / mediana(v) * 100, dias = L.d - w[0].d, total = p * dias / 7, ult = v[n - 1];
    const nivel = mediana(v.slice(0, -2)), dosBajo = v.slice(-2).every(x => x < nivel * 0.98);
    const conMarca = mias.slice(otra ? 1 : 0).filter(x => x.marca), ultMarca = conMarca[conMarca.length - 1];
    const sinMarca = L.d - (ultMarca ? ultMarca.d : mias[0].d), marca = ultMarca && sinMarca <= U.DIAS_SIN_MARCA;
    let iS = -1; w.forEach((x, i) => { if (i && i >= n - 3 && x.max > maxPeso(w.slice(0, i).map(y => ({ p: y.max })))) iS = i; });
    const corto = dias < U.DIAS_TENDENCIA, corporal = w.every(x => x.max === 0), u = corporal ? ` ${uReps(ejercicio)} por serie` : ' kg', nom = corporal ? (uReps(ejercicio) === 'reps' ? 'Reps' : 'Segundos') : 'Fuerza estimada';
    const conPos = w.filter(x => x.pos), posOk = conPos.length >= n * 0.7 && Math.max.apply(null, conPos.map(x => x.pos)) - Math.min.apply(null, conPos.map(x => x.pos)) <= 1;

    let id;
    if (!corto && p < -U.PENDIENTE && total < -U.CAMBIO && dosBajo) id = 'retrocede';
    else if (!corto && p > U.PENDIENTE && total > U.CAMBIO) id = 'avanza';
    else if (iS > 0 && ult >= nivel * 0.93 && !(marca && ult > nivel * 1.02)) id = 'consolida';
    else if (marca && p > -U.PENDIENTE && ult >= nivel * 0.98) id = 'avanza';
    else if (!corto && n >= U.MIN_ESTANCADO && sinMarca >= U.DIAS_SIN_MARCA) id = 'estancado';
    else id = 'estable';
    // Si la última sesión ya mejoró, se espera a la siguiente antes de avisar
    const repunta = (id === 'retrocede' || id === 'estancado') && (ult / v[n - 2] - 1) * 100 >= U.MARGEN;
    if (repunta) id = 'estable';

    let pts = (n >= 5) + (dias >= 28) + (posOk ? 1 : 0) + ((id === 'avanza' || id === 'retrocede') ? (Math.abs(total) >= 5) : id === 'estancado' ? (Math.abs(total) < 3) : 0);
    if (corto) pts = Math.min(pts, 1);
    const confianza = pts >= 4 ? 'alta' : pts >= 2 ? 'media' : 'baja';

    const medios = `${nf(mediana(v.slice(0, Math.floor(n / 2))))} → ${nf(mediana(v.slice(-Math.floor(n / 2))))}${u}`;
    let razon = '', accion = '';
    if (id === 'avanza') {
      razon = total > U.CAMBIO && !corto ? `${nom}: ${medios} en ${Math.round(dias / 7)} semanas.` : `Marca nueva el ${corta(ultMarca.fecha)}: ${plural(ultMarca.marca.r, 'rep', 'reps')} con ${kg(ultMarca.marca.p)}.`;
      const previo = mias.slice(0, -n).map(x => fuerza(x.trabajo, k));
      if (previo.length && Math.max.apply(null, previo) > v[0] * 1.05) razon += ` Tu mejor nivel antes de eso fue ${nf(Math.max.apply(null, previo))}; ahora estás en ${nf(ult)}.`;
    } else if (id === 'consolida') razon = `Subiste a ${kg(w[iS].max)} el ${corta(w[iS].fecha)} y estás recuperando reps. Es lo normal.`;
    else if (repunta) razon = `Venías sin avanzar, pero la última sesión mejoró ${nf((ult / v[n - 2] - 1) * 100)}%. La próxima dirá si se mantiene.`;
    else if (id === 'estable') razon = corto ? 'Sin cambios claros; todavía es pronto para hablar de tendencia.' : `Sin cambios claros: ${medios}.`;
    else {
      razon = id === 'retrocede' ? `${nom}: ${medios} en ${Math.round(dias / 7)} semanas.` : `${sinMarca} días sin una marca nueva y la fuerza sigue pareja (${medios}).`;
      const huecos = w.slice(1).map((x, i) => x.d - w[i].d), tarde = conPos.length >= 4 && prom(conPos.slice(-2).map(x => x.pos)) - prom(conPos.slice(0, -2).map(x => x.pos)) >= 1.5;
      const rir = w.slice(-2).reduce((a, x) => a.concat(x.trabajo.map(s => s.rir)), []).filter(x => x !== null);
      if (Math.max.apply(null, huecos) > U.PAUSA) accion = `Hubo una pausa de ${Math.max.apply(null, huecos)} días. Primero hazlo cada semana y luego sube.`;
      else if (tarde) accion = 'Últimamente lo haces más tarde en la sesión. Prueba ponerlo antes un par de semanas.';
      else if (rir.length >= 3 && prom(rir) >= 3) accion = 'Te están sobrando 3 o más reps por serie. Acércate más al objetivo de RIR de tu rutina.';
      else accion = id === 'retrocede' ? 'Baja cerca de 5% y recupera las reps antes de volver a subir.' : 'Busca 1 rep más en una sola serie; si no sale en 2 sesiones, prueba una alternativa.';
    }
    const pc = cambioPeso(op && op.mediciones, w[0].d, L.d);
    if (pc <= -1.5 && id !== 'retrocede') razon += ` Además, tu peso corporal bajó ${nf(-pc)}%: mantener la fuerza así es un buen resultado.`;
    else if (pc <= -1.5) razon += ` Coincide con que tu peso corporal bajó ${nf(-pc)}%.`;
    const dolor = dolorReciente(ses, lim);
    if (dolor) accion = `Anotaste una molestia (“${dolor.slice(0, 70)}”). No subas peso; si se repite, consulta a un profesional.`;
    return r(id, razon, { accion, confianza, pendiente: p, total, dias, n });
  }
  /** % de cambio del peso corporal entre dos días (mediciones a menos de 14 días de cada extremo). */
  function cambioPeso(med, d0, d1) {
    const cerca = d => (med || []).filter(m => +m.peso > 0 && Math.abs(dia(m.fecha) - d) <= 14).sort((a, b) => Math.abs(dia(a.fecha) - d) - Math.abs(dia(b.fecha) - d))[0], a = cerca(d0), b = cerca(d1);
    return a && b && dia(b.fecha) - dia(a.fecha) >= 14 ? (b.peso / a.peso - 1) * 100 : 0;
  }
  function dolorReciente(ses, lim) { const x = ses.slice(-2).reverse().find(s => lim - s.d <= U.DIAS_DOLOR && hayDolor(s.notas)); return x ? x.notas : ''; }

  /** Todos los ejercicios con su estado; primero lo que necesita atención. */
  function resumen(regs, hoy, op) {
    op = Object.assign({}, op, { dias: ordenDias(regs) });
    const peso = ['retrocede', 'estancado', 'avanza', 'consolida', 'estable', 'pocas', 'sin', 'inactivo'];
    const lista = regs.map(r => r.ejercicio).filter((x, i, a) => a.indexOf(x) === i).map(e => estado(regs, e, hoy, op))
      .sort((a, b) => peso.indexOf(a.id) - peso.indexOf(b.id) || b.ses.length - a.ses.length);
    const cuenta = {}; lista.forEach(x => { cuenta[x.id] = (cuenta[x.id] || 0) + 1; });
    return { lista, cuenta };
  }

  /* ---------- Descarga ---------- */
  const deTipo = (aj, t) => (aj || []).filter(a => a.tipo === t);
  function enDescarga(aj, fecha) { const d = dia(fecha); return deTipo(aj, 'Descarga').some(a => d >= dia(a.ref) && d <= dia(a.valor)); }
  function descarga(regs, res, aj, hoy) {
    const h = dia(hoy), act = deTipo(aj, 'Descarga').find(a => h >= dia(a.ref) && h <= dia(a.valor));
    if (act) return { tipo: 'activa', inicio: act.ref, fin: act.valor, quedan: dia(act.valor) - h + 1 };
    if (deTipo(aj, 'Descarga pospuesta').some(a => dia(a.valor) >= h)) return null;
    if (deTipo(aj, 'Descarga').some(a => h > dia(a.valor) && h - dia(a.valor) <= U.DESCARGA_ESPERA)) return null;
    const malos = res.lista.filter(x => (x.id === 'estancado' || x.id === 'retrocede') && x.confianza !== 'baja');
    if (malos.length < U.DESCARGA_EJERCICIOS) return null;
    const dias = regs.map(r => r.fecha).filter((f, i, a) => a.indexOf(f) === i && h - dia(f) < 28 && dia(f) <= h).length;
    return { tipo: dias < U.DESCARGA_MIN_DIAS_28 ? 'constancia' : 'aviso', ejercicios: malos.map(x => x.ejercicio), dias, inicio: hoy, fin: aFecha(h + U.DESCARGA_DIAS - 1) };
  }

  /* ---------- Peso sugerido ---------- */
  const AISLAMIENTO = /elevaci|curl|extensi|pec deck|butterfly|cruce|apertura|face pull|p[aá]jaro|vuelos|patada|aducci|abducci|pullover|crunch/i;
  function rangoReps(t) { const n = String(t || '').match(/\d+/g); return n ? [+n[0], +(n[1] || n[0])] : null; }
  const redondear = x => Math.round(x * 2) / 2;
  /** Pesos distintos ya usados (juntando los casi iguales: 36 y 36,3 son el mismo disco). */
  function pesosUsados(ses) {
    const out = [];
    ses.reduce((a, x) => a.concat(x.trabajo.map(s => s.p)), []).filter(p => p > 0).sort((a, b) => a - b).forEach(p => { if (!out.length || p / out[out.length - 1] > 1.035) out.push(p); });
    return out;
  }
  function saltoDe(ses, ejercicio, base, aj) {
    const fijo = deTipo(aj, 'Salto de peso').find(a => a.ref === ejercicio);
    if (fijo && +fijo.valor > 0) return { sig: base + +fijo.valor, salto: +fijo.valor, origen: 'fijo' };
    const l = pesosUsados(ses), sobre = l.find(p => p / base > 1.035), bajo = l.filter(p => base / p > 1.035).pop();
    if (sobre && sobre / base <= 1.2) return { sig: sobre, salto: sobre - base, origen: 'usado' };
    if (bajo && base / bajo <= 1.2) return { sig: redondear(base + base - bajo), salto: base - bajo, origen: 'usado' };
    const s = AISLAMIENTO.test(ejercicio) ? 1 : 2.5;
    return { sig: base + s, salto: s, origen: 'general' };
  }

  /** meta = ítem de la rutina ({ reps, series }) · posHoy = en qué lugar de la sesión va hoy (o null) */
  function sugerir(regs, ejercicio, meta, hoy, op) {
    op = op || {};
    const lim = dia(hoy), todas = sesiones(regs, ejercicio, op).filter(x => x.d < lim && !x.descarga);
    if (!todas.length || ASISTIDO.test(ejercicio)) return null;
    const ses = comparables(todas), L = ses[ses.length - 1], rutina = rangoReps(meta && meta.reps), rango = rutina || [8, 12], lo = rango[0], hi = rango[1];
    const nSer = parseInt(meta && meta.series, 10) || L.n, txt = lo === hi ? String(lo) : lo + '-' + hi, segundos = uReps(ejercicio) === 'segundos' ? ' s' : ' reps';
    const rirMeta = String((meta && meta.rir) || '').match(/\d+/);
    const ok = (tipo, peso, objetivo, motivo, aviso) => ({ tipo, peso: Math.round(peso * 100) / 100, objetivo, motivo: (rutina ? '' : 'Sin rango en tu rutina: uso 8-12. ') + motivo, aviso: aviso || '', rango: txt, segundos, rir: rirMeta ? String(meta.rir).trim() : '' });
    const cabe = x => { const m = prom(x.trabajo.map(s => s.r)); return m >= lo - 2 && m <= hi + 3; };
    const ref = ses.slice().reverse().find(x => cabe(x) && L.d - x.d <= 60);
    const mas1 = l => { const i = l.findIndex(r => r < hi); return l.map((r, j) => Math.min(hi, j === i ? r + 1 : r)).slice(0, nSer).join(', '); };
    const descargaActiva = enDescarga(op.ajustes, hoy);

    if (!ref) {
      if (L.max === 0) return ok('mantiene', 0, txt, `La última vez hiciste ${L.textoReps}. Busca el rango de tu rutina.`);
      const est = redondear(L.fuerza / (1 + Math.min(Math.round((lo + hi) / 2), U.REPS_MAX_FORMULA) / 30) * (descargaActiva ? 1 - U.DESCARGA_REBAJA : 1));
      return ok(descargaActiva ? 'descarga' : 'estima', est, txt, 'Es una estimación: no lo has hecho hace poco en este rango. Ajústalo en la primera serie.');
    }
    const base = ref.max, mejores = ref.trabajo.slice(0, nSer), reps = mejores.map(s => s.r), hizo = `La última vez${ref === L ? '' : ' en este rango'} hiciste ${ref.trabajo.map(s => s.r).join(', ')}${base > 0 ? ' con ' + kg(base) : ''}`;
    if (descargaActiva) return base > 0 ? ok('descarga', redondear(base * (1 - U.DESCARGA_REBAJA)), txt, 'Semana de descarga: cerca de 10% menos y sin llegar al límite.') : ok('descarga', 0, txt, 'Semana de descarga: quédate 2 o 3 reps antes del límite.');
    if (lim - L.d > U.DIAS_RECIENTE && base > 0) return ok('retoma', redondear(base * (1 - U.DESCARGA_REBAJA)), txt, `Llevas ${lim - L.d} días sin hacerlo (${reps.join(', ')} con ${kg(base)}): parte cerca de 10% más liviano y ajusta.`);
    const bloqueo = dolorReciente(ses, lim) ? 'Anotaste una molestia hace poco: hoy no subas.'
      : lim - L.d > U.PAUSA ? `Llevas ${lim - L.d} días sin hacerlo: retoma con el mismo peso.`
        : op.posHoy && ref.pos && op.posHoy - ref.pos >= 2 ? `Hoy va más tarde que la última vez (${op.posHoy}.º en vez de ${ref.pos}.º): mantén el peso.` : '';
    const lleno = reps.length >= Math.min(nSer, 3) && reps.every(r => r >= hi);
    const rirs = mejores.map(s => s.rir).filter(x => x !== null), rirReal = rirs.length ? prom(rirs) : null;
    const i = ses.indexOf(ref), ant = ses.slice(0, i).reverse().find(x => x.max > 0 && Math.abs(x.max / base - 1) < 0.035);
    const corto = x => prom(x.trabajo.slice(0, 3).map(s => s.r)) < lo;
    if (base > 0 && ses.slice(i).every(corto) && ant && corto(ant)) {
      const menor = pesosUsados(ses).filter(p => p < base * 0.985 && p >= base * 0.9).pop();
      return ok('baja', menor || redondear(base * (1 - U.BAJA_SUGERIDA)), txt, `Dos sesiones bajo ${lo} reps con ${kg(base)}: baja un poco y vuelve a entrar en el rango.`);
    }
    if (lleno && base > 0) {
      if (bloqueo) return ok('mantiene', base, txt, `${hizo}. ${bloqueo}`);
      if (rirReal !== null && rirMeta && rirReal <= +rirMeta[0] - 1) return ok('mantiene', base, txt, `${hizo}, pero más cerca del límite que tu objetivo (RIR ${nf(rirReal)} en vez de ${rirMeta[0]}). Repite el peso con más margen y luego sube.`);
      const s = saltoDe(ses, ejercicio, base, op.ajustes), por = (s.sig / base - 1) * 100;
      return ok('sube', s.sig, txt, `${hizo}: completaste el rango, toca subir.`, por > U.SUBIDA_GRANDE ? `Es un salto de ${nf(por, 0)}%. Si no llegas a ${lo} reps, vuelve a ${kg(base)}.` : '');
    }
    if (lleno) return ok('mantiene', 0, reps.map(r => r + 1).slice(0, nSer).join(', '), `${hizo}. Ya pasaste el rango: suma reps o agrega lastre.`);
    const sobra = rirReal !== null && rirMeta && rirReal >= +rirMeta[0] + 2 ? `Te sobraban cerca de ${nf(rirReal, 0)} reps: puedes exigirte un poco más. ` : '';
    return ok('mantiene', base, mas1(reps), `${hizo}. ${bloqueo || sobra + (base > 0 ? `Busca llegar a ${hi} en todas antes de subir.` : `Busca llegar a ${hi} en todas.`)}`);
  }

  /* ---------- Músculos ---------- */
  const MUSCULOS = ['Pecho', 'Dorsales', 'Espalda media y trapecio', 'Lumbar', 'Hombro anterior', 'Hombro lateral', 'Hombro posterior', 'Bíceps', 'Tríceps', 'Core',
    'Cuádriceps', 'Isquiotibiales', 'Glúteos', 'Gemelos', 'Aductores', 'Abductores'];
  const C = { P: 'Pecho', D: 'Dorsales', E: 'Espalda media y trapecio', L: 'Lumbar', A: 'Hombro anterior', H: 'Hombro lateral', R: 'Hombro posterior', B: 'Bíceps', T: 'Tríceps', X: 'Core', Q: 'Cuádriceps', I: 'Isquiotibiales', G: 'Glúteos', M: 'Gemelos', U: 'Aductores', V: 'Abductores' };
  /** ejercicio → "principales|secundarios" */
  const MAPA = {
    'Press de Banca Plano (Barra)': 'P|AT', 'Press Inclinado (Barra)': 'P|AT', 'Press Declinado (Barra)': 'P|AT', 'Press Plano (Mancuernas)': 'P|AT', 'Press Inclinado (Mancuernas)': 'P|AT',
    'Aperturas con Mancuernas (Inclinado)': 'P|A', 'Pec Deck / Butterfly (Máquina)': 'P|A', 'Cruce de Poleas (arriba)': 'P|A', 'Cruce de Poleas (medio)': 'P|A', 'Cruce de Poleas (bajo)': 'P|A',
    'Press Convergente en Máquina (Chest Press)': 'P|AT', 'Press Convergente en Máquina Inclinado (Chest Press)': 'P|AT', 'Press plano máquina': 'P|AT', 'Fondos en Paralelas (Pecho)': 'P|TA',
    'Dominadas (Pull-ups)': 'D|BE', 'Jalón al Pecho (Agarre Abierto)': 'D|BE', 'Jalón al Pecho (Agarre Cerrado / V)': 'D|BE', 'Jalón al pecho (máquina)': 'D|BE', 'Jalón Unilateral en Máquina': 'D|BE', 'Jalón Unilateral en Polea': 'D|BE',
    'Remo con Barra (Pendlay)': 'ED|BRL', 'Remo con Mancuerna a una mano': 'DE|BR', 'Remo en Punta (T-Bar)': 'ED|BRL', 'Remo Gironda (Polea Baja)': 'ED|BR', 'Remo en Máquina Convergente': 'ED|BR', 'Remo pecho apoyado (máquina)': 'ED|BR',
    'Pullover en Polea Alta': 'D|T', 'Rack Pulls': 'LE|GI',
    'Sentadilla Libre (Barra)': 'Q|GUL', 'Sentadilla en Máquina Smith': 'Q|GU', 'Sentadilla Hack (Máquina)': 'Q|G', 'Belt Squat': 'Q|GU', 'Prensa de Piernas (Leg Press)': 'Q|GU', 'Sentadilla Búlgara (Mancuernas)': 'QG|U', 'Zancadas / Lunges (Mancuernas)': 'QG|I',
    'Extensiones de Cuádriceps (Máquina)': 'Q|', 'Curl de Isquiotibiales (Acostado)': 'I|', 'Curl de Isquiotibiales (Sentado)': 'I|', 'Peso Muerto Rumano (Barra/Mancuernas)': 'IG|L', 'Peso Muerto Convencional': 'IGL|QE',
    'Hip Thrust (Empuje de Cadera)': 'G|I', 'Puente de Glúteo (Máquina/Barra)': 'G|I', 'Patada de Glúteo en Polea': 'G|I', 'Patada de Glúteo en Máquina': 'G|I', 'Step-up al Cajón (Mancuernas)': 'QG|I',
    'Aducción de Cadera (Máquina)': 'U|', 'Abducción de Cadera (Máquina)': 'V|G', 'Elevación de Talones de Pie (Gemelos)': 'M|', 'Elevación de Talones Sentado (Gemelos)': 'M|',
    'Press Militar de Pie (Barra)': 'A|HT', 'Press de Hombros Sentado (Mancuernas)': 'A|HT', 'Press Arnold': 'A|HT', 'Elevaciones Laterales (Mancuernas)': 'H|', 'Elevaciones Laterales (Polea)': 'H|', 'Elevaciones Laterales en Máquina': 'H|',
    'Elevaciones Frontales (Disco/Mancuerna)': 'A|', 'Face Pull (Polea con Cuerda)': 'R|E', 'Pájaros / Vuelos Posteriores (Mancuernas)': 'R|E', 'Máquina de Vuelos Posteriores (Reverse Pec Deck)': 'R|E', 'Encogimientos de Trapecio (Shrugs)': 'E|',
    'Curl de Bíceps (Barra Z/Recta)': 'B|', 'Curl de Bíceps Alterno (Mancuernas)': 'B|', 'Curl Predicador (Máquina / Banco Scott)': 'B|', 'Curl Martillo (Mancuernas)': 'B|', 'Curl en Polea Baja': 'B|', 'Curl Araña (Spider Curl)': 'B|',
    'Extensión de Tríceps (Polea con Cuerda)': 'T|', 'Extensión de Tríceps (Polea con Barra Recta)': 'T|', 'Press Francés (Barra Z)': 'T|', 'Extensión de Tríceps tras nuca (Mancuerna/Polea)': 'T|', 'Fondos para Tríceps': 'T|PA', 'Patada de Tríceps (Mancuerna/Polea)': 'T|',
    'Rueda Abdominal (Ab Wheel)': 'X|', 'Elevación de Piernas Colgado': 'X|', 'Crunch en Polea Alta': 'X|', 'Press Pallof (Polea)': 'X|', 'Plancha Isométrica': 'X|', 'Máquina de Crunch Abdominal': 'X|', 'Extensiones Lumbares (Silla Romana)': 'L|GI'
  };
  const GRUPO = { Pecho: ['Pecho'], 'Bíceps': ['Bíceps'], 'Tríceps': ['Tríceps'], Core: ['Core'], 'Glúteos': ['Glúteos'] };
  const letras = s => s.split('').map(c => C[c]);
  /** Prioridad: lo que clasificaste tú (Ajustes) → mapa → grupo muscular del registro (por clasificar). */
  function musculosDe(ejercicio, grupo, aj) {
    const mio = deTipo(aj, 'Músculos').find(a => a.ref === ejercicio);
    if (mio) { const p = mio.valor.split('|').map(x => x.split(',').map(y => y.trim()).filter(y => MUSCULOS.indexOf(y) >= 0)); return { p: p[0] || [], s: p[1] || [], origen: 'tuyo' }; }
    if (Object.prototype.hasOwnProperty.call(MAPA, ejercicio)) { const p = MAPA[ejercicio].split('|'); return { p: letras(p[0]), s: letras(p[1]), origen: 'mapa' }; }
    return { p: GRUPO[grupo] || [], s: [], origen: 'grupo' };
  }
  /** Series que cuentan: se dejan fuera las de aproximación (livianas y antes de la más pesada). */
  function seriesQueCuentan(r) {
    const l = series(r); if (!l.length) return Number(r.series) || 0;
    const mx = maxPeso(l), i = l.findIndex(s => s.p === mx);
    return l.filter((s, j) => j >= i || s.p >= mx * U.SERIE_CUENTA).length;
  }
  /** periodo: 'actual' | 'anterior' | 'promedio' (las últimas 4 semanas completas) */
  function volumen(regs, hoy, periodo, op) {
    const l0 = lunes(dia(hoy)), des = periodo === 'actual' ? l0 : periodo === 'anterior' ? l0 - 7 : l0 - 28, has = periodo === 'actual' ? l0 + 7 : l0;
    const primero = regs.length ? Math.min.apply(null, regs.map(r => dia(r.fecha))) : l0;
    const semanas = periodo === 'promedio' ? Math.max(1, Math.min(4, Math.round((l0 - lunes(primero)) / 7))) : 1;
    const m = {}, sin = {}; MUSCULOS.forEach(x => { m[x] = { directas: 0, indirectas: 0, total: 0, ejercicios: {} }; });
    regs.forEach(r => {
      const d = dia(r.fecha); if (d < des || d >= has) return;
      const n = seriesQueCuentan(r) / semanas, q = musculosDe(r.ejercicio, r.musculo, op && op.ajustes);
      if (q.origen === 'grupo') sin[r.ejercicio] = (sin[r.ejercicio] || 0) + n;
      const suma = (x, k, t) => { m[x][k] += n; m[x].total += n * t; const e = m[x].ejercicios[r.ejercicio] = m[x].ejercicios[r.ejercicio] || { n: 0, directo: k === 'directas' }; e.n += n; };
      q.p.forEach(x => suma(x, 'directas', 1)); q.s.forEach(x => suma(x, 'indirectas', U.SECUNDARIO));
    });
    const enCurso = periodo === 'actual';
    MUSCULOS.forEach(x => { const t = m[x].total; m[x].nivel = t < 0.5 ? 'nada' : t < U.SERIES_MIN ? (enCurso ? 'curso' : 'bajo') : t <= U.SERIES_MAX ? 'rango' : 'alto'; });
    return { musculos: m, porClasificar: sin, desde: aFecha(des), hasta: aFecha(has - 1), semanas, enCurso };
  }

  /* ---------- Resumen para el Coach IA ---------- */
  function paraCoach(regs, hoy, op) {
    const res = resumen(regs, hoy, op), aj = op && op.ajustes, out = ['Estados por ejercicio (calculados por la app):'];
    res.lista.filter(x => x.id !== 'inactivo').slice(0, 40).forEach(x => {
      const L = x.ses[x.ses.length - 1], best = x.ses.reduce((a, s) => s.trabajo.reduce((b, t) => (!b || fuerzaSerie(t) > fuerzaSerie(b.t) ? { t, f: s.fecha } : b), a), null);
      out.push(`- ${x.ejercicio}: ${x.nombre}${x.confianza ? ' (confianza ' + x.confianza + ')' : ''}. ${x.razon}${best ? ` Récord ${best.t.r}×${best.t.p} kg el ${best.f}.` : ''}${L.pos ? ` Última vez ${L.pos}.º en la sesión.` : ''}`.slice(0, 290));
    });
    const act = volumen(regs, hoy, 'actual', op), pr = volumen(regs, hoy, 'promedio', op);
    out.push(`Series semanales por músculo, promedio de ${pr.semanas} semanas completas (directas + indirectas a 0,5) y semana en curso:`);
    MUSCULOS.forEach(x => out.push(`- ${x}: ${nf(pr.musculos[x].directas)} + ${nf(pr.musculos[x].indirectas * U.SECUNDARIO)}; en curso ${nf(act.musculos[x].total)}`));
    const d = descarga(regs, res, aj, hoy);
    out.push('Descarga: ' + (!d ? 'sin aviso.' : d.tipo === 'activa' ? `activa hasta el ${d.fin}.` : d.tipo === 'aviso' ? `sugerida por ${d.ejercicios.join(', ')}.` : 'hay estancamientos, pero entrenó poco: primero constancia.'));
    deTipo(aj, 'Descarga').slice(-3).forEach(a => out.push(`Descarga registrada: ${a.ref} a ${a.valor}.`));
    return out;
  }

  raiz.GymAnalisis = { U, ESTADOS, MUSCULOS, MAPA, series, fuerza, sesiones, comparar, estado, resumen, descarga, enDescarga, sugerir, saltoDe, musculosDe, volumen, paraCoach, dia, aFecha, corta };
})(typeof window !== 'undefined' ? window : globalThis);
