import { GAME_CONFIG as C } from "./config";
import { Round } from "./round";
import type { MatchStatus, PlayerId, PlayerState, RoundResult } from "./types";

/** Сколько раундов подряд без победителя можно терпеть. */
const MAX_VOID_STREAK = 3;

export class Match {
  status: MatchStatus = "lobby";
  winnerId: PlayerId | null = null;
  currentRound: Round | null = null;
  readonly history: RoundResult[] = [];

  private players = new Map<PlayerId, PlayerState>();
  private disconnected = new Set<PlayerId>();
  private reactions = new Map<PlayerId, number[]>();
  private scoredRounds = 0; // раунды, в которых был победитель
  private voidStreak = 0; // раунды без победителя подряд
  private roundCounter = 0;

  constructor(readonly minRounds: number = C.minRounds) {
    if (minRounds < C.minRounds) {
      throw new Error(`minRounds must be >= ${C.minRounds}`);
    }
  }

  // ---------- лобби ----------

  addPlayer(id: PlayerId, isBot = false): void {
    if (this.status !== "lobby") throw new Error("Match already started");
    if (this.players.has(id)) throw new Error("Player already in match");
    if (this.players.size >= C.maxPlayers) throw new Error("Match is full");
    this.players.set(id, { id, isBot, score: 0, lockoutNextRound: false });
    this.reactions.set(id, []);
  }

  removePlayer(id: PlayerId): void {
    if (!this.players.has(id)) return;

    if (this.status === "lobby") {
      this.players.delete(id);
      this.reactions.delete(id);
      return;
    }

    if (this.status === "running") {
      this.disconnected.add(id);
      if (this.activePlayers().length < C.minPlayers) {
        this.status = "cancelled";
        this.currentRound = null;
      }
    }
  }

  start(): void {
    if (this.status !== "lobby") throw new Error("Match already started");
    if (this.players.size < C.minPlayers) {
      throw new Error(`Need at least ${C.minPlayers} players`);
    }
    this.status = "running";
  }

  // ---------- раунды ----------

  /** rtts: сглаженный пинг каждого игрока, замеренный сервером. */
  startRound(rtts: Record<PlayerId, number> = {}): Round {
    if (this.status !== "running") throw new Error("Match is not running");
    if (this.currentRound) throw new Error("Round already in progress");

    this.roundCounter++;
    this.currentRound = new Round(
      this.roundCounter,
      this.activePlayers().map((p) => ({
        id: p.id,
        rttMs: rtts[p.id] ?? 0,
        lockedOut: p.lockoutNextRound,
      })),
    );
    return this.currentRound;
  }

  finishRound(): RoundResult {
    if (this.status !== "running" || !this.currentRound) {
      throw new Error("No active round");
    }

    const result = this.currentRound.finish();
    this.currentRound = null;
    this.history.push(result);

    for (const [id, r] of Object.entries(result.perPlayer)) {
      const player = this.players.get(id)!;
      // очки не опускаются ниже нуля
      player.score = Math.max(0, player.score + r.pointsDelta);
      // блокировка действует только в раунде сразу после фальстарта
      player.lockoutNextRound = result.falseStarters.includes(id);
      if (r.outcome === "valid" && r.reactionMs !== null) {
        this.reactions.get(id)!.push(r.reactionMs);
      }
    }

    if (result.winnerId) {
      this.scoredRounds++;
      this.voidStreak = 0;
    } else {
      this.voidStreak++; // раунд переигрывается и в счёт не идёт
    }

    this.evaluate();
    return result;
  }

  // ---------- итоги ----------

  getPlayers(): PlayerState[] {
    return [...this.players.values()];
  }

  standings(): PlayerState[] {
    return this.getPlayers().sort((a, b) => b.score - a.score);
  }

  averageReaction(id: PlayerId): number | null {
    const list = this.reactions.get(id) ?? [];
    if (list.length === 0) return null;
    return list.reduce((s, x) => s + x, 0) / list.length;
  }

  // ---------- внутреннее ----------

  private activePlayers(): PlayerState[] {
    return this.getPlayers().filter((p) => !this.disconnected.has(p.id));
  }

  private leaders(): PlayerState[] {
    const max = Math.max(...this.getPlayers().map((p) => p.score));
    return this.getPlayers().filter((p) => p.score === max);
  }

  private evaluate(): void {
    // минимум раундов ещё не набран
    if (this.scoredRounds < this.minRounds) {
      if (this.voidStreak >= MAX_VOID_STREAK) this.status = "cancelled"; // все молчат
      return;
    }

    const leaders = this.leaders();
    if (leaders.length === 1) {
      this.finishMatch(leaders[0].id);
      return;
    }

    // ничья: играем доп. раунды, а если никто не нажимает, тайбрейк
    if (this.voidStreak >= MAX_VOID_STREAK) {
      this.finishMatch(this.tiebreak(leaders));
    }
  }

  /** Среди лидеров побеждает тот, у кого средняя реакция ниже. */
  private tiebreak(leaders: PlayerState[]): PlayerId | null {
    const scored = leaders
      .map((p) => ({ id: p.id, avg: this.averageReaction(p.id) ?? Infinity }))
      .sort((a, b) => a.avg - b.avg);

    if (scored[0].avg === Infinity) return null;
    if (scored[1] && scored[1].avg === scored[0].avg) return null;
    return scored[0].id;
  }

  private finishMatch(winnerId: PlayerId | null): void {
    this.winnerId = winnerId;
    this.status = "finished";
    this.currentRound = null;
  }
}
