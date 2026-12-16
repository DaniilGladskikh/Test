"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface PlayerView {
  id: string;
  isBot: boolean;
  score: number;
}

export interface RoundResult {
  roundNumber: number;
  winnerId: string | null;
  perPlayer: Record<
    string,
    { outcome: string; reactionMs: number | null; pointsDelta: number }
  >;
  falseStarters: string[];
}

export type Phase =
  | "idle"
  | "lobby"
  | "waiting"
  | "signal"
  | "result"
  | "finished"
  | "cancelled";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:3001";

export function useGame() {
  const wsRef = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [hostId, setHostId] = useState<string | null>(null);
  const [players, setPlayers] = useState<PlayerView[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [round, setRound] = useState(0);
  const [result, setResult] = useState<RoundResult | null>(null);
  const [winnerId, setWinnerId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => setConnected(true);
    ws.onclose = () => setConnected(false);

    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      switch (msg.type) {
        case "welcome":
          setUserId(msg.userId);
          break;
        case "ping":
          // просто отвечаем тем же id, время замеряет сервер
          ws.send(JSON.stringify({ type: "pong", id: msg.id }));
          break;
        case "joined":
          setRoomId(msg.roomId);
          setHostId(msg.hostId);
          setPlayers(msg.players);
          setPhase("lobby");
          setError(null);
          break;
        case "error":
          setError(msg.message);
          break;
        case "event": {
          const ev = msg.event;
          if (ev.type === "players") setPlayers(ev.players);
          if (ev.type === "roundStarting") {
            setRound(ev.round);
            setResult(null);
            setPhase("waiting");
          }
          if (ev.type === "signal") setPhase("signal");
          if (ev.type === "roundResult") {
            setResult(ev.result);
            setPlayers(ev.players);
            setPhase("result");
          }
          if (ev.type === "matchFinished") {
            setWinnerId(ev.winnerId);
            setPlayers(ev.players);
            setPhase("finished");
          }
          if (ev.type === "cancelled") setPhase("cancelled");
          break;
        }
      }
    };

    return () => ws.close();
  }, []);

  const send = useCallback((data: object) => {
    wsRef.current?.send(JSON.stringify(data));
  }, []);

  const reset = useCallback(() => {
    setRoomId(null);
    setPlayers([]);
    setResult(null);
    setWinnerId(null);
    setRound(0);
    setPhase("idle");
  }, []);

  return {
    connected,
    userId,
    roomId,
    hostId,
    players,
    phase,
    round,
    result,
    winnerId,
    error,
    create: (mode: "solo" | "multiplayer") => send({ type: "create", mode }),
    join: (code: string) => send({ type: "join", code }),
    start: () => send({ type: "start" }),
    press: () => send({ type: "press" }),
    leave: () => {
      send({ type: "leave" });
      reset();
    },
    reset,
  };
}
