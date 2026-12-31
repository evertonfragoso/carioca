import type { BotLevel, Card, Objective, Preset, Rank, ServerMessage, Suit } from '../../shared/types.js';

type ServerErrorCode = Extract<ServerMessage, { type: 'error' }>['code'];

const botLevels = {
  easy: 'Fácil',
  medium: 'Medio',
  hard: 'Difícil',
} satisfies Record<BotLevel, string>;

const presets = {
  fast: 'Rápida',
  normal: 'Normal',
  long: 'Larga',
} satisfies Record<Preset, string>;

const ranks = {
  1: 'As',
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'Jota',
  12: 'Reina',
  13: 'Rey',
} satisfies Record<Rank, string>;

const rankShort = {
  1: 'A',
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
} satisfies Record<Rank, string>;

const suits = {
  spades: 'espadas',
  hearts: 'corazones',
  diamonds: 'diamantes',
  clubs: 'tréboles',
} satisfies Record<Suit, string>;

const suitSymbols = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
} satisfies Record<Suit, string>;

const dirtyObjective = 'Escala sucia (13 cartas)';
const royalObjective = 'Escala real (13 cartas)';

function objectiveText(objective: Objective): string {
  if (objective.kind === 'dirtyStraight') return dirtyObjective;
  if (objective.kind === 'royalStraight') return royalObjective;
  const parts: string[] = [];
  if (objective.sets > 0) {
    parts.push(objective.sets === 1 ? '1 trío' : `${objective.sets} tríos`);
  }
  if (objective.straights > 0) {
    parts.push(objective.straights === 1 ? '1 escala' : `${objective.straights} escalas`);
  }
  return parts.join(' + ');
}

