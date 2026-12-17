import type { PlayerId, RoundResult } from "../../game/types";
import type { BotProfile, Room, RoomMode } from "./room";

export interface MatchSnapshot {
  mode: RoomMode;
  minRounds: number;
  winnerId: PlayerId | null;
  players: {
    id: PlayerId;
    isBot: boolean;
    score: number;
    place: number;
    bot?: BotProfile;
  }[];
  rounds: RoundResult[];
}

export function snapshotMatch(room: Room): MatchSnapshot {
  const standings = room.match.standings();
  return {
    mode: room.mode,
    minRounds: room.match.minRounds,
    winnerId: room.match.winnerId,
    players: standings.map((p) => ({
      id: p.id,
      isBot: p.isBot,
      score: p.score,
      // при равенстве очков место одинаковое
      place: standings.filter((o) => o.score > p.score).length + 1,
      bot: room.botProfileOf(p.id),
    })),
    rounds: [...room.match.history],
  };
}
