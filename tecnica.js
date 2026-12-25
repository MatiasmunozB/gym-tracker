/**
 * GYM TRACKER — Técnica de los ejercicios (v8).
 * Cada ejercicio: [animación, 3 pasos, consejo, aviso]. La animación es un archivo de tecnica/ (ver LICENCIAS.txt).
 * Los archivos se guardan una vez en el teléfono, aparte de la app, para verlos sin internet.
 */
(() => {
  const CACHE = 'tecnica-1';   // subir el número si cambia alguna animación
  const T = {
    'Press Convergente en Máquina (Chest Press)': ['chestpress', 'Ajusta el asiento para que las manijas queden a la altura del pecho.|Empuja al frente hasta casi estirar los brazos.|Vuelve lento hasta sentir que el pecho se estira.', 'Espalda y hombros pegados al respaldo.'],
    'Press Inclinado (Mancuernas)': ['dbincline', 'Pon el banco a unos 30° y parte con las mancuernas arriba.|Baja con control hasta la altura del pecho.|Empuja hacia arriba sin chocar las mancuernas.', 'Pies firmes y hombros atrás todo el tiempo.'],
    'Pec Deck / Butterfly (Máquina)': ['pecdeck', 'Ajusta el asiento: manijas a la altura del pecho.|Junta los brazos al frente con los codos apenas flexionados.|Abre lento, sin irte muy atrás.', 'No despegues los hombros del respaldo.'],
    'Fondos en Paralelas (Pecho)': ['dip', 'Parte arriba, con los brazos estirados.|Inclina un poco el torso y baja doblando los codos.|Empuja hasta volver arriba.', 'Baja solo hasta donde el hombro no moleste.'],
    'Jalón al Pecho (Agarre Cerrado / V)': ['closepulldown', 'Siéntate con los muslos firmes bajo el rodillo.|Lleva el agarre a la parte alta del pecho, con los codos hacia abajo.|Sube lento hasta estirar los brazos.', 'Tira con los codos, sin balancear el torso.'],
    'Jalón al Pecho (Agarre Abierto)': ['pulldown', 'Toma la barra más ancho que los hombros.|Bájala a la parte alta del pecho.|Sube lento hasta estirar los brazos.', 'Empieza bajando los hombros y después dobla los codos.'],
    'Remo pecho apoyado (máquina)': ['row', 'Apoya el pecho en la almohadilla y estira los brazos.|Tira llevando los codos hacia atrás.|Junta los omóplatos y vuelve lento.', 'El pecho no se despega de la almohadilla.'],
    'Jalón Unilateral en Polea': [['jalon1-inicio', 'jalon1-fin'], 'Toma la manija con una mano y el brazo estirado.|Baja el codo hacia la cadera.|Vuelve lento y completa ese lado antes de cambiar.', 'Tira con el codo, no con la mano.', 'Son dos dibujos: posición inicial y final.'],
    'Jalón Unilateral en Máquina': [['jalon1-inicio', 'jalon1-fin'], 'Toma la manija con una mano y el brazo estirado.|Baja el codo hacia la cadera.|Vuelve lento y completa ese lado antes de cambiar.', 'Tira con el codo, no con la mano.', 'Son dos dibujos y se ven en polea. En tu máquina el movimiento es parecido.'],
    'Elevaciones Laterales (Mancuernas)': ['lateral', 'De pie, con las mancuernas a los lados.|Sube los brazos hasta la altura de los hombros.|Baja lento.', 'Codos apenas flexionados y sin impulso.'],
    'Elevaciones Laterales (Polea)': ['cablelateral', 'Ponte de lado a la polea baja y toma la manija con la mano más lejana.|Sube el brazo hasta la altura del hombro.|Baja lento y luego cambia de lado.', 'No balancees el cuerpo.'],
    'Elevaciones Laterales en Máquina': ['latraisem', 'Ajusta el asiento: el eje de la máquina a la altura de tus hombros.|Empuja las almohadillas hacia afuera con los brazos.|Llega a la altura del hombro y baja lento.', 'Empuja con el brazo, no con la mano.'],
    'Face Pull (Polea con Cuerda)': ['facepull', 'Toma la cuerda con los brazos estirados al frente.|Llévala hacia la cara separando las puntas.|Vuelve lento.', 'Codos altos y poco peso.'],
    'Curl en Polea Baja': ['cablecurl', 'De pie frente a la polea, con los codos pegados al cuerpo.|Sube la barra hacia los hombros.|Baja lento hasta estirar los brazos.', 'Los codos no se van hacia adelante.'],
    'Curl Predicador (Máquina / Banco Scott)': ['preacher', 'Apoya bien los brazos en la almohadilla.|Sube doblando los codos.|Baja lento hasta casi estirar.', 'No rebotes abajo ni despegues los brazos.', 'Se ve en banco con barra. En máquina el movimiento es el mismo.'],
    'Extensión de Tríceps (Polea con Cuerda)': ['pushdown', 'Pega los codos a los costados.|Baja la cuerda hasta estirar los brazos y separa las puntas al final.|Sube lento hasta que los antebrazos queden horizontales.', 'Solo se mueven los antebrazos.', 'Se ve con barra. Con cuerda, además, separa las puntas abajo.'],
    'Extensión de Tríceps tras nuca (Mancuerna/Polea)': ['dbohext', 'Sujeta la mancuerna sobre la cabeza con ambas manos.|Bájala detrás de la nuca doblando los codos.|Estira los brazos hacia arriba.', 'Codos cerca de la cabeza y sin arquear la espalda.', 'Se ve con mancuerna. En polea, los codos hacen lo mismo.'],
    'Sentadilla Libre (Barra)': ['squat', 'Apoya la barra en la parte alta de la espalda, con los pies al ancho de los hombros.|Baja hasta que los muslos queden paralelos al suelo.|Sube empujando con todo el pie.', 'Pecho arriba y rodillas en línea con los pies.'],
    'Sentadilla Hack (Máquina)': ['hacksquat', 'Apoya espalda y hombros, y suelta los seguros.|Baja con control doblando rodillas y caderas.|Sube empujando la plataforma.', 'La zona lumbar no se despega del respaldo.'],
    'Sentadilla Búlgara (Mancuernas)': ['splitsquat', 'Apoya el pie de atrás en el banco.|Baja hasta que el muslo de adelante quede paralelo al suelo.|Sube empujando con la pierna de adelante.', 'Casi todo el peso va en la pierna de adelante.'],
    'Prensa de Piernas (Leg Press)': ['legpress', 'Pon los pies al ancho de los hombros y suelta los seguros.|Baja la plataforma doblando las rodillas.|Empuja hasta casi estirar las piernas.', 'No bloquees las rodillas ni despegues la cadera.'],
    'Extensiones de Cuádriceps (Máquina)': ['legext', 'Alinea las rodillas con el eje de la máquina.|Estira las piernas y aprieta un segundo arriba.|Baja lento.', 'Sin impulso: sujétate de las manijas.'],
    'Curl de Isquiotibiales (Sentado)': ['legcurl', 'Alinea las rodillas con el eje y ajusta el rodillo sobre los tobillos.|Dobla las rodillas llevando los talones bajo el asiento.|Vuelve lento.', 'Espalda pegada al respaldo.'],
    'Curl de Isquiotibiales (Acostado)': ['lycurl', 'Boca abajo, con el rodillo sobre los tobillos.|Lleva los talones hacia los glúteos.|Baja lento.', 'La cadera no se despega del banco.'],
    'Hip Thrust (Empuje de Cadera)': ['hipthrust', 'Apoya la parte alta de la espalda en el banco y la barra sobre la cadera.|Sube la cadera hasta alinear hombros y rodillas.|Aprieta los glúteos y baja lento.', 'Mentón recogido y sin arquear la espalda arriba.'],
    'Elevación de Talones de Pie (Gemelos)': ['calfraise', 'Apoya la punta de los pies en la plataforma.|Sube lo más alto que puedas y aprieta un segundo.|Baja los talones por debajo de la plataforma.', 'Recorrido completo y sin rebotar.'],
    'Elevación de Talones Sentado (Gemelos)': ['seatcalf', 'Siéntate con las almohadillas sobre los muslos.|Sube los talones lo más alto que puedas.|Baja lento hasta sentir que la pantorrilla se estira.', 'Recorrido completo y sin rebotar.'],
    'Crunch en Polea Alta': ['cablecrunch', 'De rodillas, con la cuerda a los lados de la cabeza.|Enrolla la espalda llevando los codos hacia los muslos.|Vuelve lento.', 'Se dobla la espalda, no la cadera.'],
    'Elevación de Piernas Colgado': ['legraise', 'Cuélgate de la barra y quédate quieto.|Sube las piernas hasta la altura de la cadera.|Baja lento.', 'Sin balancearte. Si cuesta mucho, dobla las rodillas.']
  };
  const url = n => `tecnica/${n}.webp`;
  const archivos = [...new Set(Object.values(T).flatMap(t => [].concat(t[0])))].map(url);
  const tiene = ej => Object.prototype.hasOwnProperty.call(T, ej);
  function html(ej) {
    const [a, pasos, consejo, aviso] = T[ej], dibujos = Array.isArray(a);
    return `<div class="tec-fig${dibujos ? ' dibujos' : ''}">${[].concat(a).map((n, i) => `<img src="${url(n)}" alt="${dibujos ? (i ? 'Posición final' : 'Posición inicial') : 'Animación del ejercicio'}">`).join('')}<div class="tec-falta">Esta animación aún no está en tu teléfono. Conéctate a internet y vuelve a abrirla.</div></div>
    ${aviso ? `<div class="hint" style="margin-bottom:10px">ℹ️ ${aviso}</div>` : ''}<ol class="tec-pasos">${pasos.split('|').map(p => `<li>${p}</li>`).join('')}</ol>
    <div class="callout primary" style="margin:0 0 10px">👉 ${consejo}</div>
    <div class="hint">${dibujos ? 'Exercise data by <a href="https://repdb.co" target="_blank" rel="noopener noreferrer">RepDB (repdb.co)</a>' : 'Animación: PixelWizards Gym Motion'}</div>`;
  }
  /** Baja de a una las animaciones que falten, sin apuro y sin molestar si no hay señal. */
  async function guardar() {
    if (!window.caches || !navigator.onLine) return;
    try {
      const c = await caches.open(CACHE);
      for (const u of archivos) if (!(await c.match(u))) await c.add(new Request(u, { cache: 'reload' }));
      for (const k of await caches.keys()) if (k.startsWith('tecnica-') && k !== CACHE) await caches.delete(k);
    } catch (e) { /* se intenta de nuevo la próxima vez */ }
  }
  const api = { T, tiene, html, archivos, guardar };
  if (typeof module !== 'undefined') { module.exports = api; return; }
  window.GymTecnica = api;
  window.addEventListener('load', () => setTimeout(guardar, 6000));
  window.addEventListener('online', () => setTimeout(guardar, 6000));
})();
