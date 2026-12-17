import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { publicProcedure, router } from "./trpc";

const MIN_MATCHES = 3;

export const leaderboardRouter = router({
  top: publicProcedure
    .input(
      z
        .object({ limit: z.number().int().min(1).max(100).default(20) })
        .optional(),
    )
    .query(async ({ input }) => {
      const limit = input?.limit ?? 20;

      const rows = await db.execute(sql`
        WITH stats AS (
          SELECT
            mp.user_id,
            COUNT(*)                                   AS matches,
            COUNT(*) FILTER (WHERE mp.place = 1)       AS wins,
            SUM(mp.score)                              AS points
          FROM match_player mp
          JOIN match m ON m.id = mp.match_id
          WHERE m.status = 'finished'
            AND mp.bot_id IS NULL
            AND mp.is_guest = false
            AND mp.user_id IS NOT NULL
          GROUP BY mp.user_id
          HAVING COUNT(*) >= ${MIN_MATCHES}
        ),
        reactions AS (
          SELECT
            mp.user_id,
            AVG(rr.reaction_ms) AS avg_ms,
            MIN(rr.reaction_ms) AS best_ms
          FROM round_result rr
          JOIN match_player mp ON mp.id = rr.match_player_id
          WHERE rr.outcome = 'valid'
          GROUP BY mp.user_id
        )
        SELECT
          u.username,
          u.name,
          s.matches::int,
          s.wins::int,
          s.points::int,
          ROUND(r.avg_ms)::int  AS avg_ms,
          ROUND(r.best_ms)::int AS best_ms
        FROM stats s
        JOIN "user" u ON u.id = s.user_id
        LEFT JOIN reactions r ON r.user_id = s.user_id
        ORDER BY s.wins DESC, r.avg_ms ASC NULLS LAST, s.points DESC
        LIMIT ${limit}
      `);

      return rows.rows.map((r, i) => ({
        rank: i + 1,
        name: (r.username ?? r.name) as string,
        matches: r.matches as number,
        wins: r.wins as number,
        points: r.points as number,
        avgMs: r.avg_ms as number | null,
        bestMs: r.best_ms as number | null,
      }));
    }),
});
