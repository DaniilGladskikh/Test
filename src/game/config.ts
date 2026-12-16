export const GAME_CONFIG = {
  minPlayers: 2,
  maxPlayers: 5,
  minRounds: 5,

  // случайная задержка до сигнала, мс
  signalDelayMin: 2000,
  signalDelayMax: 6000,

  // сколько ждём нажатий после сигнала, мс
  roundTimeout: 3000,

  // реакция ниже порога = нечеловеческая, считается нарушением
  minHumanReactionMs: 100,

  // максимум компенсации пинга, мс
  maxRttCompensationMs: 150,

  // штраф за фальстарт
  falseStartPenaltyPoints: 1,
  falseStartLockoutMs: 500, // блокировка ввода в следующем раунде
} as const;
