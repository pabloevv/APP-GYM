// Editorial exercise descriptions. Evidence supports programming principles, not a
// claim that these exact cues or prescriptions have been clinically validated.
export const TRAINING_SOURCES = [
  { id: 'acsm-2026', title: 'ACSM: resistance training guidelines (2026)', url: 'https://acsm.org/resistance-training-guidelines-update-2026/', scope: 'Strength, hypertrophy, individualization and equipment equivalence in healthy adults.' },
  { id: 'volleyball-2025', title: 'Iranpour et al.: volleyball plyometric training RCT (2025)', url: 'https://pubmed.ncbi.nlm.nih.gov/40014606/', scope: 'Sport-specific power training; trained players, not injury rehabilitation.' },
  { id: 'volleyball-2026', title: 'Motor imagery and action observation plyometric training RCT (2026)', url: 'https://pubmed.ncbi.nlm.nih.gov/42099095/', scope: 'Emerging volleyball evidence; does not establish a universal best jump protocol.' },
  { id: 'adiposity-2024', title: 'ACSM: physical activity and adiposity consensus (2024)', url: 'https://pubmed.ncbi.nlm.nih.gov/39277776/', scope: 'Activity supports weight management; body fat cannot be inferred from BMI alone.' },
  { id: 'ace-library', title: 'ACE exercise library', url: 'https://www.acefitness.org/resources/everyone/exercise-library/', scope: 'General technique reference; local exercise cues are editorial guidance.' },
];

export const EQUIPMENT = ['dumbbells', 'bands', 'leg-press', 'chest-press', 'cable-row', 'lat-pulldown', 'leg-curl', 'bike', 'court'];
export const EQUIPMENT_LABELS = {
  dumbbells: 'Mancuernas', bands: 'Bandas elásticas', 'leg-press': 'Prensa de piernas',
  'chest-press': 'Máquina de press de pecho', 'cable-row': 'Remo en polea',
  'lat-pulldown': 'Jalón al pecho', 'leg-curl': 'Curl femoral', bike: 'Bicicleta estática', court: 'Cancha o espacio despejado',
};

function item(key, name, pattern, equipment, muscles, steps, options = {}) {
  return { key, name, pattern, equipment, muscles, techniqueSteps: steps, ...options };
}

