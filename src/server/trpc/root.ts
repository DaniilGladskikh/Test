import { historyRouter } from "./history";
import { leaderboardRouter } from "./leaderboard";
import { router } from "./trpc";

export const appRouter = router({
  history: historyRouter,
  leaderboard: leaderboardRouter,
});

export type AppRouter = typeof appRouter;
