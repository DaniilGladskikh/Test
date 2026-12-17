"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@/lib/trpc";

export default function HistoryPage() {
  const trpc = useTRPC();
  const { data, isPending, error } = useQuery(trpc.history.list.queryOptions());

  return (
    <main className="mx-auto max-w-md space-y-4 p-8">
      <Link href="/" className="text-blue-400 underline">
        ← К игре
      </Link>
      <h1 className="text-2xl font-bold">История дуэлей</h1>

      {isPending && <p>Загрузка...</p>}
      {error && <p className="text-red-500">Войдите, чтобы увидеть историю</p>}
      {data?.length === 0 && (
        <p className="text-gray-400">Пока нет сыгранных матчей</p>
      )}

      <ul className="space-y-2">
        {data?.map((m) => (
          <li key={m.matchId} className="rounded border border-gray-700 p-3">
            <div className="flex justify-between">
              <b className={m.won ? "text-green-500" : "text-red-400"}>
                {m.won ? "Победа" : "Поражение"}
              </b>
              <span className="text-sm text-gray-400">
                {new Date(m.createdAt).toLocaleString("ru-RU")}
              </span>
            </div>
            <p className="text-sm">
              {m.mode === "solo" ? "Одиночная" : "Мультиплеер"}: {m.score} очк.
              (место {m.place}), против{" "}
              {m.opponents.map((o) => `${o.name} ${o.score}`).join(", ")}
            </p>
          </li>
        ))}
      </ul>
    </main>
  );
}
