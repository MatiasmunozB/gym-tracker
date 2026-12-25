/**
 * GYM TRACKER — Capa de conexión de la página instalable.
 *
 * La pantalla (Index.html) es la misma de la app original y llama a google.script.run. Aquí se
 * define ese objeto: cada cambio se aplica al instante sobre la copia guardada en el teléfono,
 * queda en una cola y se envía a la planilla por detrás. La planilla sigue siendo la base de datos.
 */
(function () {
  'use strict';
  const API = (window.GYM_CONFIG || {}).API || '';
  const K = { clave: 'gymTrackerClave', cola: 'gymTrackerCola', usuarios: 'gymTrackerUsuarios', base: 'gymTrackerDatos__', coach: 'gymTrackerCoach__' };
  const norm = s => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const clonar = o => JSON.parse(JSON.stringify(o === undefined ? null : o));
  const leer = (k, def) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } };
  const escribir = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const nuevoId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');
  const orden = f => { const p = String(f).split('/'); return p.length === 3 ? +p[2] * 10000 + +p[1] * 100 + +p[0] : 0; };

  /* =====================================================================
     MOTOR LOCAL: mismas reglas y mismas respuestas que Código.gs
     ===================================================================== */
  const num = v => { if (v === null || v === undefined || String(v).trim() === '') return null; const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; };
  const rango = (v, min, max, nombre) => {
    const n = num(v); if (n === null) return null;
    if (n < min || n > max) throw new Error(`${nombre} fuera de rango (${min} a ${max}).`);
    return Math.round(n * 100) / 100;
  };
  const fechaOk = f => { if (!/^\d{2}\/\d{2}\/\d{4}$/.test(String(f || ''))) throw new Error('Fecha no válida.'); return f; };
  const texto = (t, max) => String(t || '').trim().slice(0, max);
  const NO_ESTA = 'No se encontró el registro (puede que se haya borrado). Recarga la app.';

  const planos = d => d.historial.reduce((a, h) => a.concat(h.detalles), []);
  function agrupar(regs) {
    const g = {};
    regs.slice().sort((a, b) => a.fila - b.fila).forEach(r => {
      const h = g[r.fecha] || (g[r.fecha] = { fecha: r.fecha, m: [], detalles: [] });
      if (r.musculo && !h.m.includes(r.musculo)) h.m.push(r.musculo);
      r.filaOriginal = r.fila;
      h.detalles.push(r);
    });
    return Object.values(g).sort((a, b) => orden(b.fecha) - orden(a.fecha)).map(h => ({ fecha: h.fecha, musculosString: h.m.join(' · '), detalles: h.detalles }));
  }
  const filaNueva = l => l.reduce((m, r) => Math.max(m, r.fila || 0), 1) + 1;
  const porFecha = l => l.sort((a, b) => (orden(a.fecha) - orden(b.fecha)) || ((a.fila || 0) - (b.fila || 0)));
  const nReps = s => String(s || '').split(/[\s,;\/-]+/).map(parseFloat).filter(n => !isNaN(n)).length;
  /** RIR real, un valor por serie. Mismas reglas que rirTexto() de Código.gs. */
  const rirTexto = (rir, reps) => {
    if (rir === null || rir === undefined || String(rir).trim() === '') return '';
    const l = String(rir).split(',').map(x => (/^(\d|10)$/.test(x.trim()) ? x.trim() : '-'));
    return l.length === nReps(reps) && l.some(x => x !== '-') ? l.join(', ') : '';
  };
  const campos = x => ({
    musculo: String(x.musculo || ''), ejercicio: String(x.ejercicio || ''), series: Number(x.series) || 0,
    reps: String(x.reps || ''), peso: String(x.peso || ''), notas: String(x.notas || '').trim(), rir: rirTexto(x.rir, x.reps)
  });
  function agregarFuerza(d, fecha, x) {
    const regs = planos(d);
    const r = Object.assign({ id: x.id, fila: filaNueva(regs), fecha: fechaOk(fecha), hora: String(x.hora || '12:00').slice(0, 5) }, campos(x));
    d.historial = agrupar(regs.concat(r));
    return r;
  }
  function filaCardio(x) {
    const TIPOS = ['trotadora', 'calle', 'eliptica', 'bicicleta', 'escaladora'];
    if (!TIPOS.includes(x.tipo)) throw new Error('Tipo de cardio no válido.');
    fechaOk(x.fecha);
    let bloques = [];
    if (x.tipo === 'trotadora') {
      bloques = (Array.isArray(x.bloques) ? x.bloques : []).slice(0, 30).map((b, i) => {
        const min = num(b.min), vel = num(b.vel), incl = num(b.incl);
        if (min === null || min <= 0 || min > 300) throw new Error(`Bloque ${i + 1}: minutos no válidos.`);
        if (vel === null || vel < 0.5 || vel > 25) throw new Error(`Bloque ${i + 1}: velocidad no válida (0,5 a 25 km/h).`);
        if (incl === null || incl < -5 || incl > 40) throw new Error(`Bloque ${i + 1}: inclinación no válida (-5 a 40 %).`);
        return { min, vel, incl };
      });
      if (!bloques.length) throw new Error('Agrega al menos un bloque.');
    }
    const minutos = rango(x.minutos, 1, 600, 'Duración');
    if (minutos === null) throw new Error('Falta la duración.');
    return {
      fecha: x.fecha, hora: String(x.hora || '').slice(0, 5), tipo: x.tipo, minutos,
      distancia: rango(x.distancia, 0, 300, 'Distancia'), velocidad: rango(x.velocidad, 0, 60, 'Velocidad'),
      inclinacion: rango(x.inclinacion, -5, 40, 'Inclinación'), desnivel: rango(x.desnivel, 0, 5000, 'Desnivel'),
      nivel: rango(x.nivel, 0, 40, 'Nivel'), cadencia: rango(x.cadencia, 0, 250, 'Cadencia'), watts: rango(x.watts, 0, 1500, 'Potencia'),
      fcProm: rango(x.fcProm, 40, 230, 'Pulso promedio'), fcMax: rango(x.fcMax, 40, 240, 'Pulso máximo'),
      kcalMaquina: rango(x.kcalMaquina, 0, 5000, 'Calorías'), kcalEst: rango(x.kcalEst, 0, 5000, 'Calorías estimadas'),
      esfuerzo: rango(x.esfuerzo, 1, 10, 'Esfuerzo'), bloques, notas: texto(x.notas, 300), pisos: rango(x.pisos, 0, 2000, 'Pisos')
    };
  }
  function filaMedicion(x) {
    const r = { fecha: fechaOk(x.fecha), nota: texto(x.nota, 200), peso: rango(x.peso, 20, 300, 'Peso'), grasa: rango(x.grasa, 2, 70, '% de grasa'),
      cintura: rango(x.cintura, 30, 250, 'Cintura'), pecho: rango(x.pecho, 30, 250, 'Pecho'), brazo: rango(x.brazo, 10, 100, 'Brazo'),
      cadera: rango(x.cadera, 30, 250, 'Cadera'), muslo: rango(x.muslo, 20, 150, 'Muslo') };
    if (['peso', 'grasa', 'cintura', 'pecho', 'brazo', 'cadera', 'muslo'].every(k => r[k] === null)) throw new Error('Ingresa al menos el peso, el % de grasa o una medida.');
    return r;
  }
  function revisarAjuste(x) {
    const t = (k, max) => String((x || {})[k] || '').trim().slice(0, max), a = { tipo: t('tipo', 40), ref: t('ref', 120), valor: t('valor', 300) }, f = /^\d{2}\/\d{2}\/\d{4}$/;
    if (!['Descarga', 'Descarga pospuesta', 'Salto de peso', 'Músculos'].includes(a.tipo)) throw new Error('Ajuste no válido.');
    if (a.tipo !== 'Descarga pospuesta' && !a.ref) throw new Error('Ajuste incompleto.');
    if (!a.valor) return a;
    if (a.tipo === 'Descarga' && !(f.test(a.ref) && f.test(a.valor))) throw new Error('Fecha no válida.');
    if (a.tipo === 'Descarga pospuesta' && !f.test(a.valor)) throw new Error('Fecha no válida.');
    if (a.tipo === 'Salto de peso') {
      const n = parseFloat(a.valor.replace(',', '.'));
      if (!(n > 0 && n <= 50)) throw new Error('Salto de peso fuera de rango (hasta 50 kg).');
      a.valor = String(Math.round(n * 100) / 100);
    }
    return a;
  }
  const verMediciones = d => { d.mediciones = porFecha(d.mediciones.filter(m => m.peso !== null || m.grasa !== null || m.cintura !== null)); return d.mediciones; };

  const itemsRutina = d => Object.values(d.rutinas).reduce((a, r) => a.concat(...Object.values(r.dias)), []).sort((a, b) => a.filaOriginal - b.filaOriginal);
  function armarRutinas(d, items, fechas) {
    const out = {};
    items.sort((a, b) => a.filaOriginal - b.filaOriginal).forEach(e => {
      const r = out[e.nombreRutina] || (out[e.nombreRutina] = { fecha: (d.rutinas[e.nombreRutina] || {}).fecha || (fechas || {})[e.nombreRutina] || '', dias: {}, orden: [] });
      if (!r.dias[e.dia]) { r.dias[e.dia] = []; r.orden.push(e.dia); }
      r.dias[e.dia].push(e);
    });
    d.rutinas = out;
    return out;
  }
  const itemRutina = (x, fila) => {
    const t = k => String(x[k] || '').trim();
    return { filaOriginal: fila, nombreRutina: t('nombreRutina'), dia: t('dia') || 'Día General', musculo: t('musculo'), ejercicio: t('ejercicio'), series: t('series'), reps: t('reps'),
      seriesReps: t('series') && t('reps') ? t('series') + ' × ' + t('reps') : t('series') || t('reps'), rir: t('rir'), descanso: t('descanso'), alternativas: t('alternativas'), notas: t('notas') };
  };
  function buscarItem(items, fila, esp) {
    const es = e => e.nombreRutina === esp.nombreRutina && e.ejercicio === esp.ejercicio && (!esp.dia || e.dia === esp.dia);
    let i = items.findIndex(e => e.filaOriginal === fila && es(e));
    if (i < 0) i = items.findIndex(es);
    if (i < 0) throw new Error('No se encontró ese ejercicio en la rutina. Recarga la app.');
    return i;
  }

  const MOTOR = {
    guardarEjercicioLog(d, [x]) { const registro = agregarFuerza(d, x.fecha, x); return { registro, historial: d.historial }; },
    agregarRegistroAFecha(d, [fecha, x]) { agregarFuerza(d, fecha, x); return d.historial; },
    actualizarRegistroHistorial(d, [id, x]) {
      const regs = planos(d), r = regs.find(q => q.id === id); if (!r) throw new Error(NO_ESTA);
      Object.assign(r, campos(Object.assign({}, x, { rir: x.rir === undefined ? r.rir : x.rir })), { fecha: x.fecha || r.fecha });
      return (d.historial = agrupar(regs));
    },
    eliminarRegistroHistorial(d, [id]) {
      const regs = planos(d); if (!regs.some(r => r.id === id)) throw new Error(NO_ESTA);
      return (d.historial = agrupar(regs.filter(r => r.id !== id)));
    },
    eliminarDiaCompleto(d, [fecha]) {
      d.historial = d.historial.filter(h => h.fecha !== fecha); d.cardio = d.cardio.filter(c => c.fecha !== fecha);
      return { historial: d.historial, cardio: d.cardio };
    },
    cambiarFechaEntrenamiento(d, [de, a]) {
      fechaOk(a);
      const regs = planos(d); regs.forEach(r => { if (r.fecha === de) r.fecha = a; });
      d.cardio.forEach(c => { if (c.fecha === de) c.fecha = a; });
      d.historial = agrupar(regs); porFecha(d.cardio);
      return { historial: d.historial, cardio: d.cardio };
    },
    guardarCardio(d, [x]) { d.cardio.push(Object.assign({ id: x.id, fila: filaNueva(d.cardio) }, filaCardio(x))); porFecha(d.cardio); return { id: x.id, cardio: d.cardio }; },
    actualizarCardio(d, [id, x]) {
      const c = d.cardio.find(q => q.id === id); if (!c) throw new Error(NO_ESTA);
      Object.assign(c, filaCardio(Object.assign({}, x, { fecha: x.fecha || c.fecha, hora: x.hora || c.hora })));
      return porFecha(d.cardio);
    },
    eliminarCardio(d, [id]) { if (!d.cardio.some(c => c.id === id)) throw new Error(NO_ESTA); return (d.cardio = d.cardio.filter(c => c.id !== id)); },
    guardarMedicion(d, [x]) { d.mediciones.push(Object.assign({ id: x.id }, filaMedicion(x))); return verMediciones(d); },
    actualizarMedicion(d, [id, x]) { const m = d.mediciones.find(q => q.id === id); if (!m) throw new Error(NO_ESTA); Object.assign(m, filaMedicion(x)); return verMediciones(d); },
    eliminarMedicion(d, [id]) { if (!d.mediciones.some(m => m.id === id)) throw new Error(NO_ESTA); return (d.mediciones = d.mediciones.filter(m => m.id !== id)); },
    guardarPerfilCuerpo(d, [x]) {
      const a = new Date().getFullYear(), s = String(x.sexo || '').trim().toUpperCase().charAt(0);
      return (d.perfil = { altura: rango(x.altura, 100, 230, 'Altura'), sexo: s === 'M' || s === 'F' ? s : '', anioNac: rango(x.anioNac, a - 100, a - 10, 'Año de nacimiento'),
        metaPeso: rango(x.metaPeso, 30, 250, 'Meta de peso'), metaGrasa: rango(x.metaGrasa, 3, 60, 'Meta de grasa'), metaCintura: rango(x.metaCintura, 40, 200, 'Meta de cintura') });
    },
    guardarAjuste(d, [x]) {
      const a = revisarAjuste(x), l = (d.ajustes || []).slice(), i = l.findIndex(q => q.tipo === a.tipo && q.ref === a.ref);
      if (!a.valor) { if (i >= 0) l.splice(i, 1); } else if (i >= 0) l[i] = a; else l.push(a);
      return (d.ajustes = l);
    },
    agregarNuevoEjercicio(d, [m, n]) {
      n = String(n || '').trim(); if (!m || !n) throw new Error('Falta músculo o nombre.');
      const l = d.catalogo[m] || (d.catalogo[m] = []); if (!l.includes(n)) l.push(n);
      return d.catalogo;
    },
    editarEjercicio(d, [m, viejo, nuevo, propagar]) {
      nuevo = String(nuevo || '').trim(); if (!nuevo) throw new Error('Nombre vacío.');
      const l = d.catalogo[m] || [], i = l.indexOf(viejo);
      if (i >= 0) d.catalogo[m] = l.map((x, k) => (k === i ? nuevo : x)).filter((x, k, t) => t.indexOf(x) === k);
      if (propagar) { planos(d).concat(itemsRutina(d)).forEach(r => { if (r.ejercicio === viejo) r.ejercicio = nuevo; }); (d.ajustes || []).forEach(a => { if (a.ref === viejo) a.ref = nuevo; }); }
      return { catalogo: d.catalogo, rutinas: d.rutinas, historial: d.historial };
    },
    eliminarEjercicio(d, [m, e]) {
      if (d.catalogo[m]) { d.catalogo[m] = d.catalogo[m].filter(x => x !== e); if (!d.catalogo[m].length) delete d.catalogo[m]; }
      return d.catalogo;
    },
    guardarEjercicioEnRutina(d, [x]) {
      const items = itemsRutina(d), e = itemRutina(x, items.reduce((m, i) => Math.max(m, i.filaOriginal), 1) + 1);
      return armarRutinas(d, items.concat(e), { [e.nombreRutina]: x.fechaInicio });
    },
    actualizarEjercicioRutina(d, [fila, esp, x]) {
      const items = itemsRutina(d), i = buscarItem(items, fila, esp);
      items[i] = itemRutina(x, items[i].filaOriginal);
      return armarRutinas(d, items, { [items[i].nombreRutina]: x.fechaInicio });
    },
    eliminarEjercicioDeRutina(d, [fila, esp]) { const items = itemsRutina(d); items.splice(buscarItem(items, fila, esp), 1); return armarRutinas(d, items); },
    eliminarRutina(d, [n]) { delete d.rutinas[n]; return d.rutinas; },
    finalizarEntrenamiento() { return 'Entrenamiento finalizado. El evento se está creando en Calendar.'; }
  };
  /* [cantidad de argumentos sin el usuario, afecta a todos los perfiles, descripción, argumento que recibe el ID nuevo] */
  const DEF = {
    guardarEjercicioLog: [1, 0, a => 'Ejercicio: ' + a[0].ejercicio, 0], agregarRegistroAFecha: [2, 0, a => 'Ejercicio: ' + a[1].ejercicio, 1],
    actualizarRegistroHistorial: [2, 0, a => 'Edición: ' + a[1].ejercicio], eliminarRegistroHistorial: [1, 0, () => 'Borrar un ejercicio'],
    eliminarDiaCompleto: [1, 0, a => 'Borrar el día ' + a[0]], cambiarFechaEntrenamiento: [2, 0, a => `Mover el ${a[0]} al ${a[1]}`],
    guardarCardio: [1, 0, a => 'Cardio: ' + a[0].tipo, 0], actualizarCardio: [2, 0, a => 'Edición de cardio: ' + a[1].tipo], eliminarCardio: [1, 0, () => 'Borrar un cardio'],
    guardarMedicion: [1, 0, a => 'Medición del ' + a[0].fecha, 0], actualizarMedicion: [2, 0, a => 'Edición de medición del ' + a[1].fecha], eliminarMedicion: [1, 0, () => 'Borrar una medición'],
    guardarPerfilCuerpo: [1, 0, () => 'Datos y metas'], guardarAjuste: [1, 0, a => a[0].tipo + (a[0].ref ? ': ' + a[0].ref : '')], agregarNuevoEjercicio: [2, 1, a => 'Ejercicio nuevo: ' + a[1]], editarEjercicio: [4, 1, a => 'Renombrar: ' + a[2]],
    eliminarEjercicio: [2, 1, a => 'Quitar del catálogo: ' + a[1]], guardarEjercicioEnRutina: [1, 0, a => 'Rutina: ' + a[0].ejercicio],
    actualizarEjercicioRutina: [3, 0, a => 'Edición de rutina: ' + a[2].ejercicio], eliminarEjercicioDeRutina: [2, 0, a => 'Quitar de la rutina: ' + a[1].ejercicio],
    eliminarRutina: [1, 0, a => 'Borrar rutina: ' + a[0]], finalizarEntrenamiento: [2, 0, () => 'Evento de Calendar']
  };

  /* =====================================================================
     COPIA DEL TELÉFONO + COLA
     ===================================================================== */
  const cola = () => leer(K.cola, []);
  const guardarCola = c => { if (!escribir(K.cola, c)) throw new Error('No se pudo guardar en el teléfono: no hay espacio o el almacenamiento está bloqueado.'); };
  const claveBase = u => K.base + norm(u);
  const basesGuardadas = () => { const r = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(K.base)) r.push(k); } } catch (e) {} return r; };
  const memoria = {};   // respaldo si el teléfono no deja guardar la copia
  const leerBase = k => leer(k, null) || memoria[k] || null;
  const guardarBase = (k, d) => { memoria[k] = d; escribir(k, d); };
  const afecta = (op, k) => DEF[op.fn][1] || claveBase(op.usuario) === k;
  /** Lo que se ve: última copia de la planilla + cambios que aún no se envían. */
  function vista(u) {
    const k = claveBase(u), d = clonar(leerBase(k)); if (!d) return null;
    cola().forEach(op => { if (!op.error && afecta(op, k)) try { MOTOR[op.fn](d, clonar(op.args)); } catch (e) {} });
    return d;
  }

  let activo = '';
  function encolar(fn, todos) {
    const def = DEF[fn], usuario = def[0] < todos.length ? todos[def[0]] : activo;
    const args = clonar(todos.slice(0, def[0]));
    if (def[3] !== undefined) args[def[3]].id = nuevoId();
    const d = vista(usuario); if (!d) throw new Error('Aún no se cargan los datos de este perfil.');
    const res = clonar(MOTOR[fn](d, clonar(args)));      // valida: si algo no cuadra, avisa aquí y no se guarda
    const c = cola(); c.push({ op: nuevoId(), fn, args, usuario, t: Date.now() }); guardarCola(c);
    pintarEstado(); pronto(150);
    return res;
  }

  /* =====================================================================
     ENVÍO A LA PLANILLA
     ===================================================================== */
  let sinRed = false, enviando = false, otraVez = false, espera = 0, reloj = null, ultimaSync = 0;
  const leerClave = () => { const m = location.hash.match(/^#clave=([\w-]+)/); if (m) { try { localStorage.setItem(K.clave, m[1]); } catch (e) {} return m[1]; } try { return localStorage.getItem(K.clave) || ''; } catch (e) { return ''; } };
  let CLAVE = leerClave();

  async function pedir(cuerpo, ms) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
    let j;
    try {
      const r = await fetch(API, { method: 'POST', body: JSON.stringify(Object.assign({ clave: CLAVE }, cuerpo)), credentials: 'omit', signal: c.signal });
      j = await r.json();
    } catch (e) { const x = new Error('Sin conexión con la planilla.'); x.red = true; throw x; } finally { clearTimeout(t); }
    if (j.codigo === 'CLAVE') { pedirClave(true); const x = new Error('La clave no es correcta.'); x.clave = true; throw x; }
    if (!j.ok) throw new Error(j.error || 'Error del servidor.');
    return j;
  }
  const pronto = ms => { clearTimeout(reloj); reloj = setTimeout(() => sincronizar().catch(() => {}), ms); };

  let vuelta = null;
  /** Envía lo pendiente y trae los datos del perfil activo. Si ya hay un envío en curso, espera ese y hace otra vuelta. */
  function sincronizar() {
    if (vuelta) { otraVez = true; return vuelta; }
    const hacer = async () => { do { otraVez = false; await unaVuelta(); } while (otraVez); };
    const conTurno = () => (navigator.locks ? navigator.locks.request('gym-tracker-sync', hacer) : hacer());   // una pestaña a la vez
    vuelta = conTurno().finally(() => { vuelta = null; });
    return vuelta;
  }
  async function unaVuelta() {
    if (!CLAVE) throw new Error('Falta la clave.');
    clearTimeout(reloj);
    const u = activo, ops = cola().filter(o => !o.error).slice(0, 20);
    enviando = true; pintarEstado();
    try {
      const j = await pedir({ pide: 'sincronizar', usuario: u, ops: ops.map(({ op, fn, args, usuario, t }) => ({ op, fn, args, usuario, t })) }, 90000);
      sinRed = false; espera = 0; ultimaSync = Date.now();
      const res = {}; (j.resultados || []).forEach(r => { res[r.op] = r; });
      let reintentar = false;
      const quedan = cola().filter(o => {
        const r = res[o.op]; if (!r) return true;
        if (r.ok) {
          basesGuardadas().filter(k => afecta(o, k)).forEach(k => { const d = leerBase(k); try { MOTOR[o.fn](d, clonar(o.args)); guardarBase(k, d); } catch (e) {} });
          if (o.fn === 'finalizarEntrenamiento') avisar(r.mensaje || '¡Entrenamiento guardado en Calendar!', 'ok', 5000);
          return false;
        }
        o.intentos = (o.intentos || 0) + 1;
        if (r.reintentar && o.intentos < 8) reintentar = true;
        else { o.error = r.error || 'La planilla rechazó el cambio.'; avisar('Un cambio no se pudo guardar en la planilla. Toca el aviso de arriba.', 'err', 7000); }
        return true;
      });
      guardarCola(quedan);
      if (j.usuarios && j.usuarios.length) escribir(K.usuarios, j.usuarios);
      if (u && j.datos) guardarBase(claveBase(u), j.datos);
      refrescar();
      setTimeout(precargar, 4000);
      if (reintentar) pronto(5000); else if (quedan.some(o => !o.error)) otraVez = true;
    } catch (e) {
      if (e.red || !e.clave) { sinRed = !!e.red; espera = Math.min(60000, espera ? espera * 2 : 5000); if (cola().some(o => !o.error)) pronto(espera); }
      throw e;
    } finally { enviando = false; pintarEstado(); }
  }

  /** Trae una vez los perfiles que nunca se han abierto aquí, para poder entrar a ellos sin señal. */
  async function precargar() {
    const p = leer(K.usuarios, []).find(x => !leerBase(claveBase(x.usuario)));
    if (!p || vuelta) return;
    try { const j = await pedir({ pide: 'sincronizar', usuario: p.usuario, ops: [] }, 90000), k = claveBase(p.usuario); if (j.datos && !leerBase(k)) guardarBase(k, j.datos); } catch (e) {}
  }

  /* ---------- Datos nuevos en pantalla, sin interrumpir lo que se está escribiendo ---------- */
  const firma = o => JSON.stringify(o, (k, v) => (k === 'fila' || k === 'filaOriginal' ? undefined : v));
  const PARTES = ['catalogo', 'rutinas', 'historial', 'cardio', 'mediciones', 'perfil', 'ajustes'];
  let porPintar = false;
  function refrescar() {
    if (typeof S === 'undefined' || !S.usuario || norm(S.usuario) !== norm(activo) || !$('loading').classList.contains('hide')) return;
    const d = vista(activo); if (!d) return;
    if (!d.ajustes) d.ajustes = [];
    const cambio = PARTES.some(p => firma(S[p]) !== firma(d[p]));
    PARTES.forEach(p => { S[p] = d[p]; });
    if (cambio) { porPintar = true; pintar(); }
  }
  const escribiendo = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
  function pintar() {
    if (!porPintar || escribiendo()) return;
    porPintar = false;
    const m = $('musculo').value, e = $('ejercicio').value;
    llenarMusculos($('musculo'));
    if (m && !musculos().includes(m)) $('musculo').add(new Option(m));
    $('musculo').value = m; llenarEjercicios($('ejercicio'), m, e);
    renderUltimo(); renderPlan(); renderSesion(); renderRutinas(); renderHistorial(); renderProgresoSelect();
    if ($('view-cuerpo').classList.contains('active')) renderCuerpo();
    if ($('view-progreso').classList.contains('active')) renderProgreso();
  }
  ['focusout', 'click'].forEach(ev => document.addEventListener(ev, () => { if (porPintar) setTimeout(pintar, 400); }));

  /* =====================================================================
     google.script.run
     ===================================================================== */
  async function atender(fn, args) {
    if (fn === 'obtenerUsuarios') {
      const g = leer(K.usuarios, null);
      if (!CLAVE) return new Promise(() => {});              // espera a que se ingrese la clave
      if (g && g.length) { activo = leer('gymTrackerUltimoPerfil', '') || ''; pronto(0); return g; }
      await sincronizar(); return leer(K.usuarios, []);
    }
    if (fn === 'obtenerDatosIniciales') {
      activo = args[0];
      if (!leerBase(claveBase(activo))) await sincronizar();
      else pronto(0);
      const d = vista(activo); if (!d) throw new Error('No se recibieron los datos del perfil.');
      return Object.assign(d, { usuario: d.usuario || activo, usuarios: leer(K.usuarios, d.usuarios) });
    }
    if (fn === 'estadoIA') {
      const k = K.coach + norm(args[0]);
      try { const j = await pedir({ pide: 'estadoIA', usuario: args[0] }, 60000); escribir(k, j.datos); return j.datos; } catch (e) { const g = leer(k, null); if (g && e.red) return g; throw e; }
    }
    if (fn === 'consultarIA') {
      try { if (cola().some(o => !o.error)) await sincronizar(); return (await pedir({ pide: 'consultarIA', tipo: args[0], pregunta: args[1], resumen: args[2], usuario: args[3] }, 180000)).datos; }
      catch (e) { throw e.red ? new Error('El Coach IA necesita internet. Revisa tu conexión e inténtalo otra vez.') : e; }
    }
    if (DEF[fn]) return encolar(fn, args);
    throw new Error('Función no disponible: ' + fn);
  }
  const corredor = (ok, mal) => new Proxy({}, { get: (_, k) =>
    k === 'withSuccessHandler' ? f => corredor(f, mal) : k === 'withFailureHandler' ? f => corredor(ok, f)
      : (...a) => { atender(k, a).then(r => ok && ok(r), e => mal && mal(e)); } });
  window.google = { script: { get run() { return corredor(); } } };

  /* =====================================================================
     AVISO DE PENDIENTES + CLAVE
     ===================================================================== */
  const avisar = (m, t, ms) => { if (typeof toast === 'function') toast(m, t, ms); };
  const esc_ = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  function pintarEstado() {
    let b = document.getElementById('sync-chip');
    if (!b) {
      const antes = document.getElementById('live-chip'); if (!antes) return;
      b = document.createElement('button'); b.id = 'sync-chip'; b.type = 'button'; b.className = 'sync-chip hidden'; b.onclick = abrirPendientes;
      antes.parentNode.insertBefore(b, antes);
    }
    const c = cola(), n = c.length, err = c.some(o => o.error), red = sinRed || navigator.onLine === false;
    b.classList.toggle('hidden', !n && !red);
    b.classList.toggle('alerta', err || red);
    b.innerHTML = `<span class="${n && enviando && !red ? 'gira' : ''}">${err ? '⚠' : red ? '⚡' : '↻'}</span>${n || ''}`;
    b.setAttribute('aria-label', err ? 'Hay cambios con problemas' : red ? `Sin conexión, ${n} por enviar` : `Enviando ${n}`);
    if (document.getElementById('pend-lista')) pintarPendientes();
  }
  function pintarPendientes() {
    const c = cola(), red = sinRed || navigator.onLine === false, el = document.getElementById('pend-lista'); if (!el) return;
    el.innerHTML = `<p class="muted" style="margin:0 0 12px">${!c.length ? (red ? 'Sin conexión. Puedes seguir usando la app: lo que guardes queda en este teléfono y se envía al volver la señal.' : 'Todo está guardado en la planilla.')
      : (red ? 'Sin conexión. ' : '') + 'Estos cambios están solo en este teléfono hasta que se envíen a la planilla.'}</p>
      <div class="list">${c.map(o => `<div class="item"><div class="item-main"><div class="item-title">${esc_(DEF[o.fn][2](o.args))}</div>
        <div class="item-meta">${esc_(o.usuario)} · ${new Date(o.t).toLocaleString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
        ${o.error ? `<div class="item-meta" style="color:var(--danger)">${esc_(o.error)}</div>` : ''}</div>
        ${o.error ? `<div class="item-actions"><button class="btn btn-secondary btn-xs" data-rei="${o.op}">Reintentar</button><button class="btn btn-ghost btn-xs" data-des="${o.op}" style="color:var(--danger)">Descartar</button></div>` : ''}</div>`).join('')}</div>`;
  }
  function abrirPendientes() {
    openSheet(`${sheetHead('Sincronización')}<div id="pend-lista"></div><div class="sheet-foot"><button class="btn btn-primary btn-block" id="pend-env">Enviar ahora</button></div>`);
    pintarPendientes();
    $('pend-env').onclick = () => pronto(0);
    $('pend-lista').onclick = e => {
      const r = e.target.dataset.rei, x = e.target.dataset.des; if (!r && !x) return;
      guardarCola(cola().filter(o => o.op !== x).map(o => { if (o.op === r) { delete o.error; o.intentos = 0; } return o; }));
      pintarEstado(); refrescar(); pronto(0);
    };
  }
  function pedirClave(mala) {
    if (document.getElementById('clave-pant')) return;
    const p = document.createElement('div'); p.id = 'clave-pant'; p.className = 'loading-screen'; p.style.zIndex = 300;
    p.innerHTML = `<form style="width:100%;max-width:380px;padding:0 20px;text-align:center"><div class="brand-logo" style="margin:0 auto 14px;animation:none">💪</div>
      <h1 class="page-title" style="font-size:22px">${mala ? 'La clave no es correcta' : 'Gym Tracker'}</h1><p class="page-sub" style="margin:6px 0 18px">Abre la app con tu enlace privado, o pega aquí el enlace o la clave.</p>
      <input class="input" type="password" autocomplete="off" aria-label="Clave" required><button class="btn btn-primary btn-block" style="margin-top:12px">Entrar</button></form>`;
    document.body.appendChild(p);
    p.querySelector('form').addEventListener('submit', e => {
      e.preventDefault(); e.stopPropagation();
      const v = p.querySelector('input').value.trim(), m = v.match(/clave=([\w-]+)/), k = m ? m[1] : v;
      if (!/^[\w-]+$/.test(k)) return;
      try { localStorage.setItem(K.clave, k); } catch (x) {}
      history.replaceState(null, '', location.pathname + '#clave=' + k); location.reload();
    });
  }

  window.addEventListener('online', () => { sinRed = false; pronto(0); });
  window.addEventListener('offline', () => { sinRed = true; pintarEstado(); });
  window.addEventListener('hashchange', () => { if (/^#clave=/.test(location.hash)) location.reload(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && CLAVE && (cola().some(o => !o.error) || Date.now() - ultimaSync > 60000)) pronto(0); });
  document.addEventListener('DOMContentLoaded', () => {
    pintarEstado(); if (!CLAVE) pedirClave(false);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker.register('sw.js').catch(() => {});
  });
  // En iPhone el ícono debe abrir el enlace con la clave: con manifest iOS usaría start_url y la perdería.
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!ios) { const l = document.createElement('link'); l.rel = 'manifest'; l.href = 'manifest.webmanifest'; document.head.appendChild(l); }

  window.GymConexion = { MOTOR, DEF, vista, cola, sincronizar };
})();
