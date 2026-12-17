import { GAME_CONFIG as C } from "../../game/config";
import { Match } from "../../game/match";
import type { PlayerId, RoundResult } from "../../game/types";

export type RoomMode = "solo" | "multiplayer";

export interface BotProfile {
  name: string;
  avgMs: number; // средняя реакция
  spreadMs: number; // разброс (стандартное отклонение)
}

export const BOT_PROFILES = {
  novice: { name: "Новичок", avgMs: 450, spreadMs: 60 },
  average: { name: "Средний", avgMs: 280, spreadMs: 40 },
  pro: { name: "Про", avgMs: 200, spreadMs: 25 },
} satisfies Record<string, BotProfile>;

export interface PlayerView {
  id: PlayerId;
  isBot: boolean;
  score: number;
}

export type RoomEvent =
  | { type: "players"; players: PlayerView[] }
  | { type: "roundStarting"; round: number }
  | { type: "signal" }
  | { type: "roundResult"; result: RoundResult; players: PlayerView[] }
  | { type: "matchFinished"; winnerId: PlayerId | null; players: PlayerView[] }
  | { type: "cancelled" };

export interface RoomOptions {
  id: string;
  mode: RoomMode;
  hostId: PlayerId;
  emit: (event: RoomEvent) => void;
  /** Монотонные часы сервера, мс. */
  now?: () => number;
  random?: () => number;
  resultPauseMs?: number;
  botProfile?: BotProfile;
}

/** Нормальное распределение (Box-Muller). */
function gaussian(rng: () => number, mean: number, sd: number): number {
  const u = 1 - rng();
  const v = rng();
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export class Room {
  readonly id: string;
  readonly mode: RoomMode;
  readonly hostId: PlayerId;
  readonly match = new Match();

  private bots = new Map<PlayerId, BotProfile>();
  private rtts: Record<PlayerId, number> = {};
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private botCounter = 0;

  private emit: (e: RoomEvent) => void;
  private now: () => number;
  private random: () => number;
  private resultPauseMs: number;
  private botProfile: BotProfile;

  constructor(opts: RoomOptions) {
    this.id = opts.id;
    this.mode = opts.mode;
    this.hostId = opts.hostId;
    this.emit = opts.emit;
    this.now = opts.now ?? (() => performance.now());
    this.random = opts.random ?? Math.random;
    this.resultPauseMs = opts.resultPauseMs ?? 3000;
    this.botProfile = opts.botProfile ?? BOT_PROFILES.average;
  }

  // ---------- лобби ----------

  players(): PlayerView[] {
    return this.match
      .getPlayers()
      .map((p) => ({ id: p.id, isBot: p.isBot, score: p.score }));
  }

  join(playerId: PlayerId): void {
    const humans = this.players().filter((p) => !p.isBot).length;
    if (this.mode === "solo" && humans >= 1) {
      throw new Error("Solo room is for one player");
    }
    this.match.addPlayer(playerId); // кинет ошибку, если комната полна или матч начался
    this.emit({ type: "players", players: this.players() });
  }

  /** Замер пинга игрока (сглаженное значение приходит из сетевого слоя). */
  setRtt(playerId: PlayerId, rttMs: number): void {
    this.rtts[playerId] = rttMs;
  }

  /** Бот в пустой слот. */
  addBot(): void {
    const id = `bot-${++this.botCounter}`;
    this.match.addPlayer(id, true);
    this.bots.set(id, this.botProfile);
  }
  botProfileOf(id: PlayerId): BotProfile | undefined {
    return this.bots.get(id);
  }

  start(requesterId: PlayerId): void {
    if (requesterId !== this.hostId) throw new Error("Only host can start");

    // solo: человек + бот; multiplayer: боты добивают до минимума игроков
    if (this.mode === "solo") {
      this.addBot();
    } else {
      while (this.match.getPlayers().length < C.minPlayers) this.addBot();
    }

    this.match.start();
    this.emit({ type: "players", players: this.players() });
    this.nextRound();
  }

  // ---------- игра ----------

  /** Нажатие игрока. Время фиксируется здесь, на сервере. */
  press(playerId: PlayerId): void {
    const round = this.match.currentRound;
    if (!round) return; // нажатие вне раунда
    round.press(playerId, this.now());
    if (round.isComplete()) this.endRound();
  }

  leave(playerId: PlayerId): void {
    this.match.removePlayer(playerId);

    if (this.match.status === "cancelled") {
      this.clearTimers();
      this.emit({ type: "cancelled" });
      return;
    }
    if (this.match.status === "lobby") {
      this.emit({ type: "players", players: this.players() });
      return;
    }
    const round = this.match.currentRound;
    if (round && round.isComplete()) this.endRound();
  }

  dispose(): void {
    this.clearTimers();
  }

  // ---------- внутреннее ----------

  private nextRound(): void {
    if (this.match.status !== "running" || this.match.currentRound) return;

    const round = this.match.startRound(this.rtts);
    this.emit({ type: "roundStarting", round: round.roundNumber });

    // случайную задержку выбирает сервер, клиент о ней не знает
    const delay =
      C.signalDelayMin + this.random() * (C.signalDelayMax - C.signalDelayMin);

    this.after(delay, () => {
      // сначала фиксируем время сигнала, потом рассылаем его
      round.startSignal(this.now());
      this.emit({ type: "signal" });

      for (const [botId, profile] of this.bots) {
        const reaction = Math.max(
          C.minHumanReactionMs + 20,
          gaussian(this.random, profile.avgMs, profile.spreadMs),
        );
        this.after(reaction, () => this.press(botId));
      }

      this.after(C.roundTimeout, () => this.endRound());
    });
  }

  private endRound(): void {
    this.clearTimers(); // сигнал, боты, таймаут этого раунда
    const result = this.match.finishRound();
    this.emit({ type: "roundResult", result, players: this.players() });

    if (this.match.status === "running") {
      this.after(this.resultPauseMs, () => this.nextRound());
    } else if (this.match.status === "finished") {
      this.emit({
        type: "matchFinished",
        winnerId: this.match.winnerId,
        players: this.players(),
      });
    } else {
      this.emit({ type: "cancelled" });
    }
  }

  private after(ms: number, fn: () => void): void {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
  }

  private clearTimers(): void {
    this.timers.forEach(clearTimeout);
    this.timers.clear();
  }
}
