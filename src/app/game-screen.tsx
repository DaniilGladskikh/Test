"use client";

import { useEffect, useState } from "react";
import { useGame } from "@/lib/use-game";

export function GameScreen() {
  const g = useGame();
  const [code, setCode] = useState("");

  // нажатие по пробелу
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        if (g.phase === "waiting" || g.phase === "signal") g.press();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const name = (id: string) =>
    id === g.userId
      ? "Вы"
      : id.startsWith("bot-")
        ? `Бот ${id.slice(4)}`
        : "Игрок";

  if (!g.connected) {
    return <p className="text-gray-400">Подключение к серверу игры...</p>;
  }

  // ---- меню ----
  if (g.phase === "idle") {
    return (
      <div className="space-y-3">
        {g.error && <p className="text-red-500">{g.error}</p>}
        <button
          className="w-full rounded bg-blue-600 px-4 py-2 text-white"
          onClick={() => g.create("solo")}
        >
          Одиночная игра (против бота)
        </button>
        <button
          className="w-full rounded bg-green-600 px-4 py-2 text-white"
          onClick={() => g.create("multiplayer")}
        >
          Создать комнату
        </button>
        <div className="flex gap-2">
          <input
            className="flex-1 rounded border bg-white p-2 uppercase text-black"
            placeholder="Код комнаты"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button
            className="rounded bg-gray-600 px-4 py-2 text-white"
            onClick={() => g.join(code)}
          >
            Войти
          </button>
        </div>
      </div>
    );
  }

  // ---- лобби ----
  if (g.phase === "lobby") {
    const isHost = g.hostId === g.userId;
    return (
      <div className="space-y-3">
        <p>
          Код комнаты: <b className="text-2xl tracking-widest">{g.roomId}</b>
        </p>
        <ul className="list-disc pl-5">
          {g.players.map((p) => (
            <li key={p.id}>{name(p.id)}</li>
          ))}
        </ul>
        {g.error && <p className="text-red-500">{g.error}</p>}
        {isHost ? (
          <button
            className="rounded bg-green-600 px-4 py-2 text-white"
            onClick={g.start}
          >
            Старт
          </button>
        ) : (
          <p className="text-gray-400">Ждём, пока хозяин начнёт игру...</p>
        )}
        <button
          className="rounded bg-gray-700 px-4 py-2 text-white"
          onClick={g.leave}
        >
          Выйти
        </button>
      </div>
    );
  }

  // ---- таблица очков ----
  const scores = (
    <ul className="space-y-1">
      {g.players.map((p) => (
        <li key={p.id} className="flex justify-between">
          <span>{name(p.id)}</span>
          <b>{p.score}</b>
        </li>
      ))}
    </ul>
  );

  if (g.phase === "waiting" || g.phase === "signal") {
    const go = g.phase === "signal";
    return (
      <div className="space-y-4">
        <p>Раунд {g.round}</p>
        <button
          onClick={g.press}
          className={`flex h-48 w-full items-center justify-center rounded text-3xl font-bold text-white ${
            go ? "bg-green-500" : "bg-red-600"
          }`}
        >
          {go ? "ЖМИ!" : "Ждите сигнала..."}
        </button>
        <p className="text-sm text-gray-400">Нажимайте пробел или кнопку</p>
        {scores}
      </div>
    );
  }

  if (g.phase === "result" && g.result) {
    return (
      <div className="space-y-4">
        <p>
          Раунд {g.result.roundNumber}:{" "}
          {g.result.winnerId
            ? `победил ${name(g.result.winnerId)}`
            : "никто не выиграл"}
        </p>
        <ul className="space-y-1 text-sm">
          {Object.entries(g.result.perPlayer).map(([id, r]) => (
            <li key={id}>
              {name(id)}:{" "}
              {r.reactionMs !== null
                ? `${Math.round(r.reactionMs)} мс`
                : r.outcome}
              {r.outcome === "false_start" && " (фальстарт, -1)"}
              {r.outcome === "too_fast" && " (слишком быстро)"}
            </li>
          ))}
        </ul>
        {scores}
      </div>
    );
  }

  if (g.phase === "finished") {
    return (
      <div className="space-y-4">
        <h2 className="text-xl font-bold">
          {g.winnerId ? `Победитель: ${name(g.winnerId)}` : "Ничья"}
        </h2>
        {scores}
        <button
          className="rounded bg-blue-600 px-4 py-2 text-white"
          onClick={g.reset}
        >
          В меню
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p>Матч отменён.</p>
      <button
        className="rounded bg-blue-600 px-4 py-2 text-white"
        onClick={g.reset}
      >
        В меню
      </button>
    </div>
  );
}
