import { historyRouter } from "./history";
import { router } from "./trpc";

export const appRouter = router({
  history: historyRouter,
});

export type AppRouter = typeof appRouter;
