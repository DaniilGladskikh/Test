import {
  pgTable,
  text,
  integer,
  timestamp,
  boolean,
  real,
  uuid,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const matchStatus = [
  "lobby",
  "running",
  "finished",
  "cancelled",
] as const;

export const bot = pgTable("bot", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  avgReactionMs: integer("avg_reaction_ms").notNull(),
  spreadMs: integer("spread_ms").notNull(),
});

export const match = pgTable(
  "match",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    mode: text("mode", { enum: ["solo", "multiplayer"] }).notNull(),
    status: text("status", { enum: matchStatus }).notNull(),
    minRounds: integer("min_rounds").notNull().default(5),
    winnerPlayerId: text("winner_player_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    finishedAt: timestamp("finished_at"),
  },
  (t) => [index("match_status_idx").on(t.status)],
);

/** Участник матча: пользователь, гость или бот. */
export const matchPlayer = pgTable(
  "match_player",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => match.id, { onDelete: "cascade" }),
    // id пользователя Better-auth (в том числе гостя) или null для бота
    userId: text("user_id"),
    botId: uuid("bot_id").references(() => bot.id),
    isGuest: boolean("is_guest").notNull().default(false),
    score: integer("score").notNull().default(0),
    place: integer("place"),
  },
  (t) => [
    index("match_player_match_idx").on(t.matchId),
    index("match_player_user_idx").on(t.userId),
  ],
);

export const round = pgTable(
  "round",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    matchId: uuid("match_id")
      .notNull()
      .references(() => match.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    winnerMatchPlayerId: uuid("winner_match_player_id"),
    signalAt: timestamp("signal_at"),
  },
  (t) => [uniqueIndex("round_match_number_idx").on(t.matchId, t.number)],
);

export const roundResult = pgTable(
  "round_result",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    roundId: uuid("round_id")
      .notNull()
      .references(() => round.id, { onDelete: "cascade" }),
    matchPlayerId: uuid("match_player_id")
      .notNull()
      .references(() => matchPlayer.id, { onDelete: "cascade" }),
    outcome: text("outcome", {
      enum: ["valid", "false_start", "too_fast", "ignored", "no_press"],
    }).notNull(),
    reactionMs: real("reaction_ms"),
    pointsDelta: integer("points_delta").notNull().default(0),
  },
  (t) => [index("round_result_round_idx").on(t.roundId)],
);
