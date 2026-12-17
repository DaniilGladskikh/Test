import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { bot, match, matchPlayer, round, roundResult } from "../db/schema";
import { protectedProcedure, router } from "./trpc";

export const historyRouter = router({
  /** Мои последние матчи. */
  list: protectedProcedure
    .input(
      z
        .object({ limit: z.number().int().min(1).max(50).default(20) })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;

      const mine = await db
        .select({
          matchId: match.id,
          mode: match.mode,
          createdAt: match.createdAt,
          score: matchPlayer.score,
          place: matchPlayer.place,
        })
        .from(matchPlayer)
        .innerJoin(match, eq(match.id, matchPlayer.matchId))
        .where(
          and(eq(matchPlayer.userId, userId), eq(match.status, "finished")),
        )
        .orderBy(desc(match.createdAt))
        .limit(input?.limit ?? 20);

      if (mine.length === 0) return [];

      // соперники по этим матчам
      const rivals = await db
        .select({
          matchId: matchPlayer.matchId,
          userId: matchPlayer.userId,
          botName: bot.name,
          score: matchPlayer.score,
        })
        .from(matchPlayer)
        .leftJoin(bot, eq(bot.id, matchPlayer.botId))
        .where(
          inArray(
            matchPlayer.matchId,
            mine.map((m) => m.matchId),
          ),
        );

      return mine.map((m) => ({
        ...m,
        won: m.place === 1,
        opponents: rivals
          .filter((r) => r.matchId === m.matchId && r.userId !== userId)
          .map((r) => ({
            name: r.botName ? `Бот (${r.botName})` : "Игрок",
            score: r.score,
          })),
      }));
    }),

  /** Детали матча по раундам. Доступны только участнику. */
  details: protectedProcedure
    .input(z.object({ matchId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;

      const players = await db
        .select({
          id: matchPlayer.id,
          userId: matchPlayer.userId,
          botName: bot.name,
          score: matchPlayer.score,
          place: matchPlayer.place,
        })
        .from(matchPlayer)
        .leftJoin(bot, eq(bot.id, matchPlayer.botId))
        .where(eq(matchPlayer.matchId, input.matchId));

      if (!players.some((p) => p.userId === userId)) return null;

      const label = (p: (typeof players)[number]) =>
        p.userId === userId ? "Вы" : p.botName ? `Бот (${p.botName})` : "Игрок";

      const rounds = await db
        .select({
          number: round.number,
          winnerId: round.winnerMatchPlayerId,
          matchPlayerId: roundResult.matchPlayerId,
          outcome: roundResult.outcome,
          reactionMs: roundResult.reactionMs,
        })
        .from(round)
        .innerJoin(roundResult, eq(roundResult.roundId, round.id))
        .where(eq(round.matchId, input.matchId))
        .orderBy(round.number);

      return {
        players: players.map((p) => ({
          id: p.id,
          label: label(p),
          score: p.score,
          place: p.place,
        })),
        rounds: rounds.map((r) => ({
          number: r.number,
          player: players.find((p) => p.id === r.matchPlayerId)!.id,
          won: r.winnerId === r.matchPlayerId,
          outcome: r.outcome,
          reactionMs: r.reactionMs,
        })),
      };
    }),
});
