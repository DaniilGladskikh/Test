import type { IncomingMessage } from "http";
import { WebSocketServer, WebSocket } from "ws";
import { z } from "zod";
import { auth } from "./auth";
import { RoomRegistry } from "./matches/registry";
import type { RoomEvent } from "./matches/room";
import { snapshotMatch } from "./matches/snapshot";
import { saveMatch } from "./save-match";

const PORT = Number(process.env.WS_PORT ?? 3001);
const ALLOWED_ORIGINS = (
  process.env.WS_ALLOWED_ORIGINS ?? "http://localhost:3000"
).split(",");

const PING_EVERY_MS = 2000;
const MAX_MESSAGES_PER_SECOND = 30;

interface Client {
  ws: WebSocket;
  userId: string;
  name: string;
  rtts: number[]; // последние замеры
  pending: Map<string, number>; // id пинга -> время отправки (часы сервера)
  windowStart: number;
  messageCount: number;
}

const clients = new Map<string, Client>(); // userId -> клиент
const roomMembers = new Map<string, Set<string>>(); // код комнаты -> userId
const sessions = new WeakMap<
  IncomingMessage,
  { userId: string; name: string }
>();

function send(ws: WebSocket, data: unknown) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}

function broadcast(roomId: string, event: RoomEvent) {
  for (const userId of roomMembers.get(roomId) ?? []) {
    const c = clients.get(userId);
    if (c) send(c.ws, { type: "event", event });
  }

  if (event.type === "matchFinished") {
    // снимок делаем сразу: после рассылки комната удаляется
    const room = registry.get(roomId);
    if (room) {
      const snapshot = snapshotMatch(room);
      saveMatch(snapshot).catch((e) => console.error("saveMatch failed", e));
    }
  }

  // комната закрылась, рассылать больше некому
  if (event.type === "matchFinished" || event.type === "cancelled") {
    roomMembers.delete(roomId);
  }
}

const registry = new RoomRegistry(broadcast);

function medianRtt(c: Client): number {
  if (c.rtts.length === 0) return 0;
  const sorted = [...c.rtts].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function applyRtt(c: Client) {
  registry.roomOf(c.userId)?.setRtt(c.userId, medianRtt(c));
}

const Msg = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("create"),
    mode: z.enum(["solo", "multiplayer"]),
  }),
  z.object({ type: z.literal("join"), code: z.string().max(10) }),
  z.object({ type: z.literal("start") }),
  z.object({ type: z.literal("press") }),
  z.object({ type: z.literal("leave") }),
  z.object({ type: z.literal("pong"), id: z.string().max(50) }),
]);

function handle(c: Client, raw: string) {
  const parsed = Msg.safeParse(JSON.parse(raw));
  if (!parsed.success) throw new Error("Bad message");
  const msg = parsed.data;

  switch (msg.type) {
    case "pong": {
      // принимаем только ответ на пинг, который сервер реально отправил
      const sentAt = c.pending.get(msg.id);
      if (sentAt === undefined) return;
      c.pending.delete(msg.id);
      c.rtts.push(performance.now() - sentAt);
      if (c.rtts.length > 5) c.rtts.shift();
      applyRtt(c);
      return;
    }
    case "create": {
      const room = registry.createRoom(c.userId, msg.mode);
      roomMembers.set(room.id, new Set([c.userId]));
      applyRtt(c);
      send(c.ws, {
        type: "joined",
        roomId: room.id,
        mode: room.mode,
        hostId: room.hostId,
        players: room.players(),
      });
      return;
    }
    case "join": {
      const room = registry.joinRoom(msg.code, c.userId);
      roomMembers.get(room.id)?.add(c.userId);
      applyRtt(c);
      send(c.ws, {
        type: "joined",
        roomId: room.id,
        mode: room.mode,
        hostId: room.hostId,
        players: room.players(),
      });
      return;
    }
    case "start": {
      const room = registry.roomOf(c.userId);
      if (!room) throw new Error("Not in a room");
      room.start(c.userId);
      return;
    }
    case "press": {
      // время фиксируется внутри room.press, в момент получения сообщения
      registry.roomOf(c.userId)?.press(c.userId);
      return;
    }
    case "leave": {
      const roomId = registry.roomOf(c.userId)?.id;
      registry.leave(c.userId);
      if (roomId) roomMembers.get(roomId)?.delete(c.userId);
      return;
    }
  }
}

const wss = new WebSocketServer({
  port: PORT,
  verifyClient: (info, cb) => {
    if (!ALLOWED_ORIGINS.includes(info.origin))
      return cb(false, 403, "Bad origin");

    auth.api
      .getSession({
        headers: new Headers({ cookie: info.req.headers.cookie ?? "" }),
      })
      .then((s) => {
        if (!s) return cb(false, 401, "Unauthorized");
        sessions.set(info.req, {
          userId: s.user.id,
          name: s.user.isAnonymous ? "Гость" : s.user.name,
        });
        cb(true);
      })
      .catch(() => cb(false, 500, "Auth error"));
  },
});

wss.on("connection", (ws, req) => {
  const session = sessions.get(req)!;

  // второе подключение того же пользователя заменяет первое
  clients.get(session.userId)?.ws.close(4000, "Replaced");

  const client: Client = {
    ws,
    ...session,
    rtts: [],
    pending: new Map(),
    windowStart: Date.now(),
    messageCount: 0,
  };
  clients.set(session.userId, client);

  send(ws, { type: "welcome", userId: client.userId, name: client.name });

  // если пользователь уже в комнате (переподключение), вернём состояние
  const room = registry.roomOf(client.userId);
  if (room) {
    send(ws, {
      type: "joined",
      roomId: room.id,
      mode: room.mode,
      hostId: room.hostId,
      players: room.players(),
    });
  }

  ws.on("message", (data) => {
    // ограничение частоты сообщений
    const now = Date.now();
    if (now - client.windowStart > 1000) {
      client.windowStart = now;
      client.messageCount = 0;
    }
    if (++client.messageCount > MAX_MESSAGES_PER_SECOND) return;

    try {
      handle(client, data.toString());
    } catch (err) {
      send(ws, {
        type: "error",
        message: err instanceof Error ? err.message : "Error",
      });
    }
  });

  ws.on("close", () => {
    // если это уже заменённое подключение, ничего не трогаем
    if (clients.get(client.userId)?.ws !== ws) return;
    clients.delete(client.userId);
    const roomId = registry.roomOf(client.userId)?.id;
    registry.leave(client.userId);
    if (roomId) roomMembers.get(roomId)?.delete(client.userId);
  });
});

// замер RTT: сервер сам отправляет пинги и сам считает время
setInterval(() => {
  for (const c of clients.values()) {
    const id = crypto.randomUUID();
    c.pending.set(id, performance.now());
    if (c.pending.size > 10) c.pending.delete(c.pending.keys().next().value!);
    send(c.ws, { type: "ping", id });
  }
}, PING_EVERY_MS);

console.log(`WebSocket server on ws://localhost:${PORT}`);
