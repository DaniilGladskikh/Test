import { GAME_CONFIG as C } from "./config";
import type { PlayerId, PressOutcome, RoundResult } from "./types";

export interface RoundPlayerInput {
  id: PlayerId;
  rttMs: number; // сглаженный пинг, замеренный сервером
  lockedOut: boolean; // был фальстарт в прошлом раунде
}

type Entry = { outcome: PressOutcome; order: number };

export class Round {
  phase: "waiting_signal" | "signal" | "results" = "waiting_signal";

  private signalAt: number | null = null;
  private entries = new Map<PlayerId, Entry>();
  private counter = 0;
  private players: Map<PlayerId, RoundPlayerInput>;

  constructor(
    readonly roundNumber: number,
    players: RoundPlayerInput[],
  ) {
    this.players = new Map(players.map((p) => [p.id, p]));
  }

  /** Сервер разослал сигнал. nowMs берётся из монотонных часов сервера. */
  startSignal(nowMs: number): void {
    if (this.phase !== "waiting_signal") {
      throw new Error("Signal already started");
    }
    this.signalAt = nowMs;
    this.phase = "signal";
  }

  /** Нажатие игрока. nowMs: момент ПОЛУЧЕНИЯ нажатия сервером. */
  press(playerId: PlayerId, nowMs: number): PressOutcome {
    const player = this.players.get(playerId);
    if (!player || this.phase === "results" || this.entries.has(playerId)) {
      return { kind: "ignored" };
    }

    let outcome: PressOutcome;

    if (this.phase === "waiting_signal") {
      outcome = { kind: "false_start" };
    } else {
      const elapsed = nowMs - this.signalAt!;

      // штраф прошлого раунда: ввод заблокирован в начале раунда
      if (player.lockedOut && elapsed < C.falseStartLockoutMs) {
        return { kind: "ignored" };
      }

      const compensation = Math.min(player.rttMs / 2, C.maxRttCompensationMs);
      const reactionMs = Math.max(0, elapsed - compensation);

      outcome =
        reactionMs < C.minHumanReactionMs
          ? { kind: "too_fast", reactionMs }
          : { kind: "valid", reactionMs };
    }

    this.entries.set(playerId, { outcome, order: this.counter++ });
    return outcome;
  }

  /** Все игроки уже что-то нажали, ждать таймаут не нужно. */
  isComplete(): boolean {
    return this.entries.size === this.players.size;
  }

  /** Завершает раунд (по таймауту или когда isComplete). */
  finish(): RoundResult {
    this.phase = "results";

    const valid = [...this.entries.entries()]
      .filter(([, e]) => e.outcome.kind === "valid")
      .sort(([, a], [, b]) => {
        const ra = (a.outcome as { reactionMs: number }).reactionMs;
        const rb = (b.outcome as { reactionMs: number }).reactionMs;
        return ra - rb || a.order - b.order; // при равенстве: кто раньше пришёл
      });

    const winnerId = valid.length > 0 ? valid[0][0] : null;
    const perPlayer: RoundResult["perPlayer"] = {};
    const falseStarters: string[] = [];

    for (const id of this.players.keys()) {
      const entry = this.entries.get(id);
      if (!entry) {
        perPlayer[id] = {
          outcome: "no_press",
          reactionMs: null,
          pointsDelta: 0,
        };
        continue;
      }
      const o = entry.outcome;
      const reactionMs = "reactionMs" in o ? o.reactionMs : null;

      let pointsDelta = 0;
      if (o.kind === "false_start") {
        pointsDelta = -C.falseStartPenaltyPoints;
        falseStarters.push(id);
      } else if (id === winnerId) {
        pointsDelta = 1;
      }
      perPlayer[id] = { outcome: o.kind, reactionMs, pointsDelta };
    }

    return {
      roundNumber: this.roundNumber,
      winnerId,
      perPlayer,
      falseStarters,
    };
  }
}