export const esCL = {
  appTitle: 'Carioca',
  actions: {
    refresh: 'Actualizar',
    join: 'Unirse',
    createRoom: 'Crear sala',
    addBot: 'Agregar bot',
    removeBot: 'Quitar bot',
    startGame: 'Iniciar partida',
    retry: 'Reintentar',
    leave: 'Salir',
    replaceWithBot: 'Reemplazar con bot',
    discard: 'Botar',
    goDown: 'Bajar combinaciones',
    continue: 'Continuar',
    cancel: 'Cancelar',
    sortBySuit: 'Ordenar por palo',
    sortByRank: 'Ordenar por número',
    lowEnd: 'Extremo izquierdo',
    highEnd: 'Extremo derecho',
  },
  status: {
    connecting: 'Conectando…',
    reconnecting: 'Reconectando…',
    disconnected: 'Se perdió la conexión.',
    loading: 'Cargando…',
  },
  home: {
    nicknameLabel: 'Apodo',
    nicknamePlaceholder: 'Tu apodo',
    createTitle: 'Crear sala',
    presetLabel: 'Tipo de partida',
    publicRoom: 'Sala pública',
    wrapOption: 'Permitir vueltas (K-A-2)',
    turnLimitOption: 'Límite de tiempo por turno',
    turnLimitSecondsLabel: 'Segundos por turno',
    joinTitle: 'Unirse con código',
    codeLabel: 'Código de sala',
    codePlaceholder: 'ABC123',
    publicRoomsTitle: 'Salas públicas',
    noRooms: 'No hay salas públicas.',
    notJoinable: 'No disponible',
    playersCount: (count: number) => (count === 1 ? '1 jugador' : `${count} jugadores`),
  },
  waiting: {
    title: 'Sala de espera',
    codeLabel: 'Código de sala',
    publicTag: 'Pública',
    privateTag: 'Privada',
    seatsTitle: 'Jugadores',
    seatNumber: (number: number) => `Asiento ${number}`,
    host: 'Anfitrión',
    disconnected: 'Desconectado',
    botSeat: (level: BotLevel, number?: number) =>
      number === undefined ? `Bot (${botLevels[level]})` : `Bot ${number} (${botLevels[level]})`,
    botLevelLabel: 'Nivel del bot',
    needPlayers: 'Se necesitan al menos 2 jugadores.',
    waitingHost: 'Esperando que el anfitrión inicie la partida.',
  },
  botLevels,
  presets,
  cards: {
    ranks,
    rankShort,
    suits,
    suitSymbols,
    joker: 'Comodín',
    jokerShort: '★',
    cardName: (card: Card) =>
      card.joker ? 'Comodín' : `${ranks[card.rank]} de ${suits[card.suit]}`,
  },
  game: {
    title: 'Mesa de juego',
    round: (number: number) => `Ronda ${number}`,
    objectiveLabel: 'Objetivo',
    objective: objectiveText,
    playersTitle: 'Jugadores',
    cardsCount: (count: number) => (count === 1 ? '1 carta' : `${count} cartas`),
    score: (points: number) => `${points} pts`,
    downTag: 'Bajó',
    youTag: 'Tú',
    yourTurn: 'Tu turno',
    turnOf: (name: string) => `Turno de ${name}`,
    waitingTurn: (name: string) => `Esperando a ${name}`,
    phaseDraw: 'Roba una carta del mazo o del descarte.',
    phasePlay: 'Juega combinaciones o bota una carta.',
    drawPileTitle: 'Mazo de robo',
    drawPileLabel: (count: number) =>
      count === 1 ? 'Mazo de robo, 1 carta' : `Mazo de robo, ${count} cartas`,
    discardPileTitle: 'Pila de descarte',
    discardPileLabel: (cardName: string | null) =>
      cardName ? `Pila de descarte, ${cardName}` : 'Pila de descarte vacía',
    emptyDiscard: 'Vacía',
    tableTitle: 'Combinaciones en la mesa',
    emptyTable: 'Aún no hay combinaciones en la mesa.',
    handTitle: 'Tu mano',
    selectHint: 'Toca una carta para seleccionarla. Arrastra para ordenar o jugar.',
    selectionCount: (count: number) =>
      count === 1 ? '1 carta seleccionada' : `${count} cartas seleccionadas`,
    comboSet: 'Trío',
    comboStraight: 'Escala',
    comboDirtyStraight: 'Escala sucia',
    jokerSwapPrompt: '¿En qué extremo quieres poner el comodín?',
    jokerStraightPrompt: '¿En qué extremo quieres poner el comodín en esta escala?',
    straightCards: (names: string[]) => `Escala: ${names.join(', ')}`,
    addCardsEndPrompt: '¿En qué extremo quieres agregar las cartas?',
    addToComboLabel: (label: string) => `Agregar cartas seleccionadas a ${label.toLowerCase()}`,
    leaveConfirm: '¿Salir de la partida? La sala no te esperará.',
    waitingOthers: 'Esperando a los demás',
    invalidSelectionGoDown: 'Selecciona las cartas que cumplen el objetivo.',
    countdown: (seconds: number) => `${seconds} s`,
    roundResultsTitle: 'Resultados de la ronda',
    finalResultsTitle: 'Resultado final',
    roundWinner: (name: string) => `Ganador de la ronda: ${name}`,
    finalWinners: (names: string[]) =>
      names.length === 1 ? `Ganador: ${names[0]}` : `Ganadores: ${names.join(', ')}`,
    playerColumn: 'Jugador',
    roundPointsColumn: 'Ronda',
    totalPointsColumn: 'Total',
    noResults: 'Sin resultados disponibles.',
  },
  validation: {
    nicknameRequired: 'Ingresa un apodo.',
    codeRequired: 'Ingresa un código de sala.',
    turnLimitSeconds: 'Ingresa un límite mayor que 0 segundos.',
  },
  errors: {
    notYourTurn: 'No es tu turno.',
    wrongPhase: 'No puedes hacer eso en esta fase del turno.',
    roundNotActive: 'La ronda no está activa.',
    cardNotInHand: 'La carta no está en tu mano.',
    invalidCombination: 'La combinación no es válida.',
    objectiveNotMet: 'La combinación no cumple el objetivo de la ronda.',
    alreadyDown: 'Ya bajaste tus combinaciones.',
    notDown: 'Primero debes bajar tus combinaciones.',
    tooSoonAfterGoingDown: 'Debes esperar al siguiente turno para agregar cartas.',
    cannotDiscardTakenCard: 'No puedes botar la carta que tomaste del descarte.',
    cardBlocked: 'Esa carta está bloqueada.',
    unknownCombination: 'La combinación no existe.',
    invalidAction: 'La acción no es válida.',
    roomNotFound: 'No se encontró la sala.',
    roomFull: 'La sala está llena o la partida ya comenzó.',
    notHost: 'Solo el anfitrión puede hacer eso.',
    staleVersion: 'El estado de la partida cambió. Intenta de nuevo.',
    connection: 'No se pudo conectar con el servidor.',
    roomsLoad: 'No se pudieron cargar las salas públicas.',
    rateLimited: 'Demasiadas salas creadas. Espera un minuto e intenta de nuevo.',
    generic: 'Ocurrió un error inesperado.',
  } satisfies Record<ServerErrorCode | 'connection' | 'roomsLoad' | 'rateLimited' | 'generic', string>,
};

export function errorMessage(code: string): string {
  return Object.prototype.hasOwnProperty.call(esCL.errors, code)
    ? (esCL.errors as Record<string, string>)[code]
    : esCL.errors.generic;
}
