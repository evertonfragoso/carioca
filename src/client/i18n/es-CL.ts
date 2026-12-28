import type { BotLevel, ServerMessage } from '../../shared/types.js';

type ServerErrorCode = Extract<ServerMessage, { type: 'error' }>['code'];

const botLevels = {
  easy: 'Fácil',
  medium: 'Medio',
  hard: 'Difícil',
} satisfies Record<BotLevel, string>;

export const esCL = {
  appTitle: 'Carioca',
  actions: {
    refresh: 'Actualizar',
    join: 'Unirse',
    createRoom: 'Crear sala',
    addBot: 'Agregar bot',
    startGame: 'Iniciar partida',
    retry: 'Reintentar',
    leave: 'Salir',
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
    publicRoom: 'Sala pública',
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
    botSeat: (level: BotLevel) => `Bot (${botLevels[level]})`,
    botLevelLabel: 'Nivel del bot',
    needPlayers: 'Se necesitan al menos 2 jugadores.',
    waitingHost: 'Esperando que el anfitrión inicie la partida.',
  },
  botLevels,
  game: {
    title: 'Partida iniciada',
    placeholder: 'La mesa de juego estará disponible pronto.',
    round: (number: number) => `Ronda ${number}`,
  },
  validation: {
    nicknameRequired: 'Ingresa un apodo.',
    codeRequired: 'Ingresa un código de sala.',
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
    generic: 'Ocurrió un error inesperado.',
  } satisfies Record<ServerErrorCode | 'connection' | 'roomsLoad' | 'generic', string>,
};

export function errorMessage(code: string): string {
  return Object.prototype.hasOwnProperty.call(esCL.errors, code)
    ? (esCL.errors as Record<string, string>)[code]
    : esCL.errors.generic;
}
