import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Room, type RoomEvent, type RoomMode } from "./room";

function last<T extends RoomEvent["type"]>(events: RoomEvent[], type: T) {
  return [...events].reverse().find((e) => e.type === type) as
    | Extract<RoomEvent, { type: T }>
    | undefined;
}

function setup(
  opts: { mode?: RoomMode; botAvg?: number; autoPress?: boolean } = {},
) {
  const events: RoomEvent[] = [];
  const holder: { room?: Room } = {};
  const room = new Room({
    id: "r1",
    mode: opts.mode ?? "solo",
    hostId: "h",
    now: () => Date.now(),
    random: () => 0, // задержка сигнала = минимум (2000 мс)
    resultPauseMs: 100,
    botProfile: { name: "test", avgMs: opts.botAvg ?? 1000, spreadMs: 0 },
    emit: (e) => {
      events.push(e);
      // человек нажимает через 300 мс после каждого сигнала
      if (opts.autoPress && e.type === "signal") {
        setTimeout(() => holder.room!.press("h"), 300);
      }
    },
  });
  holder.room = room;
  room.join("h");
  return { room, events };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("Room: старт", () => {
  it("solo: к человеку добавляется один бот", () => {
    const { room, events } = setup();
    room.start("h");
    const players = room.players();
    expect(players).toHaveLength(2);
    expect(players.filter((p) => p.isBot)).toHaveLength(1);
    expect(last(events, "roundStarting")?.round).toBe(1);
  });

  it("multiplayer: бот добивает комнату до минимума игроков", () => {
    const { room } = setup({ mode: "multiplayer" });
    room.start("h");
    expect(room.players()).toHaveLength(2);
  });

  it("стартовать может только хост", () => {
    const { room } = setup({ mode: "multiplayer" });
    room.join("x");
    expect(() => room.start("x")).toThrow("host");
  });

  it("в solo нельзя добавить второго человека", () => {
    const { room } = setup();
    expect(() => room.join("x")).toThrow();
  });
});

describe("Room: раунд", () => {
  it("сигнал приходит после задержки, выбранной сервером", () => {
    const { room, events } = setup();
    room.start("h");
    vi.advanceTimersByTime(1999);
    expect(last(events, "signal")).toBeUndefined();
    vi.advanceTimersByTime(1);
    expect(last(events, "signal")).toBeDefined();
  });

  it("человек быстрее бота выигрывает раунд", () => {
    const { room, events } = setup();
    room.start("h");
    vi.advanceTimersByTime(2000); // сигнал
    vi.advanceTimersByTime(300);
    room.press("h");
    vi.advanceTimersByTime(700); // бот нажимает на 1000 мс
    const result = last(events, "roundResult")!.result;
    expect(result.winnerId).toBe("h");
    expect(result.perPlayer.h.reactionMs).toBeCloseTo(300, 0);
  });

  it("нажатие до сигнала: фальстарт", () => {
    const { room, events } = setup();
    room.start("h");
    vi.advanceTimersByTime(500);
    room.press("h");
    vi.advanceTimersByTime(2500); // сигнал на 2000, бот на 3000
    const result = last(events, "roundResult")!.result;
    expect(result.falseStarters).toEqual(["h"]);
    expect(result.winnerId).toBe("bot-1");
  });

  it("если никто не нажал, раунд заканчивается по таймауту без победителя", () => {
    const { room, events } = setup({ botAvg: 5000 });
    room.start("h");
    vi.advanceTimersByTime(5000); // сигнал 2000 + таймаут 3000
    expect(last(events, "roundResult")!.result.winnerId).toBeNull();
  });
});

describe("Room: матч целиком", () => {
  it("человек выигрывает все раунды и матч завершается", () => {
    const { room, events } = setup({ autoPress: true });
    room.start("h");
    vi.advanceTimersByTime(60_000);
    const finished = last(events, "matchFinished");
    expect(finished?.winnerId).toBe("h");
    expect(room.match.status).toBe("finished");
  });

  it("выход человека из solo отменяет матч", () => {
    const { room, events } = setup();
    room.start("h");
    room.leave("h");
    expect(last(events, "cancelled")).toBeDefined();
    const before = events.length;
    vi.advanceTimersByTime(20_000);
    expect(events.length).toBe(before);
  });
});
