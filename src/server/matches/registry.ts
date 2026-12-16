import type { PlayerId } from "../../game/types";
import { Room, type RoomEvent, type RoomMode, type RoomOptions } from "./room";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // без похожих символов
const CODE_LENGTH = 5;

type RoomDefaults = Partial<
  Omit<RoomOptions, "id" | "mode" | "hostId" | "emit">
>;

export class RoomRegistry {
  private rooms = new Map<string, Room>();
  private members = new Map<string, Set<PlayerId>>(); // люди в комнате
  private playerRoom = new Map<PlayerId, string>(); // игрок -> код комнаты

  constructor(
    private broadcast: (roomId: string, event: RoomEvent) => void,
    private roomDefaults: RoomDefaults = {},
    private random: () => number = Math.random,
  ) {}

  createRoom(hostId: PlayerId, mode: RoomMode): Room {
    if (this.playerRoom.has(hostId))
      throw new Error("Player already in a room");

    const id = this.generateCode();
    const room = new Room({
      ...this.roomDefaults,
      id,
      mode,
      hostId,
      emit: (e) => this.handleEvent(id, e),
    });

    this.rooms.set(id, room);
    this.members.set(id, new Set());
    try {
      this.addMember(room, hostId);
    } catch (err) {
      this.closeRoom(id);
      throw err;
    }
    return room;
  }

  /**
   * Вход по коду. Проверка мест и вход выполняются синхронно,
   * поэтому двое не могут занять последний слот одновременно.
   */
  joinRoom(code: string, playerId: PlayerId): Room {
    const room = this.rooms.get(code.trim().toUpperCase());
    if (!room) throw new Error("Room not found");
    if (this.playerRoom.has(playerId))
      throw new Error("Player already in a room");
    this.addMember(room, playerId);
    return room;
  }

  leave(playerId: PlayerId): void {
    const id = this.playerRoom.get(playerId);
    if (!id) return;
    this.playerRoom.delete(playerId);

    const room = this.rooms.get(id);
    if (!room) return;
    const members = this.members.get(id)!;
    members.delete(playerId);

    // хост ушёл из лобби: комната закрывается
    if (room.match.status === "lobby" && playerId === room.hostId) {
      this.broadcast(id, { type: "cancelled" });
      this.closeRoom(id);
      return;
    }

    room.leave(playerId); // может сам закрыть комнату через событие cancelled
    if (this.rooms.has(id) && members.size === 0) this.closeRoom(id);
  }

  get(code: string): Room | undefined {
    return this.rooms.get(code.trim().toUpperCase());
  }

  roomOf(playerId: PlayerId): Room | undefined {
    const id = this.playerRoom.get(playerId);
    return id ? this.rooms.get(id) : undefined;
  }

  size(): number {
    return this.rooms.size;
  }

  // ---------- внутреннее ----------

  private addMember(room: Room, playerId: PlayerId): void {
    room.join(playerId); // кинет ошибку, если комната полна или матч идёт
    this.members.get(room.id)!.add(playerId);
    this.playerRoom.set(playerId, room.id);
  }

  private handleEvent(id: string, event: RoomEvent): void {
    this.broadcast(id, event);
    if (event.type === "matchFinished" || event.type === "cancelled") {
      this.closeRoom(id);
    }
  }

  private closeRoom(id: string): void {
    this.rooms.get(id)?.dispose();
    for (const p of this.members.get(id) ?? []) this.playerRoom.delete(p);
    this.members.delete(id);
    this.rooms.delete(id);
  }

  private generateCode(): string {
    for (;;) {
      let code = "";
      for (let i = 0; i < CODE_LENGTH; i++) {
        code += CODE_ALPHABET[Math.floor(this.random() * CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
  }
}
