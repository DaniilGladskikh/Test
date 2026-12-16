export type MatchStatus = "lobby" | "running" | "finished" | "cancelled";

export type RoundPhase = "countdown" | "waiting_signal" | "signal" | "results";

export type PlayerId = string;

export interface PlayerState {
  id: PlayerId;
  isBot: boolean;
  score: number;
  /** штраф к следующему раунду после фальстарта */
  lockoutNextRound: boolean;
}

export type PressOutcome =
  | { kind: "valid"; reactionMs: number }
  | { kind: "false_start" }
  | { kind: "too_fast"; reactionMs: number } // ниже человеческого порога
  | { kind: "ignored" }; // двойное нажатие, вне раунда и т. д.

export interface RoundResult {
  roundNumber: number;
  winnerId: PlayerId | null;
  perPlayer: Record<
    PlayerId,
    {
      outcome: PressOutcome["kind"] | "no_press";
      reactionMs: number | null;
      pointsDelta: number;
    }
  >;
  falseStarters: PlayerId[];
}
