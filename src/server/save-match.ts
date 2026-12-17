import { and, eq, inArray } from "drizzle-orm";
import { db } from "./db";
import { bot, match, matchPlayer, round, roundResult } from "./db/schema";
import { user } from "./db/auth-schema";
import type { MatchSnapshot } from "./matches/snapshot";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function findOrCreateBot(
  tx: Tx,
  b: { name: string; avgMs: number; spreadMs: number },
) {
  const avg = Math.round(b.avgMs);
  const spread = Math.round(b.spreadMs);
  const [found] = await tx
    .select({ id: bot.id })
    .from(bot)
    .where(
      and(
        eq(bot.name, b.name),
        eq(bot.avgReactionMs, avg),
        eq(bot.spreadMs, spread),
      ),
    )
    .limit(1);
  if (found) return found.id;

  const [created] = await tx
    .insert(bot)
    .values({ name: b.name, avgReactionMs: avg, spreadMs: spread })
    .returning({ id: bot.id });
  return created.id;
}

export async function saveMatch(s: MatchSnapshot): Promise<string> {
  return db.transaction(async (tx) => {
    // гость или зарегистрированный: берём из таблицы user
    const humanIds = s.players.filter((p) => !p.isBot).map((p) => p.id);
    const users = humanIds.length
      ? await tx
          .select({ id: user.id, isAnonymous: user.isAnonymous })
          .from(user)
          .where(inArray(user.id, humanIds))
      : [];
    const isGuest = new Map(users.map((u) => [u.id, !!u.isAnonymous]));

    const [m] = await tx
      .insert(match)
      .values({
        mode: s.mode,
        status: "finished",
        minRounds: s.minRounds,
        winnerPlayerId: s.winnerId,
        finishedAt: new Date(),
      })
      .returning({ id: match.id });

    // id игрока в комнате -> id строки match_player
    const rowId = new Map<string, string>();
    for (const p of s.players) {
      const [row] = await tx
        .insert(matchPlayer)
        .values({
          matchId: m.id,
          userId: p.isBot ? null : p.id,
          botId: p.isBot && p.bot ? await findOrCreateBot(tx, p.bot) : null,
          isGuest: p.isBot ? false : (isGuest.get(p.id) ?? true),
          score: p.score,
          place: p.place,
        })
        .returning({ id: matchPlayer.id });
      rowId.set(p.id, row.id);
    }

    for (const r of s.rounds) {
      const [rr] = await tx
        .insert(round)
        .values({
          matchId: m.id,
          number: r.roundNumber,
          winnerMatchPlayerId: r.winnerId ? rowId.get(r.winnerId) : null,
        })
        .returning({ id: round.id });

      const rows = Object.entries(r.perPlayer).map(([pid, res]) => ({
        roundId: rr.id,
        matchPlayerId: rowId.get(pid)!,
        outcome: res.outcome,
        reactionMs: res.reactionMs,
        pointsDelta: res.pointsDelta,
      }));
      if (rows.length) await tx.insert(roundResult).values(rows);
    }

    return m.id;
  });
}
