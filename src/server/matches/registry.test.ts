import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { RoomRegistry } from "./registry";
import type { RoomEvent } from "./room";

function setup() {
  const sent: { roomId: string; event: RoomEvent }[] = [];
  const registry = new RoomRegistry(
    (roomId, event) => sent.push({ roomId, event }),
    { random: () => 0, resultPauseMs: 100 },
  );
  return { registry, sent };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("RoomRegistry: создание и вход", () => {
  it("создаёт комнату с кодом из 5 символов, хост внутри", () => {
    const { registry } = setup();
    const room = registry.createRoom("h", "multiplayer");
    expect(room.id).toHaveLength(5);
    expect(room.players().map((p) => p.id)).toEqual(["h"]);
    expect(registry.roomOf("h")).toBe(room);
  });

  it("вход по коду не зависит от регистра", () => {
    const { registry } = setup();
    const room = registry.createRoom("h", "multiplayer");
    registry.joinRoom(room.id.toLowerCase(), "x");
    expect(room.players()).toHaveLength(2);
  });

  it("несуществующий код: ошибка", () => {
    const { registry } = setup();
    expect(() => registry.joinRoom("NOPE1", "x")).toThrow("not found");
  });

  it("в комнату не пускает шестого игрока", () => {
    const { registry } = setup();
    const room = registry.createRoom("p1", "multiplayer");
    for (const id of ["p2", "p3", "p4", "p5"]) registry.joinRoom(room.id, id);
    expect(() => registry.joinRoom(room.id, "p6")).toThrow("full");
    expect(room.players()).toHaveLength(5);
  });

  it("игрок не может быть в двух комнатах сразу", () => {
    const { registry } = setup();
    const a = registry.createRoom("h1", "multiplayer");
    registry.createRoom("h2", "multiplayer");
    expect(() => registry.joinRoom(a.id, "h2")).toThrow("already");
    expect(() => registry.createRoom("h1", "solo")).toThrow("already");
  });

  it("в solo-комнату второй человек не входит, и состояние остаётся чистым", () => {
    const { registry } = setup();
    const room = registry.createRoom("h", "solo");
    expect(() => registry.joinRoom(room.id, "x")).toThrow();
    expect(registry.roomOf("x")).toBeUndefined();
  });
});

describe("RoomRegistry: выход и уборка", () => {
  it("хост вышел из лобби: комната закрыта, остальные получают cancelled", () => {
    const { registry, sent } = setup();
    const room = registry.createRoom("h", "multiplayer");
    registry.joinRoom(room.id, "x");
    registry.leave("h");
    expect(registry.get(room.id)).toBeUndefined();
    expect(registry.roomOf("x")).toBeUndefined();
    expect(sent.some((s) => s.event.type === "cancelled")).toBe(true);
  });

  it("обычный игрок вышел из лобби: комната остаётся", () => {
    const { registry } = setup();
    const room = registry.createRoom("h", "multiplayer");
    registry.joinRoom(room.id, "x");
    registry.leave("x");
    expect(registry.get(room.id)).toBe(room);
    expect(room.players().map((p) => p.id)).toEqual(["h"]);
  });

  it("после выхода игрок может создать новую комнату", () => {
    const { registry } = setup();
    const room = registry.createRoom("h", "solo");
    registry.leave("h");
    expect(registry.size()).toBe(0);
    expect(() => registry.createRoom("h", "solo")).not.toThrow();
    expect(registry.get(room.id)?.id ?? "new").toBeDefined();
  });

  it("выход из solo посреди матча отменяет матч и удаляет комнату", () => {
    const { registry, sent } = setup();
    const room = registry.createRoom("h", "solo");
    room.start("h");
    registry.leave("h");
    expect(registry.size()).toBe(0);
    expect(sent.some((s) => s.event.type === "cancelled")).toBe(true);
  });

  it("события комнаты уходят в broadcast с кодом комнаты", () => {
    const { registry, sent } = setup();
    const room = registry.createRoom("h", "multiplayer");
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.every((s) => s.roomId === room.id)).toBe(true);
  });
});