export const TRAINING_LIBRARY = [
  item('leg-press', 'Prensa de piernas', 'squat', ['leg-press'], ['quads', 'glutes', 'hamstrings'], [
    'Ajusta respaldo y asiento a tu longitud de piernas; apoya cabeza, espalda y pelvis en el respaldo.',
    'Coloca ambos pies completos en la plataforma, separados de forma cómoda; rodillas alineadas con los pies.',
    'Baja lentamente hasta donde la pelvis siga apoyada, sin dolor ni redondear la zona lumbar.',
    'Empuja con toda la planta, exhala y termina sin bloquear bruscamente las rodillas; activa los seguros antes de salir.',
  ], { machine: true }),
  item('goblet', 'Sentadilla goblet con mancuerna', 'squat', ['dumbbells'], ['quads', 'glutes', 'back', 'abs', 'forearms'], [
    'Sujeta una mancuerna junto al pecho y coloca los pies a una anchura cómoda.',
    'Mantén abdomen firme y columna en posición cómoda, sin forzar el cuello.',
    'Flexiona caderas y rodillas con talones apoyados y rodillas siguiendo la dirección de los pies.',
    'Desciende solo mientras controles la postura; exhala al subir sin rebotes.',
  ]),
  item('squat', 'Sentadilla sin peso', 'squat', [], ['quads', 'glutes', 'abs', 'back'], [
    'Apoya toda la planta de ambos pies sobre suelo firme; usa una separación cómoda.',
    'Mira al frente, activa suavemente el abdomen y lleva las caderas atrás mientras flexionas rodillas.',
    'Mantén las rodillas orientadas hacia los pies y baja dentro de un rango cómodo sin levantar talones.',
    'Vuelve a subir con control y exhala; detente si pierdes equilibrio o aparece dolor.',
  ]),
  item('rdl', 'Peso muerto rumano con mancuernas', 'hinge', ['dumbbells'], ['hamstrings', 'glutes', 'back', 'abs', 'forearms'], [
    'De pie, sostén las mancuernas junto a los muslos y desbloquea ligeramente las rodillas.',
    'Mantén cuello y espalda alineados, abdomen firme y cargas cerca del cuerpo.',
    'Lleva la cadera atrás sin convertir el movimiento en una sentadilla; baja hasta notar tensión cómoda en muslos posteriores.',
    'Empuja el suelo y extiende cadera para volver erguido; evita inclinarte hacia atrás al terminar.',
  ]),
  item('bridge', 'Puente de glúteos', 'hinge', [], ['glutes', 'hamstrings', 'abs', 'back'], [
    'Túmbate boca arriba, rodillas flexionadas y pies apoyados a una distancia cómoda de la pelvis.',
    'Mantén costillas controladas, cuello relajado y brazos apoyados.',
    'Empuja el suelo con los pies y eleva la pelvis hasta alinear hombros, caderas y rodillas sin arquear la espalda.',
    'Exhala al subir, pausa brevemente y baja con control sin rebotes.',
  ]),
  item('chest-press', 'Press de pecho en máquina', 'push', ['chest-press'], ['chest', 'shoulders', 'triceps', 'rotator-cuff'], [
    'Ajusta el asiento hasta que las empuñaduras queden a la altura media del pecho; apoya espalda y pies.',
    'Mantén muñecas alineadas con antebrazos y hombros relajados, sin llevar codos excesivamente atrás.',
    'Empuja al exhalar con movimiento controlado, sin despegar la espalda ni bloquear bruscamente los codos.',
    'Regresa lentamente hasta un estiramiento cómodo, evitando que las placas golpeen entre sí.',
  ], { machine: true }),
  item('pushup', 'Flexiones de brazos', 'push', [], ['chest', 'shoulders', 'triceps', 'abs', 'forearms', 'rotator-cuff'], [
    'Coloca manos algo más abiertas que hombros; apoya rodillas si todavía no controlas la variante completa.',
    'Mantén cabeza, tronco y pelvis alineados; aprieta suavemente abdomen y glúteos.',
    'Flexiona codos en diagonal hacia atrás y acerca el pecho al suelo sin hundir la zona lumbar.',
    'Empuja al exhalar y vuelve a la posición inicial; acorta el rango si pierdes la postura.',
  ]),
  item('cable-row', 'Remo sentado en polea', 'pull', ['cable-row'], ['back', 'biceps', 'forearms', 'shoulders', 'rotator-cuff'], [
    'Ajusta asiento y apoyo de pies; empieza con rodillas ligeramente flexionadas y agarre firme.',
    'Mantén el torso estable y hombros alejados de las orejas, sin redondear la espalda.',
    'Lleva las empuñaduras hacia el abdomen guiando codos hacia atrás, sin impulsarte con el tronco.',
    'Deja volver los brazos lentamente sin que la carga te arrastre hacia delante.',
  ], { machine: true }),
  item('pulldown', 'Jalón al pecho', 'vertical-pull', ['lat-pulldown'], ['back', 'biceps', 'shoulders', 'forearms', 'rotator-cuff'], [
    'Ajusta el soporte sobre los muslos, apoya pies y toma la barra con una anchura cómoda.',
    'Mantén torso casi vertical y abdomen firme, sin sacar excesivamente las costillas.',
    'Guía los codos hacia abajo y acerca la barra a la parte alta del pecho; nunca detrás del cuello.',
    'Devuelve la barra con control hasta un rango cómodo, evitando balanceos y tirones.',
  ], { machine: true }),
  item('db-row', 'Remo con mancuerna a una mano', 'pull', ['dumbbells'], ['back', 'biceps', 'forearms', 'shoulders', 'abs', 'rotator-cuff'], [
    'Adopta una posición escalonada y apoya la mano libre en el muslo delantero para estabilizarte.',
    'Inclina el torso desde la cadera; mantén espalda y cuello alineados y rodillas ligeramente flexionadas.',
    'Lleva la mancuerna hacia la cadera sin girar el tronco ni encoger el hombro.',
    'Baja con control y repite por ambos lados con la misma carga y rango cómodo.',
  ]),
  item('band-row', 'Remo sentado con banda elástica', 'pull', ['bands'], ['back', 'biceps', 'forearms', 'shoulders', 'rotator-cuff'], [
    'Inspecciona la banda; sentado en el suelo, colócala alrededor de ambos pies con calzado y agarre seguro.',
    'Mantén rodillas ligeramente flexionadas, espalda erguida y hombros relajados.',
    'Tira de la banda hacia el abdomen guiando codos hacia atrás sin balancear el cuerpo.',
    'Regresa lentamente; detente si la banda se desliza o muestra daños, y evita dirigirla hacia la cara.',
  ]),
  item('curl', 'Curl femoral sentado en máquina', 'knee-flexion', ['leg-curl'], ['hamstrings', 'calves'], [
    'Alinea el eje de la máquina con las rodillas y ajusta el respaldo para mantener la pelvis apoyada.',
    'Fija el apoyo de muslos y coloca el rodillo sobre la zona baja de las piernas, por encima del talón.',
    'Flexiona las rodillas suavemente sin levantar caderas ni usar impulso.',
    'Regresa lentamente hasta un rango cómodo sin golpear las placas ni bloquear las rodillas.',
  ], { machine: true }),
  item('calf', 'Elevación de talones de pie', 'calf', [], ['calves', 'tibialis'], [
    'De pie sobre suelo firme, separa los pies al ancho de caderas; usa una pared para equilibrio si está disponible.',
    'Mantén rodillas desbloqueadas y reparte el apoyo entre ambos pies.',
    'Eleva los talones sin girar los tobillos hacia fuera y pausa brevemente arriba.',
    'Baja lentamente hasta apoyar talones; evita rebotes y termina si aparece dolor en tendón o pie.',
  ]),
  item('deadbug', 'Dead bug', 'core', [], ['abs', 'hip-flexors', 'shoulders'], [
    'Túmbate boca arriba con brazos elevados y caderas y rodillas flexionadas de forma cómoda.',
    'Exhala suavemente y mantén la espalda estable contra el suelo sin tensión en el cuello.',
    'Extiende lentamente un brazo y la pierna contraria solo hasta donde controles el tronco.',
    'Vuelve al centro y alterna lados sin aguantar la respiración ni arquear la zona lumbar.',
  ]),
  item('jump', 'Salto vertical con aterrizaje controlado', 'power', ['court'], ['quads', 'glutes', 'hamstrings', 'calves', 'abs', 'back'], [
    'Usa superficie plana, seca y despejada; empieza con saltos bajos y pies separados de forma cómoda.',
    'Flexiona ligeramente caderas y rodillas, manteniendo rodillas alineadas con los pies.',
    'Extiende caderas, rodillas y tobillos para despegar; prioriza control y altura consistente.',
    'Aterriza suave con ambos pies, flexiona caderas y rodillas y estabilízate antes de repetir.',
    'Detén la serie si baja la calidad del aterrizaje, aparece dolor o cae la altura; no añadas peso.',
  ], { impact: true }),
  item('shuffle', 'Desplazamiento lateral de voleibol', 'conditioning', ['court'], ['quads', 'glutes', 'hamstrings', 'calves', 'adductors', 'abductors', 'abs'], [
    'Marca un pasillo corto y despejado sobre superficie seca; empieza a velocidad controlable.',
    'Adopta postura de recepción con caderas y rodillas ligeramente flexionadas y tronco estable.',
    'Da pasos laterales cortos sin cruzar los pies ni juntar completamente las piernas.',
    'Frena gradualmente antes de cambiar de dirección; mantén rodillas siguiendo los pies.',
    'Trabaja diez segundos y camina cincuenta segundos; termina si no controlas las frenadas.',
  ], { impact: true }),
  item('bike', 'Bicicleta estática', 'aerobic', ['bike'], ['quads', 'hamstrings', 'glutes', 'calves'], [
    'Ajusta el sillín a tu longitud de piernas: la rodilla conserva ligera flexión con pedal abajo.',
    'Apoya la parte delantera del pie sobre el pedal y ajusta manillar para no redondear ni tensar la espalda.',
    'Pedalea de forma fluida con rodillas alineadas, hombros relajados y resistencia que permita hablar.',
    'Empieza suave, aumenta gradualmente y termina reduciendo resistencia y ritmo.',
  ], { machine: true }),
  item('walk', 'Caminata a ritmo cómodo', 'aerobic', [], ['quads', 'hamstrings', 'glutes', 'calves'], [
    'Elige un recorrido plano y despejado y calzado que te resulte cómodo.',
    'Camina erguido, con mirada al frente, hombros relajados y brazos moviéndose naturalmente.',
    'Usa pasos de longitud cómoda y un ritmo que permita conversar sin jadear.',
    'Empieza y termina más despacio; detente ante dolor, mareo o falta de aire inusual.',
  ]),
];
